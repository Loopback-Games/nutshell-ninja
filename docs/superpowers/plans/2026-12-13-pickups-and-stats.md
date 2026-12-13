# Clear Pickups and Run Stats Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make "acorn" mean health everywhere (acorns heal, berries are the trail, scrolls are the
secrets, the basic bomb is a chestnut burr), let enemies drop healing acorns, and show detailed run
stats on the results screen.

**Architecture:** The deterministic sim (`src/sim/`) owns every rule: pickup kinds, healing, drops
and a new `RunStats` counter object. The view (`src/view/`), HUD and screens (`src/ui/`) and audio
(`src/audio/`) only read it. Renames come first so every later task builds on the final names.

**Tech Stack:** TypeScript (strict), three.js, Vite, Vitest (node and browser projects),
Playwright e2e, `just`.

**Spec:** `docs/superpowers/specs/2026-12-13-pickups-and-stats-design.md`

## Global Constraints

- No `any`, no non-null `!` (`node tools/no-non-null.mjs src` enforces it); `just lint` must pass.
- American English in text, comments and identifiers; Conventional Commits, no AI attribution.
- Healing amount: one acorn = 2 half-points (`BERRY_HEAL` today), capped at `maxHealth`, consumed
  even at full health.
- Rank weights unchanged: time 40%, style 30%, deaths 20%, secrets 10%; 5 secrets per level.
- New models use shared geometry (`shared()` from `src/view/enemies/toon.ts`, or a module-level
  cache); no per-instance geometry for anything spawned mid-play.
- Enemy drop chance stays `DROP_CHANCE = 0.35`; when Hazel is missing health, half the drops are a
  healing acorn.
- `RunStats` is not part of the replay hash (`src/sim/hash.ts`).
- Replays are regenerated with `WRITE_REPLAYS=1 npx vitest run tests/replays.test.ts` and then run
  without the flag; their outcome assertions must pass unchanged.
- Work happens on branch `feat/pickups-and-stats`; `main` only takes PRs that pass `ci`.

## Review Focus

- Swapping `'acorn'` and `'berry'` with two find-and-replaces collapses both into one kind: after
  Task 1 the level must still have 6 healing pickups and the same number of trail pickups as today.
- A save written by the old build (`best[level].golden`) must load its flags as found scrolls.
- An enemy defeated, respawned by a KO and defeated again counts once in "Defeated".
- A pinecone whose bomblets hit counts as one pinecone hit, however many bomblets connect.
- The results screen must fit at 1280×720 with every row filled (nunchaku found, all weapons used).

---

### Task 1: Rename and swap the kinds in the sim

**Files:**

- Modify: `src/sim/level.ts:8-16` (`PickupKind`), `src/sim/pickups.ts`, `src/sim/throwables.ts`
  (`BombKind`, `AmmoKind`, `PROJECTILE_KINDS`, `INVENTORY_*`, `AMMO_*`, `RADIUS`, fuse, switch),
  `src/sim/player.ts:88,250`, `src/sim/sim.ts:66-67,306`, `src/sim/results.ts`,
  `src/sim/validate.ts:14,100-101`, `src/levels/whispering-oaks.ts`, `src/levels/sandbox.ts`
- Modify (compile only, visuals unchanged): `src/view/pickups.ts`, `src/view/throwables.ts`,
  `src/ui/hud.ts`, `src/ui/screens.ts`, `src/ui/ui.ts`, `src/audio/sfx.ts`
- Test: `tests/progression.test.ts`, `tests/level.test.ts`, `tests/throwables.test.ts`,
  `tests/results.test.ts`, `tests/audio-map.test.ts`, `tests/ui.browser.test.ts`,
  `tests/replays/*.json`

**Interfaces:**

- Produces: `PickupKind = 'berry' | 'scroll' | 'acorn' | 'bombChestnut' | 'bombPinecone' |
'bombPuffball' | 'shurikens' | 'nunchaku'`; `BombKind = 'chestnut' | 'pinecone' | 'puffball'`;
  projectile kind `'chestnut'`; `ACORN` blast spec renamed `CHESTNUT`; `sim.scrolls: number[]`;
  `ACORN_SCORE` renamed `BERRY_SCORE`; `BERRY_HEAL` renamed `ACORN_HEAL`;
  `RunResults.{berries, berriesTotal, scrolls, scrollsTotal, scrollsFound}` replacing
  `acorns`, `acornsTotal`, `golden`, `goldenTotal`, `goldenFound`;
  `levelRank({ ..., scrolls })` replacing `golden`; `GOLDEN_PER_LEVEL` renamed `SCROLLS_PER_LEVEL`.

- [ ] **Step 1: Write the failing tests**

In `tests/progression.test.ts`:
`it('berries score and scrolls are tracked by index')` — pickups `[berry, scroll, berry, scroll]`,
expects `sim.scrolls` `[1, 3]` and the score of one berry. `it('acorns heal one acorn, capped')`
— two `acorn` pickups with Hazel at `maxHealth - 3`, expects `maxHealth - 1` then `maxHealth`.
`it('berries do not heal')` — Hazel at `maxHealth - 2`, one berry, health unchanged.
In `tests/level.test.ts`: `whisperingOaks` has 5 `'scroll'`, 6 `'acorn'`, and as many `'berry'`
pickups as it had trail acorns before the change (count them on `main` first and hard-code it),
and no `'goldenAcorn'`. Validator code `'scroll-count'` replaces `'golden-count'`.
In `tests/throwables.test.ts`: `addAmmo(inv, 'chestnut')` behaves as `'acorn'` did.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run --project node tests/progression.test.ts tests/level.test.ts
tests/throwables.test.ts`
Expected: FAIL (unknown kinds, `sim.scrolls` undefined).

- [ ] **Step 3: Rename in the sim and levels**

Swap the level's kinds through a temporary name (`'acorn'` → `'__heal'`, `'berry'` → … etc.) or by
hand, never two global replaces. `applyPickup`: `'berry'` adds `BERRY_SCORE`, `'acorn'` heals
`ACORN_HEAL`, `'scroll'` pushes to `sim.scrolls`. Player bomb default `'chestnut'`; up/down still
pick pinecone/puffball. The respawn top-up loop uses `['chestnut', 'pinecone', 'puffball']`.

- [ ] **Step 4: Make the view, HUD, screens and audio compile**

Map the new names onto today's visuals and sounds, unchanged: `'chestnut'` uses `Models.acorn()`,
the trail `'berry'` uses today's trail acorn mesh, the heal `'acorn'` uses the berry cluster, the
`'scroll'` uses the golden acorn. Later tasks change the looks. `sfxFor`: `'berry'` → today's
`acorn` chime, `'acorn'` → today's `berry` sound, `'scroll'` → `golden`. The results screen reads
the renamed fields; `ui.ts` saves `scrollsFound` into `best[level].golden` (Task 4 migrates).

- [ ] **Step 5: Regenerate the replays and run everything**

Run: `WRITE_REPLAYS=1 npx vitest run tests/replays.test.ts && npx vitest run && just lint`
Expected: all pass; the replay outcome assertions pass without edits.

- [ ] **Step 6: Commit**

`git commit -m "refactor: swap acorns and berries, rename golden acorns to scrolls and the acorn bomb to chestnut"`

### Task 2: Enemies drop healing acorns

**Files:**

- Modify: `src/sim/throwables.ts:397-430` (`AmmoDrop` → `Drop`), `src/sim/sim.ts:149-152,192-195`,
  `src/sim/hash.ts:63`, `src/view/throwables.ts:208-225,298-306`
- Test: `tests/throwables.test.ts`

**Interfaces:**

- Consumes: Task 1 kinds, `ACORN_HEAL`.
- Produces: `DropKind = AmmoKind | 'acorn'`; `class Drop { kind: DropKind }` (renamed from
  `AmmoDrop`); `sim.spawnDrop(kind: DropKind, x, y): Drop`; `HEAL_DROP_SHARE = 0.5`;
  `Models.forDrop(kind: DropKind)`.

- [ ] **Step 1: Write the failing tests**

`it('a healing acorn drop heals and is taken even at full health')` — spawn `'acorn'` on Hazel at
`maxHealth - 2`, step, expect `maxHealth` and the drop removed; a second at full health is also
removed. `it('drops are only acorns or ammo, and acorns only when hurt')` — run 400 enemy defeats
with a fixed seed: at full health no `'acorn'` drops; at `maxHealth - 2` the share of `'acorn'`
among drops is within 0.4–0.6.

- [ ] **Step 2: Run them to verify they fail** — `npx vitest run --project node tests/throwables.test.ts`, FAIL.

- [ ] **Step 3: Implement**

`Drop.update`: an `'acorn'` heals `ACORN_HEAL` (capped), emits `'pickup'` with `kind: 'acorn'`, and
is removed even at full health; ammo kinds keep today's `addAmmo` rule. In `sim.ts`, after the
`DROP_CHANCE` roll: if `player.health < player.maxHealth && rng.next() < HEAL_DROP_SHARE`, drop
`'acorn'`, else today's random ammo kind. The view's `forDrop('acorn')` uses the healing acorn
model (Task 5 restyles it).

- [ ] **Step 4: Run tests, regenerate replays, lint** — as Task 1 Step 5. Expected: pass.

- [ ] **Step 5: Commit** — `git commit -m "feat(sim): enemies sometimes drop a healing acorn when Hazel is hurt"`

### Task 3: Run stats in the sim

**Files:**

- Create: `src/sim/stats.ts`
- Modify: `src/sim/throwables.ts` (`Projectile.throwId`, `Projectile.throwKind`, `split`),
  `src/sim/sim.ts` (construct stats; `stepPlayer` throws; `landHit`; parry branch;
  `restartFromCheckpoint`; `emit` for `enemyKo`; `defeatBoss`), `src/sim/results.ts`
- Test: `tests/stats.test.ts` (new), `tests/results.test.ts`

**Interfaces:**

- Consumes: Task 1 kinds; `sim.spawnIndex` (actor id → level enemy index).
- Produces, in `src/sim/stats.ts`:
  `type ThrowKind = 'shuriken' | BombKind`;
  `class RunStats { thrown: Record<ThrowKind, number>; hits: Record<Exclude<ThrowKind, 'puffball'>, number>;
melee: Record<Weapon, number>; parries: number; restarts: number; defeated: Set<number>;
bossDefeated: boolean; recordThrow(kind: ThrowKind): number; recordThrowHit(throwId: number): void;
recordMelee(weapon: Weapon): void; recordDefeat(levelIndex: number): void }`.
  `recordThrow` returns a fresh throw id; `recordThrowHit` counts each throw id at most once.
  `Projectile` gains `throwId: number` (−1 when not thrown by Hazel) and `throwKind: ThrowKind | null`;
  bomblets inherit both from their pinecone.
  `RunResults` gains `stats: { thrown, hits, melee, parries, restarts, defeated: number,
enemiesTotal: number, hasNunchaku: boolean }` and `acorns`, `acornsTotal` (healing pickups).
  `enemiesTotal` = `level.enemies.length` + 1 when the level has a `bossStart` trigger.

- [ ] **Step 1: Write the failing tests** in `tests/stats.test.ts`

`it('counts throws per kind')` — throw 2 shurikens, 1 chestnut, 1 puffball; expect `thrown`
`{ shuriken: 2, chestnut: 1, pinecone: 0, puffball: 1 }`.
`it('a throw counts as a hit once')` — a chestnut whose blast hits two beetles: `hits.chestnut` 1.
`it('a pinecone counts once however many bomblets hit')` — `hits.pinecone` 1.
`it('melee hits count per weapon')` — katana hit then swap and nunchaku hit: `{ katana: 1, nunchaku: 1 }`.
`it('defeated counts each level enemy once')` — defeat a beetle, KO Hazel (section resets),
defeat it again: `defeated` 1. Summoned minions are not counted.
`it('counts parries and restarts, not as deaths')` — a parried stinger and `restartFromCheckpoint()`:
`parries` 1, `restarts` 1, `sim.deaths` 0.
`it('stats survive a KO respawn')`.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run --project node tests/stats.test.ts`, FAIL.

- [ ] **Step 3: Implement** the class and the hooks listed under Interfaces. In `landHit`, a hit whose
      `atk.hitId >= PROJECTILE_HIT_BASE` resolves its projectile with `projectileFor(atk)` and calls
      `recordThrowHit(pr.throwId)` when `throwId >= 0`; otherwise `recordMelee(player.weapon)`. Reflected
      stingers keep `throwId` −1.

- [ ] **Step 4: `runResults` fills `stats`, `acorns`, `acornsTotal`**; add
      `it('results carry the stats')` to `tests/results.test.ts`.

- [ ] **Step 5: Run all tests and lint** — `npx vitest run && just lint`; PASS. The replay hash is
      unchanged by this task, so the replays pass without regenerating.

- [ ] **Step 6: Commit** — `git commit -m "feat(sim): count throws, hits, melee, defeats, parries and restarts"`

### Task 4: Results screen and save migration

**Files:**

- Modify: `src/ui/screens.ts:180-210` (`buildResults`), `src/ui/ui.css`, `src/ui/storage.ts:15-19,58-67`,
  `src/ui/ui.ts:150-162`
- Test: `tests/ui.browser.test.ts`, `tests/results.test.ts`

**Interfaces:**

- Consumes: Task 3 `RunResults`.
- Produces: `BestRun.scrolls: boolean[]` (replacing `golden`); `parseBest` accepts either
  `scrolls` or the old `golden` array.

- [ ] **Step 1: Write the failing tests**

`tests/results.test.ts`: `it('loads an old save's golden flags as scrolls')` — a stored best with
`golden: [true, false, true, false, true]` parses to `scrolls` with the same flags; a new save
writes `scrolls`, not `golden`.
`tests/ui.browser.test.ts`: `it('results show every stat group')` — headings Run, Collected, Foes,
Arsenal; rows "Berries 64 / 80", "Scrolls 2 / 5", "Acorns 4 / 6", "Restarts 1",
"Shuriken 23 thrown · 14 hit", "Puffball 1 dropped", "Nunchaku —" when `hasNunchaku` is false.
`it('results fit at 1280×720')` — with every row filled, the panel's bounding box is inside the
viewport and nothing scrolls. Left/Right still moves between Replay Level and Title.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run tests/results.test.ts tests/ui.browser.test.ts`, FAIL.

- [ ] **Step 3: Implement** the four groups as `<section>`s with an `<h3>` and a `<dl>` each, laid out
      as in the spec's sketch (rank badge left, Run, Collected over Foes, Arsenal), in the existing
      `nn-panel` / `nn-stats` style. Each group's `aria-labelledby` points at its heading.

- [ ] **Step 4: Run the tests and lint**; PASS. **Step 5: Commit** —
      `git commit -m "feat(ui): results screen with run stats; keep old saves' found secrets"`

### Task 5: New looks: chestnut burr, scroll, healing acorn, trail berry

**Files:**

- Modify: `src/view/throwables.ts` (`Models.chestnut(withSpark: boolean): Object3D`,
  `forProjectile`, `forDrop`), `src/view/pickups.ts` (`make`, `render`), `src/ui/hud.ts`
  (`ICONS.chestnut`, `BOMBS`), `tools/gallery/gallery.ts`
- Test: `tests/view.test.ts` or `tests/enemy-views.test.ts` pattern (node, geometry checks),
  `tests/warmup.browser.test.ts`

**Interfaces:**

- Consumes: Task 1 kinds, Task 2 `DropKind`.
- Produces: `Models.chestnut(withSpark)`, `PickupModels` cases for `'scroll'`, `'acorn'` (heal),
  `'berry'` (trail), `'bombChestnut'`; gallery query `?pickup=<kind>` and `?bomb=chestnut`.

- [ ] **Step 1: Write the failing tests** — `it('pickup and bomb models share geometry')`: building
      the same pickup kind twice reuses every `BufferGeometry`; `it('the chestnut burr is spiky')`: its
      burr mesh has at least 24 spike instances or vertices outside 1.2× the core radius;
      `it('every pickup kind builds')` for all `PickupKind` values. Warm-up still compiles every program.

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Build the models** per the spec: chestnut burr (green spiky husk split open on a
      glossy brown nut, fuse and spark, collision radius stays 0.16); scroll (paper roll, darker end caps,
      red ribbon, gold halo, slow spin); healing acorn (today's acorn ×1.6, warm halo, slow spin); trail
      berry (deep red cluster sized to read like today's trail acorns, no halo). HUD `ICONS.chestnut`: a
      green spiky circle with a brown nut and fuse. The `render` spin rule keys on `'scroll'` and `'acorn'`.

- [ ] **Step 4: Gallery renders** — `node tools/gallery/shot.mjs` for `bomb=chestnut`,
      `pickup=scroll`, `pickup=acorn`, `pickup=berry` and a HUD crop; send the renders to the user as the
      spec's preview, then continue.

- [ ] **Step 5: Run tests and lint; commit** — `git commit -m "feat(view): chestnut burr bomb, ninja scroll, healing acorn and berry trail looks"`

### Task 6: Words, sounds and effects

**Files:**

- Modify: `src/ui/glyphs.ts:66-67`, `src/audio/sfx.ts` (sound names by role), `src/view/fx.ts:112`,
  `src/ui/screens.ts:111-113`, `README.md`
- Test: `tests/audio-map.test.ts`, `tests/ui.browser.test.ts`

**Interfaces:**

- Produces: `SfxName` `'collect'` (was `'acorn'`), `'heal'` (was `'berry'`), `'secret'` (was
  `'golden'` for pickups); `bossDefeated` keeps the same fanfare under the name `'fanfare'`.

- [ ] **Step 1: Failing tests** — `sfxFor` maps pickup `'berry'` → `'collect'`, `'acorn'` →
      `'heal'`, `'scroll'` → `'secret'`, ammo kinds → `'collect'` at pitch 0.8; heal drops also → `'heal'`.
      The bomb tutorial reads "Hold {k} to aim a chestnut bomb, release to throw"; the shuriken tutorial
      reads "Press {k} to throw a shuriken".

- [ ] **Step 2: Run to verify they fail. Step 3: Implement.** The heal pickup burst in `fx.ts` is the
      existing pickup burst tinted warm (`#ffd08a`). Difficulty blurbs keep "acorns" (it is health).
      README: berries, scrolls, the chestnut bomb, the healing acorns, and the results stats.

- [ ] **Step 4: Run tests and lint; commit** — `git commit -m "feat: name and voice the new pickups and bomb"`

### Task 7: Verify the whole branch and open the PR

- [ ] **Step 1:** `BASE_PATH=/nutshell-ninja/ CI=1 just ci` — expect exit 0 (lint, security, coverage,
      build, smoke, e2e).
- [ ] **Step 2:** UHD 730 Medium: `node tools/gallery/perf-enemies.mjs <preview-url> gl-egl medium 104 180 300 338`
      against `vite preview` of `just build` — 60.0 fps and p99 ≤ 16.8 ms at every point (the berry trails
      add draw calls), and a screenshot of a berry trail, a healing acorn and a scroll in play.
- [ ] **Step 3:** `docs/perf.md` gets a short entry if the numbers moved.
- [ ] **Step 4:** Push `feat/pickups-and-stats` and open a PR titled
      `feat: clear pickups (acorns heal), ninja scrolls, chestnut bomb and run stats`; watch `ci`.
