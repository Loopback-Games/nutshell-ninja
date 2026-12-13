# Clear pickups and run stats (design)

## Why

Playtesting showed that acorns mean too many things. Health is drawn as acorns in the HUD. The
basic bomb used the same acorn icon, mesh and name. Healing came from berries, so picking up a
berry refilled acorns. About 80 acorns lying in trails gave no health at all. The user wants one
rule a player can read at a glance: **an acorn is health**. Everything else gets a look of its own.

At the same time the user wants a results screen with stats on everything: what was collected,
what was thrown with which weapon, deaths and restarts.

## What the user decided (2026-12-13)

- **Acorns heal.** The 6 berry pickups become acorns. Each restores one acorn of health (2
  half-points, the berry's amount today). The HUD's acorn health row does not change.
- **Enemies can drop healing acorns** (added and approved later the same day). A defeated enemy
  keeps its 35% chance to drop something; when Hazel is missing health, half of those drops are a
  healing acorn instead of ammo.
- **Berries become the trail collectible.** The ~80 trail acorns become berries. They do not heal.
- **Ninja scrolls replace golden acorns.** Same 5 hidden spots, same role in the rank (10%), with a
  new look: a rolled scroll, red ribbon, gold glow.
- **The basic bomb becomes a chestnut burr:** a spiky green husk with a lit fuse. It plays exactly as
  the acorn bomb does now: bounce, fuse, blast that launches.
- **The results screen shows stats on everything**, grouped in columns (sketch below). The user
  asked for berries, acorns, shots fired per weapon, deaths and restarts. Hits per throw, melee hits
  per weapon, enemies defeated and parries are my additions, and the user accepted the sketch.

## Goals

- A player never sees an acorn that does not mean health, in the HUD or in the world.
- Every pickup and every bomb is recognizable by silhouette and color alone, at HUD size and in play.
- The results screen answers "how did that run go?" in detail without crowding.

## Non-goals

- No change to how any weapon or bomb plays, to enemy behavior, or to the level layout. Pickups
  keep their positions; only their kinds change.
- No change to the rank formula's weights (time 40%, style 30%, deaths 20%, secrets 10%).
- No persistent lifetime stats. The stats describe one run and live on the results screen.

## Anti-goals (would make this a failure even if it works)

- Any remaining acorn that does not heal, or any healing item that is not an acorn.
- A chestnut burr that reads as an acorn or a pinecone at HUD size (it must be spiky and green).
- A results screen that gets crowded, or overflows, at 1280×720.
- Losing a returning player's found secrets: the 5 per-secret flags in the save must carry over.

## Approaches considered

For the ~80 trail acorns once acorns heal:

1. **Swap roles: trails become berries, the 6 heal spots become acorns (chosen).** One rule
   ("acorn = health") and the healing stays scarce, so difficulty is unchanged.
2. **Every trail acorn heals half an acorn; berries go away.** Fewer kinds, but ~80 heals would keep
   Hazel near full health everywhere and undercut the difficulty presets, which differ mainly in
   health. Rejected.

For the basic bomb: **chestnut burr (chosen)** over a clay ninja bomb (reads as a bomb instantly but
is the only non-woodland weapon) and a walnut (still a round brown nut, blurs with acorns).

For the secret collectible: **ninja scrolls (chosen)**, proposed by me and accepted. They fit the
ninja theme and nothing else in the game is shaped like one.

## The design

### Names in code

The code drops "acorn" for anything that is not health, so the next reader is not misled:

| Today                                           | Becomes                               |
| ----------------------------------------------- | ------------------------------------- |
| `PickupKind` `'acorn'` (trail, score)           | `'berry'`                             |
| `PickupKind` `'berry'` (heal)                   | `'acorn'`                             |
| `PickupKind` `'goldenAcorn'`                    | `'scroll'`                            |
| `PickupKind` `'bombAcorn'`                      | `'bombChestnut'`                      |
| `BombKind` / `AmmoKind` `'acorn'`               | `'chestnut'`                          |
| `sim.goldenAcorns`                              | `sim.scrolls`                         |
| `RunResults` `acorns`, `golden`, `goldenFound`… | `berries`, `scrolls`, `scrollsFound`… |

The swap of `'acorn'` and `'berry'` must be done in one step per file (or via a temporary name), not
as two find-and-replaces that collapse into one kind.

Sound names follow the role, not the object: the trail pickup keeps today's light chime, the healing
acorn takes today's berry sound, and the scroll takes today's golden sound.

### Pickups in the world

- **Healing acorn:** today's acorn mesh, scaled up about 1.6× from the trail size, with a warm halo
  and the gentle spin the golden acorn has, so it reads as special. Picking it up restores 2
  half-points (capped at max), plays the heal sound and a warm pickup burst, and is consumed even at full
  health, as berries are today.
- **Trail berry:** today's berry cluster, scaled so a trail of them reads as clearly as today's acorn
  trail, in a deep red that does not match the level's pink and purple flowers. A short bob, no halo.
- **Scroll:** a new code-built model: a rolled paper cylinder with darker end caps, a red ribbon tied
  around the middle, and a gold glow halo. It spins slowly like the golden acorn does today.
- **Chestnut ammo pickup:** the chestnut burr model, unlit, as the other ammo drops are.

### The chestnut burr

A code-built model in `src/view/throwables.ts` beside the pinecone and puffball: a green sphere
covered in short spikes (a burr), split slightly open at the top to show a glossy brown chestnut,
with the fuse and spark the acorn bomb has today. Its collision radius stays the acorn bomb's (0.16).
The HUD icon is a matching SVG: a green spiky circle with a brown nut and a fuse. The tutorial text
becomes "Hold {k} to aim a chestnut bomb, release to throw".

The two new models are built first, and renders from the dev gallery (`tools/gallery/`) go to the
user as a preview while the rest of the work continues; it is not a stop. Any change they ask for
goes in before the pull request is merged. _(My call.)_

### The shuriken

The thrown shuriken keeps its model: a star of blades around a small brown cap, which reads as a
shuriken rather than an acorn, and its HUD icon is already a star. The only place it is named as an
acorn is the tutorial text, which becomes "Press {k} to throw a shuriken". _(My call; the user
accepted "the shuriken stays as it is" earlier.)_

### Run stats

A `RunStats` object on the sim, counted where the events already happen. It is deterministic, never
reset by respawns, and not part of the replay hash.

- **Thrown, per kind:** shuriken, chestnut, pinecone, puffball. Counted when the throw is released.
- **Hit, per thrown kind except puffball:** a throw counts once as a hit if it, or any bomblet it
  split into, damaged at least one enemy. This needs each projectile to remember the throw it came
  from. Puffballs only confuse, so they show "dropped" with no hit count.
- **Melee hits, per weapon:** katana and nunchaku, counted per landed hit, attributed to the weapon
  Hazel held when the hit landed.
- **Enemies defeated:** distinct level enemies defeated at least once, out of the level's total
  enemies (the boss included). A KO respawn resets a section's enemies, and defeating them again does
  not count twice.
- **Parries:** successful parries.
- **Deaths:** as today. **Restarts:** uses of the pause menu's Restart from Checkpoint, which today is
  not counted anywhere.
- **Collected:** berries x / total, scrolls x / 5, acorns x / total.

### Results screen

```
               Whispering Oaks cleared!
 ┌───┐  RUN               COLLECTED          ARSENAL
 │ A │  Time      4:12    Berries   64 / 80  Shuriken      23 thrown · 14 hit
 └───┘  Deaths       2    Scrolls    2 / 5   Chestnut bomb  5 thrown ·  4 hit
        Restarts     1    Acorns     4 / 6   Pinecone       1 thrown ·  1 hit
        Best combo  14                       Puffball       1 dropped
                          FOES               Katana        88 hits
                          Defeated 21 / 25   Nunchaku      31 hits
                          Parries        6
                  [ Replay Level ]   [ Title ]
```

Same panel, rank badge and Replay Level / Title row (still Left/Right) as today. A weapon the player
never had (the nunchaku before it is found) shows "—". It must fit at 1280×720 without scrolling,
and the screen reader labels must read each stat with its group.

### Save data

The save keeps one flag per secret (`best[level].golden`). The new code writes `scrolls` and, when
reading, accepts the old `golden` array as the scrolls' flags, so returning players keep what they
found.

## Constraints

- The sim is deterministic at 120 Hz with recorded replays. Changing pickup kinds changes behavior
  (healing moves to other spots), so the replays under `tests/replays/` are regenerated with
  `WRITE_REPLAYS=1 npx vitest run tests/replays.test.ts`, and their outcomes are checked, not just
  rewritten.
- New models are built in code with the existing toolkit and shared geometry (no per-instance
  geometry; spawns happen mid-play). The UHD 730 Medium budget has about 1 ms of headroom.
- The level validator's content rules (5 golden acorns) become 5 scrolls.
- The repo's `main` only takes pull requests that pass `ci`. The work goes on a branch.

## Left to the builder

Settled by the builder review (my calls): "defeated" counts when an enemy is knocked out, not when
it is removed; parried stingers are not shuriken hits; the trail berries keep the score value that
feeds only the replay hash; the heal effect reuses the pickup burst, tinted warm, since there is no
separate heal sparkle today.

Also left to the builder:

- Exact sizes, colors and spike counts of the new models, judged in the gallery and in play.
- The results screen's CSS within the existing panel style.
- Whether the stats object lives in its own module.
- Test structure, beyond: the renamed kinds, healing from acorns only, stats counting (including the
  defeated-once rule and bomblet hit attribution), save migration, and the results layout at
  1280×720.
