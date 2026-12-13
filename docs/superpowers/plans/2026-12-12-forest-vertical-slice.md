# Nutshell Ninja: Forest Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable, polished first level, "Whispering Oaks", for the browser game Nutshell Ninja. It is
a 3D side-scroller in three.js starring Hazel, a ninja squirrel, built to a Pixar-movie stylized look.
The level has full movement, two weapons, four throwables, three enemy types and the Bramble Badger boss.

**Architecture:** A deterministic simulation (`src/sim/`, plain TypeScript, no three.js imports) runs at
120 Hz from per-tick input frames, so input replays reproduce runs exactly. A view layer (`src/view/`,
three.js) reads the sim state plus a drained event list to drive meshes, animation, VFX and audio. Levels
are typed TS data, checked by a validator that simulates real jumps.

**Tech Stack:** TypeScript 7, three 0.187.0 (the only runtime dependency), Vite 8, Vitest 5 (node and
browser projects), Playwright 1.66 (Chromium), mise + just, Blender 5.2 (flatpak) for model prep,
Codex CLI image generation for 2D art.

**Spec:** `docs/superpowers/specs/2026-12-12-nutshell-ninja-design.md`. Read it first, including the
closing **Amendment**: Hazel keeps her sculpted tail, and that replaces the code-built shell-fur tail.

## Global Constraints

- **Platform:** desktop browsers, keyboard + Gamepad API (standard mapping). No touch or mobile layouts.
- **Runtime dependencies:** `three` only. Anything else needs `dependency-vetting` and user approval.
- **Tooling:**
  - Follows `../pinball` conventions. `mise.toml` pins `node = "24.20.0"`, `just`, `gitleaks` and
    `osv-scanner`.
  - Recipes are `setup fmt lint test security build run clean ci`, and CI runs `just ci` only.
- **Sim rules** (the replay depends on them):
  - The sim (`src/sim/**`) must not import `three`, read `Date`, `performance`, or `Math.random`, or
    touch the DOM. Only the seeded `Rng` is used.
  - Hitboxes come only from frame-data tables, never from animation time or bone positions.
  - Hitstop and slow-mo skip entity updates on sim ticks; they never change `DT`.
- **Units:** 1 unit = Hazel's height (her model's rest height is exactly 1.0). +X is right, +Y is up,
  +Z is toward the camera, and the play lane is z = 0.
- **Assets:**
  - Every generated file is listed with its prompt or source in a `PROVENANCE.md` beside it.
  - Binary assets (`*.glb *.png *.jpg *.jpeg *.webp`) go through Git LFS.
  - Original designs only: no copied characters or branding.
- **Tripo:**
  - The CLI wallet's 215 credits are a hard cap. Log every spend in `assets/tripo-spend.tsv`.
  - The boss is made by the user in the Tripo web studio. The CLI is the fallback only.
- **Git:** Conventional Commits, imperative mood, and no AI attribution lines. **Never push or add a
  remote.**
- **Visuals:** every visual change is checked by looking at a screenshot before it is committed. Bad
  results are not committed.
- **Performance:** 60 fps at 1080p, using the High preset on the RTX 3060 and Medium on the UHD 730.
- **Language:** American English in code, comments and UI copy.

## Review Focus

1. **Tab hidden, then resumed.** A long frame gap must not cause a spiral of catch-up steps or tunnel
   bodies through walls. The loop caps catch-up at 8 steps per frame and drops the rest. Tested in
   Task 2.
2. **Gamepad plugged or unplugged mid-run, and two gamepads at once.** Input must not stick or
   double-fire; inputs from all pads are merged. Tested in Task 2.
3. **Holding a button across a pause or a checkpoint respawn.** It must not register as a fresh press
   on resume. On resume or respawn the sampler re-baselines its held set. Tested in Task 2 and Task 15.
4. **Window resize or DPR change mid-game.** The post-processing targets must resize, and the render
   scale is applied once, not compounded. Tested in Task 10.
5. **Death during the boss fight or a phase change.** The player respawns at the arena checkpoint, the
   boss resets to the start of its current phase with full health for that phase, and summoned
   beetles are cleared. Tested in Task 17.

---

## File map

```
nutshell-ninja/
  index.html, package.json, tsconfig.json, vite.config.ts, mise.toml, justfile, .prettierrc.json,
  .gitignore (.scratch/, dist/, node_modules/, screenshots/, coverage/), .gitattributes (LFS), LICENSE
  assets/models/source/hazel.glb        # the user's original Tripo export (LFS)
  assets/models/PROVENANCE.md, assets/tripo-spend.tsv
  assets/art/                           # Codex originals + PROVENANCE.md
  public/models/hazel.glb               # prepared game model
  public/textures/*.jpg, public/backdrops/*.jpg, public/ui/*.jpg
  tools/blender/prepare_skinned.py, tools/blender/render_clips.py, tools/codex-image.sh
  scripts/smoke.mjs
  src/main.ts                           # boot: renderer, loop, scenes
  src/sim/   rng.ts input.ts replay.ts loop.ts collision.ts body.ts tuning.ts player.ts
             moves.ts combat.ts style.ts throwables.ts enemies/{beetle,hornet,crow}.ts
             boss/badger.ts pickups.ts level.ts validate.ts reach.ts sim.ts difficulty.ts hash.ts
  src/levels/ sandbox.ts whispering-oaks.ts
  src/view/  renderer.ts quality.ts post.ts lighting.ts materials.ts outline.ts camera.ts
             character.ts clip-map.ts tail.ts graybox.ts kit/{tree,rock,flora,log,ground}.ts
             backdrops.ts particles.ts enemies/{beetle,hornet,crow,badger}.ts fx.ts perf.ts
  src/input/ sampler.ts                 # DOM/gamepad → InputFrame (the browser-only half of input)
  src/audio/ sfx.ts music.ts
  src/ui/    ui.ts hud.ts screens.ts settings.ts storage.ts glyphs.ts ui.css
  tests/*.test.ts (node), tests/*.browser.test.ts (browser), tests/e2e/*.spec.ts (Playwright)
  tests/replays/*.json
```

---

### Task 1: Scaffold, toolchain and CI

**Files:**

- Create: everything in the root list above, plus `src/main.ts`, `scripts/smoke.mjs` and
  `tests/scaffold.test.ts`.
- Move: `.scratch/hazel/inspect.py` → `tools/blender/inspect_model.py`. It writes renders to the
  folder given as its second argument.

**Interfaces:**

- Produces:
  - `just setup|fmt|lint|test|security|build|run|clean|ci`.
  - `scripts/smoke.mjs <url> <outDir>`: boots the page and fails on any console error or `pageerror`.
  - `#game` canvas and `#ui` overlay root in `index.html`.

- [ ] **Step 1: Set up git LFS and ignores.** Write `.gitattributes`:
      `*.glb *.png *.jpg *.jpeg *.webp filter=lfs diff=lfs merge=lfs -text`, one line per pattern. Run
      `git lfs install --local`.
- [ ] **Step 2: Copy pinball's configs and adapt them.** Copy pinball's `tsconfig.json`,
      `.prettierrc.json`, `justfile` (whole recipe set, plus `smoke` and `check`) and
      `vite.config.ts` (the `BASE_PATH` base, plus node and browser Vitest projects).
  - Rename the `package.json` name to `nutshell-ninja`.
  - Dependencies: `three@0.187.0`. Dev dependencies, exact versions: `@types/three@0.187.0`,
    `vite@8.4.2`, `vitest@5.1.2`, `@vitest/browser-playwright@5.1.2`, `@vitest/coverage-v8@5.1.2`,
    `typescript@7.0.2`, `prettier@3.10.2`, `playwright@1.66.0`, `wait-on`, `@types/node@^24`.
  - Check the Vitest 5 `projects` config syntax against `node_modules/vitest` types before relying on
    pinball's v4 shape.
  - Drop pinball's coverage thresholds for now. Leave a comment to ratchet them once the suite
    exists.
- [ ] **Step 3: Write `src/main.ts`.** It sets up a three.js `WebGLRenderer` on `#game`, a lit test
      cube and a resize handler. MIT `LICENSE` with "Copyright (c) 2026 Loopback Games". Smoke viewports
      are desktop only: 1920×1080 and 1366×768.
- [ ] **Step 4: Write a trivial test.** `tests/scaffold.test.ts` asserts that `1 + 1 === 2` and that
      importing `three` gives `REVISION === '187'`.
- [ ] **Step 5: Run `just setup && just ci`.** Expected: lint, tests, build and smoke all pass, and
      `screenshots/desktop.png` shows the cube.
- [ ] **Step 6: Commit** the scaffold (spec, plan, `hazel.glb` source via LFS):
      `chore: scaffold Nutshell Ninja with vite, vitest, playwright, mise and just`.

---

### Task 2: Engine core — RNG, fixed loop, input frames, replays

**Files:**

- Create: `src/sim/rng.ts`, `src/sim/loop.ts`, `src/sim/input.ts`, `src/sim/replay.ts` and
  `src/input/sampler.ts`.
- Test: `tests/engine.test.ts` and `tests/input.browser.test.ts`.

**Interfaces (produces):**

```ts
// rng.ts — mulberry32
export class Rng {
  constructor(seed: number);
  next(): number;
  range(min: number, max: number): number;
  int(min: number, maxExclusive: number): number;
  get state(): number;
}

// loop.ts
export const SIM_HZ = 120;
export const DT = 1 / SIM_HZ;
export const MAX_STEPS_PER_FRAME = 8;
export class FixedLoop {
  constructor(step: () => void, render: (alpha: number) => void);
  advance(elapsedSeconds: number): number; // returns steps run; drops backlog beyond the cap
}

// input.ts
export type Action =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'light'
  | 'heavy'
  | 'block'
  | 'shuriken'
  | 'bomb'
  | 'dodge'
  | 'swap'
  | 'pause';
export const ACTION_BIT: Record<Action, number>; // 1 << index, in the order above
export interface InputFrame {
  held: number;
  pressed: number;
  released: number;
  axisX: number;
}
export const AXIS_STEPS = 64; // axisX quantized to k/64, k ∈ [-64, 64]
export function nextFrame(prevHeld: number, held: number, axisX: number): InputFrame;
export function has(mask: number, a: Action): boolean;
export const KEY_BINDINGS: Readonly<Record<string, Action>>; // KeyboardEvent.code → Action
export const PAD_BUTTONS: Readonly<Record<number, Action>>; // standard-mapping index → Action

// replay.ts — run-length held masks; pressed/released are re-derived on playback
export interface ReplayFile {
  version: 1;
  seed: number;
  level: string;
  difficulty: Difficulty;
  runs: Array<[held: number, axisQ: number, count: number]>;
}
export class ReplayRecorder {
  constructor(meta: Omit<ReplayFile, 'version' | 'runs'>);
  push(f: InputFrame): void;
  toFile(): ReplayFile;
}
export class ReplayPlayer {
  constructor(file: ReplayFile);
  next(): InputFrame | null;
}

// src/input/sampler.ts (browser)
export class InputSampler {
  constructor(target: Window, getPads: () => readonly (Gamepad | null)[]);
  sample(): InputFrame; // call once per sim tick
  rebaseline(): void; // current physical held set becomes "already held" (no presses)
  lastDevice: 'keyboard' | 'gamepad';
}
```

`Difficulty = 'story' | 'normal' | 'ninja'` is exported from `src/sim/difficulty.ts`, created here as a
type-only stub and filled in Task 8.

**Bindings:**

| Action       | Keyboard (`KeyboardEvent.code`)         | Gamepad                                     |
| ------------ | --------------------------------------- | ------------------------------------------- |
| left / right | `KeyA`/`ArrowLeft`, `KeyD`/`ArrowRight` | left stick X (dead zone 0.25), D-pad 14/15  |
| up / down    | `KeyW`/`ArrowUp`, `KeyS`/`ArrowDown`    | left stick Y (dead zone 0.5), D-pad down 13 |
| jump         | `Space`                                 | button 0 (A)                                |
| light        | `KeyJ`                                  | button 2 (X)                                |
| heavy        | `KeyK`                                  | button 3 (Y)                                |
| block        | `KeyU`                                  | button 4 (LB)                               |
| shuriken     | `KeyL`                                  | button 5 (RB)                               |
| bomb         | `KeyI`                                  | button 7 (RT, pressed when value > 0.5)     |
| dodge        | `ShiftLeft`, `ShiftRight`               | button 1 (B)                                |
| swap         | `KeyQ`                                  | D-pad up 12                                 |
| pause        | `Escape`                                | button 9 (Start)                            |

- [ ] **Step 1: Write the failing node tests** in `tests/engine.test.ts`:
  - `rng is reproducible`: two `Rng(42)` produce the same first 1000 values, all in [0, 1).
  - `loop runs whole steps and carries remainder`: `advance(DT*2.5)` → 2, then `advance(DT*0.5)` → 1.
  - `loop caps catch-up`: `advance(5)` → `MAX_STEPS_PER_FRAME`, and the next `advance(0)` → 0, because
    the backlog was dropped.
  - `nextFrame derives edges`: from prev `jump` held to held `jump|light`, `pressed` is `light` only
    and `released` is 0.
  - `replay round-trips`: record 500 frames with varied masks, play them back, and the
    held/pressed/released/axisX sequences are identical. A constant mask encodes as a single run.
  - `bindings are total`: every `Action` appears in `KEY_BINDINGS` values. Every action except `up`
    appears in `PAD_BUTTONS` values; `up` comes from the stick only.
- [ ] **Step 2: Run** `vitest run --project node tests/engine.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `rng.ts`, `loop.ts`, `input.ts` and `replay.ts` to the interfaces above.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Write browser tests** in `tests/input.browser.test.ts`, with `getPads` stubbed:
  - `keydown Space sets pressed jump once`: two consecutive `sample()` calls report `pressed` only on
    the first.
  - `two pads merge`: pad 0 holds A and pad 1 holds X, so `held` has `jump|light`.
  - `pad unplugged mid-hold releases`: the stub returns `[null]`, so the next sample's `released`
    includes the actions that pad held.
  - `rebaseline suppresses press`: hold J, `rebaseline()`, then `sample()`. `pressed` is 0 and `held`
    has `light`.
  - `blur clears keys`: dispatching `blur` on the window releases all keyboard-held actions.
- [ ] **Step 6: Implement `InputSampler`, run the tests, and commit:**
      `feat: add fixed-step loop, seeded rng, input frames and replays`.

---

### Task 3: Collision world and kinematic bodies

**Files:**

- Create: `src/sim/collision.ts` and `src/sim/body.ts`.
- Test: `tests/collision.test.ts`.

**Interfaces (produces):**

```ts
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export type Collider =
  | { kind: 'solid'; box: Box }
  | { kind: 'oneway'; box: Box } // collides only from above, top edge
  | { kind: 'slope'; x0: number; y0: number; x1: number; y1: number } // walkable surface, x0 < x1
  | { kind: 'hazard'; box: Box; effect: 'water' | 'thorns' }; // overlap only
export class CollisionWorld {
  constructor(colliders: readonly Collider[], cellSize?: number); /* default 4 */
  query(box: Box): readonly Collider[];
  groundHeightAt(x: number, fromY: number, maxDrop: number): number | null; // highest surface ≤ fromY
}
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  halfW: number;
  height: number;
  grounded: boolean;
  wall: -1 | 0 | 1;
  onOneWay: boolean;
  hazard: 'water' | 'thorns' | null;
}
// x is the feet center, y the feet bottom.
export interface MoveOpts {
  dropThrough: boolean;
  snapDown: number; /* default 0.25 */
}
export function moveBody(
  b: Body,
  world: CollisionWorld,
  dt: number,
  opts?: Partial<MoveOpts>,
): void;
```

The algorithm: sub-step so that each sub-move is no more than `halfW` on either axis. Resolve X, then
Y, against boxes. Slopes are walkable when |angle| ≤ 40°, and the body follows them when grounded.
One-way platforms collide only if the feet were at or above the top on the previous sub-step, moving
down, and `dropThrough` is false. Ground snapping keeps bodies glued on downhill slopes.

- [ ] **Step 1: Write the failing tests:**
  - `falls and lands on solid`: a body at y=5 above a floor top at y=0 has `y === 0` after 2 s of
    gravity 38, with `grounded` true and `vy === 0`.
  - `no tunneling at max speed`: vx=60 toward a 0.1-wide wall over 1 s; the body stops at the wall
    face with `wall === 1`.
  - `oneway from below passes`: a body jumping up through a one-way platform ends above it, then
    lands on it.
  - `drop through`: grounded on a one-way platform with `dropThrough`, the body falls below it.
  - `slope walk`: moving right on a 30° slope, y tracks the slope line within 1e-3 and `grounded`
    stays true.
  - `steep slope is a wall`: a 60° slope blocks horizontal motion.
  - `hazard flag`: overlapping a water box sets `hazard === 'water'` without blocking.
  - `grid query`: with 10,000 scattered boxes, `query` returns exactly the boxes that overlap
    (brute-force comparison).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `CollisionWorld` (uniform grid) and `moveBody`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add grid collision world and swept kinematic bodies`.

---

### Task 4: Player movement controller

**Files:**

- Create: `src/sim/tuning.ts` and `src/sim/player.ts`.
- Test: `tests/player-movement.test.ts`, plus a `tests/helpers/run.ts` helper that runs a player on a
  collider list with an input script.

**Interfaces:**

- Consumes: `Body`, `moveBody`, `CollisionWorld` (Task 3); `InputFrame`, `has` and `DT` (Task 2).
- Produces:

```ts
export type PlayerState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'doubleJump'
  | 'wallCling'
  | 'glide'
  | 'dodge'
  | 'slide'
  | 'attack'
  | 'throw'
  | 'block'
  | 'hurt'
  | 'ko';
export class Player {
  body: Body;
  state: PlayerState;
  facing: 1 | -1;
  stateTicks: number;
  invulnerable: boolean;
  airJumpsLeft: number;
  constructor(x: number, y: number);
  updateMovement(input: InputFrame, world: CollisionWorld): void; // combat hooks added in Task 8
}
export const TUNING: { readonly [k: string]: number }; // values below, all in units, seconds, u/s, u/s²
```

**`TUNING` values** (Hazel is 1 unit tall; the camera shows about 7.5 units vertically):

| Group               | Values                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body                | `halfW 0.22`, `height 0.9`, `slideHeight 0.5`                                                                                                        |
| Gravity and falling | `gravity 38`, `maxFall 20`                                                                                                                           |
| Running             | `runSpeed 6`, `groundAccel 60`, `airAccel 36`, `groundFriction 50`                                                                                   |
| Jumping             | `jumpVel 13.5` (apex ≈ 2.4), `jumpCutMul 0.45` (applied once on release while vy > 0), `doubleJumpVel 11.5`, `airJumps 1`                            |
| Jump forgiveness    | `coyoteTicks 12`, `bufferTicks 14`                                                                                                                   |
| Walls               | `wallSlideMaxFall 3`, `wallJumpVx 7`, `wallJumpVy 12.5`, `wallJumpLockTicks 18`. Cling happens when airborne, touching a wall and holding toward it. |
| Glide               | `glideMaxFall 2.2`, `glideSpeed 7`. Holding jump while vy < 0, after the double jump is used or 0.2 s after any jump.                                |
| Dodge               | `dodgeTicks 42`, `dodgeSpeed 11`, `dodgeIFrom 4`, `dodgeITo 34`, `dodgeCooldownTicks 30`                                                             |
| Slide               | `slideTicks 60`, `slideSpeed 10` decaying linearly to `runSpeed`. Triggered by down + dodge while running.                                           |

- [ ] **Step 1: Write the failing tests**, all using `run(colliders, script)` on a flat floor unless
      noted:
  - `jump apex`: tap and hold jump; peak height is 2.4 ± 0.05.
  - `short hop`: jump held for 3 ticks; peak is below 1.0.
  - `coyote`: walk off a ledge and press jump 10 ticks later; a jump happens (vy > 0). At 14 ticks
    later, no jump.
  - `buffer`: press jump 12 ticks before landing; it jumps on the landing tick.
  - `double jump once`: the third press in the air does nothing, and `airJumpsLeft` goes 1 → 0.
  - `wall cling and jump`: against a tall wall, holding right, the fall speed is ≤ 3. A jump gives
    vx = −7 and vy = 12.5, and `facing` = −1.
  - `glide caps fall`: after the double jump, holding jump keeps vy ≥ −2.2.
  - `dodge i-frames`: `invulnerable` is true exactly on ticks 4…34 of the dodge, and a second dodge
    is rejected within the cooldown.
  - `slide lowers body`: `body.height === 0.5` during the slide and restores to 0.9 after. The slide
    is blocked from standing back up under a 0.7-high ceiling.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `Player.updateMovement` as an explicit state machine (`switch (state)`).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add player movement state machine with tuned platforming`.

---

### Task 5: Prepare Hazel's model and map her clips

**Files:**

- Create: `tools/blender/prepare_skinned.py`, `tools/blender/render_clips.py`,
  `public/models/hazel.glb`, `assets/models/PROVENANCE.md`, `assets/models/previews/*.png` and
  `src/view/clip-map.ts`.
- Test: `tests/clip-map.test.ts`.

**Facts:** these come from `tools/blender/inspect_model.py`. See the spec's Amendment for the model's
measurements, facing and tail weighting.

**Interfaces (produces):**

```ts
export type AnimKey =
  | 'idle'
  | 'idleLook'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'flip'
  | 'wallCling'
  | 'glide'
  | 'dodge'
  | 'slide'
  | 'light1'
  | 'light2'
  | 'light3'
  | 'heavy'
  | 'launcher'
  | 'air1'
  | 'air2'
  | 'slam'
  | 'dash'
  | 'throw'
  | 'block'
  | 'parry'
  | 'hurt'
  | 'ko'
  | 'victory'
  | 'taunt';
export interface ClipRange {
  clip: string;
  from: number;
  to: number;
  loop: boolean;
} // seconds
export const HAZEL_CLIPS: Record<AnimKey, ClipRange>;
```

- [ ] **Step 1: Write `prepare_skinned.py IN OUT`.** Run it with
      `flatpak run org.blender.Blender -b --python <abs path> -- IN OUT`; all paths must be absolute,
      inside the repo. It does the following:
  1. Imports the GLB and strips `.001` from every action name.
  2. Adds bones `tail_01`…`tail_05` parented to `mixamorig:Hips`, running along the tail's centerline.
     The centerline is the centroid of the tail vertices (those behind the hips by more than 0.25
     units on Blender +Y), sliced into 5 equal bands by distance from the hips.
  3. Moves the weight of every tail vertex to the two nearest tail bones by band distance, so tail
     vertices keep no `LeftUpLeg` or `Head` weight.
  4. Limits weights to 4 per vertex and normalizes them.
  5. Scales the texture to 2048² JPEG at quality 88.
  6. Exports a GLB with all actions. It does not apply transforms.

  It prints `PREP tris=… actions=… tailVerts=… maxWeights=…`.

- [ ] **Step 2: Run it on `assets/models/source/hazel.glb` → `public/models/hazel.glb`.** Expected:
      `actions=46`, `maxWeights=4`, `tailVerts>300`, and the output file is under 8 MB.
- [ ] **Step 3: Write `render_clips.py`.** It renders a side-view contact sheet (12 frames) of every
      action to `assets/models/previews/clips/<name>.png`, with each frame's time stamped as a caption.
      Run it on the prepared model and **look at** `run`, `slash`, `chop`, `box_01..03`, `front_kick_01/02`,
      `flip`, `climb`, `dive`, `shoot`, `hit_*`, `defeat_03`, `swagger` and `look_around`. Confirm the tail
      no longer follows the left leg in `run`. If it still does, fix step 1 before continuing.
- [ ] **Step 4: Fill in `HAZEL_CLIPS`** using the time ranges you read off the sheets.

  | AnimKey           | Clip                                   | Loops? |
  | ----------------- | -------------------------------------- | ------ |
  | `idle`            | `idle`                                 | yes    |
  | `idleLook`        | `look_around`                          | yes    |
  | `run`             | `run`                                  | yes    |
  | `jump`            | rising part of `jump`                  | no     |
  | `fall`            | `fall`                                 | yes    |
  | `land`            | landing part of `jump_down`            | no     |
  | `flip`            | `flip`                                 | no     |
  | `wallCling`       | a hold pose from `climb`               | yes    |
  | `glide`           | arms-out section of `fall` or `dive`   | yes    |
  | `dodge`           | `dive`                                 | no     |
  | `slide`           | low part of `dive`                     | no     |
  | `light1`…`light3` | `box_01`…`box_03` strikes              | no     |
  | `heavy`           | `slash` strike only                    | no     |
  | `launcher`        | `front_kick_02`                        | no     |
  | `air1`, `air2`    | `box_02`, `front_kick_01`              | no     |
  | `slam`            | `chop` strike                          | no     |
  | `dash`            | `slash` lunge                          | no     |
  | `throw`           | `shoot` release                        | no     |
  | `block`           | brace pose from `hit_to_body_01` start | no     |
  | `parry`           | `box_03` jab                           | no     |
  | `hurt`            | `hit_to_body_02`                       | no     |
  | `ko`              | `defeat_03`                            | no     |
  | `victory`         | `swagger`                              | no     |
  | `taunt`           | `laugh_01`                             | no     |

- [ ] **Step 5: Write `tests/clip-map.test.ts`.** It loads `public/models/hazel.glb` with three's
      `GLTFLoader.parse` on the file bytes (node) and asserts:
  - every `HAZEL_CLIPS[k].clip` exists among the animations;
  - `0 ≤ from < to ≤ duration` for each range;
  - the skeleton has `tail_01..tail_05` and `mixamorig:RightHand`.

  If `GLTFLoader` needs DOM APIs for embedded JPEGs in node, make it a browser test
  (`tests/clip-map.browser.test.ts`) and fetch the file instead.

- [ ] **Step 6: Run the test.** Expected: PASS.
- [ ] **Step 7: Write `PROVENANCE.md` and commit.** In `PROVENANCE.md`, record the source (made by the
      user in the Tripo studio, 2026-12-12), the prep command, the triangle count and the tail rig. Commit:
      `feat: prepare Hazel model with tail rig and clip map`.

---

### Task 6: Sim container, level format, sandbox level and determinism

**Files:**

- Create: `src/sim/level.ts`, `src/sim/sim.ts`, `src/sim/hash.ts` and `src/levels/sandbox.ts`.
- Test: `tests/sim.test.ts`.

**Interfaces (produces):**

```ts
// level.ts
export interface Vec2 {
  x: number;
  y: number;
}
export type PickupKind =
  | 'acorn'
  | 'goldenAcorn'
  | 'berry'
  | 'bombAcorn'
  | 'bombPinecone'
  | 'bombPuffball'
  | 'shurikens'
  | 'nunchaku';
export type EnemyKind = 'beetle' | 'hornet' | 'crow';
export interface LevelDef {
  id: string;
  name: string;
  bounds: Box;
  spawn: Vec2;
  colliders: Collider[];
  checkpoints: Array<{ id: string; x: number; y: number }>;
  pickups: Array<{ kind: PickupKind; x: number; y: number }>;
  enemies: Array<{ kind: EnemyKind; x: number; y: number; perch?: Vec2[] }>;
  triggers: Array<{
    id: string;
    box: Box;
    kind: 'prompt' | 'arenaLock' | 'bossStart' | 'music';
    value: string;
  }>;
  route: Array<{ from: Vec2; to: Vec2 }>; // standing spots the validator must connect
  sections: Array<{
    id: string;
    fromX: number;
    toX: number;
    mood: 'meadow' | 'roots' | 'canopy' | 'creek' | 'gauntlet' | 'boss';
  }>;
  dressing: Array<{
    kind: string;
    x: number;
    y: number;
    z: number;
    scale: number;
    seed: number;
  }>;
}
// sim.ts
export type SimEvent = {
  type: string;
  x: number;
  y: number;
  data?: Record<string, number | string>;
};
export class Sim {
  constructor(level: LevelDef, difficulty: Difficulty, seed: number);
  readonly tick: number;
  readonly player: Player;
  readonly world: CollisionWorld;
  rng: Rng;
  step(input: InputFrame): void;
  drainEvents(): SimEvent[]; // view consumes: 'jump','land','hit','parry','pickup',...
}
// hash.ts
export function simHash(sim: Sim): string; // FNV-1a over tick, quantized (×1000|0) positions,
// velocities, health and states of all entities
```

- [ ] **Step 1: Write the failing tests:**
  - `sandbox spawns grounded`: after 60 empty steps, `player.body.grounded`.
  - `determinism`: two `Sim(sandbox,'normal',7)` instances fed the same 3,000-frame scripted input
    give equal `simHash` at every 100th tick.
  - `sim is pure`: a static scan of every `src/sim/**/*.ts` file finds no `from 'three'`, `Date`,
    `performance.`, `Math.random` or `document`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `Sim`, `simHash` and `sandbox.ts`. The sandbox has a flat run, a 2-unit
      ledge, a one-way ledge, a 30° slope, a tall wall pair for wall jumps and a 7-unit gap.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add sim container, level format and sandbox`.

---

### Task 7: Playable graybox — Hazel on screen, camera, tail spring

**Files:**

- Create: `src/view/renderer.ts` (minimal for now; expanded in Task 10), `src/view/graybox.ts`,
  `src/view/character.ts`, `src/view/tail.ts` and `src/view/camera.ts`.
- Modify: `src/main.ts`.
- Test: `tests/view.test.ts` (node: pure functions) and `tests/character.browser.test.ts`.

**Interfaces:**

- Consumes: `Sim`, `Player`, `HAZEL_CLIPS`, `FixedLoop`, `InputSampler`.
- Produces:

```ts
export function stripRootMotion(clip: AnimationClip, hips = 'mixamorig:Hips'): AnimationClip;
// the hips' .position X/Z are pinned to frame 0; Y is kept
export function animForPlayer(p: Player): { key: AnimKey; restart: boolean };
export class CharacterView {
  constructor(gltf: GLTF, clips: Record<AnimKey, ClipRange>);
  readonly root: Object3D;
  play(key: AnimKey, opts?: { fade?: number; durationSec?: number }): void; // durationSec → timeScale
  setPose(x: number, y: number, facing: 1 | -1, squash: number): void; // squash: 1 = neutral
  update(dt: number): void;
}
export class TailSpring {
  constructor(bones: Bone[] /* tail_01..05 */, stiffness = 120, damping = 12);
  update(dt: number, rootVelocity: Vector3): void; // additive rotation after the mixer update
}
export class SideCamera {
  constructor(cam: PerspectiveCamera); // fov 30, distance 14 → ~7.5 units visible vertically
  follow(target: Vec2, facing: 1 | -1, vy: number, dt: number): void;
  // look-ahead 2.0 toward facing; vertical dead zone ±1.0; critically damped, ω=6
  lock(bounds: Box | null): void; // arena lock clamps the camera so the view stays inside bounds
}
```

- Facing: the model faces +Z in three.js. `rotation.y = +π/2` faces +X and `−π/2` faces −X, turned
  over 6 frames.
- Squash: on landing, scale y to 0.85 and x/z to 1.08, recovering over 0.12 s. On jump, stretch y to
  1.1.
- Render interpolation: `lerp(prev, current, alpha)` on sim positions.

- [ ] **Step 1: Write the failing node tests:**
  - `stripRootMotion pins X/Z`: on a synthetic clip with a moving hips track, the stripped X/Z values
    are all equal to frame 0, and Y is unchanged.
  - `animForPlayer maps states`: run → `run`, a jump with vy > 0 → `jump`, doubleJump → `flip` with
    `restart: true`, glide → `glide`, wallCling → `wallCling`.
  - `camera lookahead and lock`: after 2 s of following a target moving right, `cam.x - target.x` is
    within 2.0 ± 0.1. With the lock set to an arena 10 units wide, `cam.x` stays inside it.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Write a browser test.** `character.browser.test.ts` loads `/models/hazel.glb`, builds a
      `CharacterView`, plays every `AnimKey` for 0.5 s each, and asserts it doesn't throw and that the
      `tail_05` world position changes when the root accelerates.
- [ ] **Step 6: Wire up `main.ts`.** It runs `Sim(sandbox)` with `InputSampler` → graybox colliders
      (`graybox.ts`: boxes, slopes as ramps, one-ways as thin slabs) → `CharacterView` → `SideCamera`.
      Load the GLB through `import.meta.env.BASE_URL + 'models/hazel.glb'`.
- [ ] **Step 7: Check it visually.** Run `just run`, then a Playwright script that holds right, jumps
      and double-jumps, and saves screenshots to `screenshots/graybox-*.png` at deviceScaleFactor 1.
      **Look at them:** Hazel faces the way she moves, stands on the floor without floating, the camera
      framing reads well and the tail sways. Fix anything wrong.
- [ ] **Step 8: Commit:** `feat: render playable graybox sandbox with Hazel, camera and tail spring`.

---

### Task 8: Combat core — moves, hits, hitstop, juggles, parry, style, difficulty

**Files:**

- Create: `src/sim/moves.ts`, `src/sim/combat.ts`, `src/sim/style.ts` and `src/sim/difficulty.ts`
  (filled in here).
- Modify: `src/sim/player.ts` (attack, block, hurt and ko states) and `src/sim/sim.ts`.
- Test: `tests/combat.test.ts`.

**Interfaces (produces):**

```ts
export type Weapon = 'katana' | 'nunchaku';
export type MoveName =
  'light1' | 'light2' | 'light3' | 'heavy' | 'launcher' | 'air1' | 'air2' | 'slam' | 'dash';
export interface HitWindow {
  from: number;
  to: number;
  box: Box; /* relative to feet, facing +X */
}
export interface MoveDef {
  name: MoveName;
  anim: AnimKey;
  totalTicks: number;
  cancelFrom: number;
  hits: HitWindow[];
  damage: number;
  knockback: Vec2;
  hitstopTicks: number;
  launches: boolean;
  air: boolean;
  next?: Partial<Record<'light' | 'heavy', MoveName>>;
}
export const MOVES: Record<Weapon, Record<MoveName, MoveDef>>;
export interface Hurtable {
  id: number;
  body: Body;
  facing: 1 | -1;
  health: number;
  invulnerable: boolean;
  juggle: number;
  hitstun: number;
  shield?: (fromDir: 1 | -1) => boolean;
}
export interface Attack {
  ownerId: number;
  team: 'player' | 'enemy';
  box: Box;
  damage: number;
  knockback: Vec2;
  hitstopTicks: number;
  launches: boolean;
  hitId: number;
  parryable: boolean;
  activeFromTick: number;
}
export interface HitEvent {
  attackerId: number;
  targetId: number;
  hitId: number;
  damage: number;
  parried: boolean;
  blocked: boolean;
  shielded: boolean;
}
export function resolveHits(
  attacks: readonly Attack[],
  targets: readonly Hurtable[],
  already: Set<string>,
): HitEvent[]; // each (hitId, targetId) pair lands at most once
export interface DifficultyParams {
  playerHealth: number;
  enemyDamageMul: number;
  enemySpeedMul: number;
  aggression: number;
  parryWindowTicks: number;
  autoCombo: boolean;
  bossHealth: number;
  bossP3NeedsParry: boolean;
}
export const DIFFICULTY: Record<Difficulty, DifficultyParams>;
export class StyleMeter {
  combo: number;
  points: number;
  rank: 'D' | 'C' | 'B' | 'A' | 'S';
  onHit(move: string, damage: number): void;
  onHurt(): void;
  update(): void;
}
```

**Values:**

- **Katana** (ticks at 120 Hz):

  | Move        | Total ticks | Cancel from | Active ticks | Damage | Knockback | Notes                            |
  | ----------- | ----------- | ----------- | ------------ | ------ | --------- | -------------------------------- |
  | light1      | 34          | 18          | 8–14         | 2      | (2, 0)    |                                  |
  | light2      | 36          | 20          | 9–15         | 2      | (2.5, 0)  |                                  |
  | light3      | 50          | 34          | 12–20        | 3      | (7, 3)    |                                  |
  | heavy       | 66          | 48          | 24–32        | 5      | (9, 4)    | hitstop 10                       |
  | launcher    | 52          | 30          | 12–20        | 3      | (1, 13)   | `launches`; input is up + heavy  |
  | air1 / air2 | 30          | —           | —            | 2 each | —         | air only                         |
  | slam        | 56          | —           | —            | 4      | (4, −14)  | input is down + heavy in the air |
  | dash        | 44          | —           | —            | 3      | —         | input is light during a dodge    |

  Light-attack hitstop is 5 ticks.

- **Nunchaku:** the same moves, with `totalTicks` × 0.8, damage × 0.75 (rounded, minimum 1) and
  hitbox width × 1.3.
- **Juggle:** a launched target is airborne in hitstun with gravity × 0.6. Each air hit adds 1 to
  `juggle`, and at `juggle ≥ 6` hits stop launching.
- **Parry:** pressing block within `parryWindowTicks` before a `parryable` attack's `activeFromTick`
  cancels the hit. It emits `parry`, stuns the attacker for 60 ticks and sets
  `sim.slowmoTicks = 60`, during which entity updates run only on even ticks. Holding block without
  a parry reduces damage by 50% and has no effect against bosses' unblockable attacks.
- **Style:**
  - Points per hit = damage × 10 × (1 + 0.1 × min(combo, 20)). Using the same move three times in a
    row halves its points.
  - The combo resets after 240 ticks without a hit.
  - After 180 idle ticks, points decay by 1 per tick. Taking damage loses 50% of points.
  - Ranks: D < 400 ≤ C < 1000 ≤ B < 2000 ≤ A < 3500 ≤ S.
- **Difficulty:**

  | Param                      | story | normal | ninja |
  | -------------------------- | ----- | ------ | ----- |
  | playerHealth (half-acorns) | 20    | 12     | 8     |
  | enemyDamageMul             | 0.5   | 1      | 1.5   |
  | enemySpeedMul              | 0.8   | 1      | 1.15  |
  | aggression                 | 0.5   | 1      | 1.5   |
  | parryWindowTicks           | 14    | 10     | 6     |
  | autoCombo                  | true  | false  | false |
  | bossHealth                 | 80    | 120    | 150   |
  | bossP3NeedsParry           | false | false  | true  |

  With `autoCombo`, holding light continues the string.

- [ ] **Step 1: Write the failing tests:**
  - `light string chains`: light presses at ticks 0, 20 and 42 produce light1 → light2 → light3. A
    press before `cancelFrom` is buffered, not dropped.
  - `hit lands once per swing`: one target overlapping a 7-tick-active hitbox takes damage once.
  - `hitstop freezes`: during the 5 ticks after a light hit, neither the player nor the target moves.
  - `launcher juggles`: the target's vy is > 0 after launcher. Air hits keep it aloft (its y stays
    above the floor for ≥ 2 air hits), and at juggle 6 it falls.
  - `parry window`: a block press 9 ticks before an enemy attack becomes active, on normal, gives a
    `parry` event and 0 damage. At 11 ticks, no parry and 50% damage.
  - `slowmo skips ticks`: during `slowmoTicks`, an enemy walking at constant speed covers half the
    distance.
  - `style ranks`: synthetic hits reach rank C at 400 points, and same-move spam earns fewer points
    than a varied string.
  - `auto combo on story`: holding light alone runs light1 → light3.
  - `dodge i-frames ignore hits` and `ko at zero health` (state becomes `ko`; event `playerKo`).
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add frame-data combat with hitstop, juggles, parry and style rank`.

---

### Task 9: Bark Beetle and hit feedback

**Files:**

- Create: `src/sim/enemies/beetle.ts`, `src/view/enemies/beetle.ts` and `src/view/fx.ts`.
- Modify: `src/sim/sim.ts`, so enemies spawn from `LevelDef.enemies`.
- Test: `tests/beetle.test.ts`.

**Interfaces (produces):**

- `abstract class Enemy implements Hurtable { kind; state: string; update(sim: Sim): void; attacks(): Attack[] }`,
  defined in `src/sim/enemies/enemy.ts`.
- `class Beetle extends Enemy`.
- In the view: `makeBeetleMesh(rng: Rng): Object3D`.
- `class Fx { spawn(e: SimEvent): void; update(dt): void }`, which also drives camera shake.

**Beetle values:**

- 8 HP, patrol speed 1.6, sight 6 units.
- Charge: rears up for 60 ticks, then charges at 5 u/s for 120 ticks. Contact damage is 2.
- **Shell:** a hit from the front while upright does 0 damage, emits `shellBlock`, and knocks the
  player back by (−4, 3).
- **Flipped:** a launcher or a bomb flips it for 360 ticks. While flipped it takes ×2 damage and
  deals no contact damage.
- Hits from behind do full damage.
- Bomb flipping is wired in Task 13. For now, add a `flip()` method that tests can call.

**Model:** built in code from rounded `SphereGeometry` halves with a glossy carapace (physical
material, clearcoat 1, iridescence 0.3), plus six cylinder legs moved by a sine-driven walk cycle,
antennae and big cartoon eyes (white sphere, black pupil, highlight dot).

- [ ] **Step 1: Write the failing tests:**
  - `beetle patrols and charges`: with the player 5 units away, the beetle rears up for 60 ticks and
    then moves toward the player at 5 u/s.
  - `shell blocks frontal`: a frontal light1 does 0 damage and emits `shellBlock`. From behind, it
    does 2.
  - `launcher flips`: after launcher, `state === 'flipped'` and damage is doubled.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Add hit feedback in the view.** `Fx`: hit sparks (additive billboards), wood-chip
      bursts, a shell-block ricochet spark, camera shake of 0.12 units decaying over 0.15 s on heavy hits,
      and a white flash on the hit enemy for 3 frames.
- [ ] **Step 6: Check it visually.** Add 3 beetles to the sandbox, screenshot a fight and **look at it**.
- [ ] **Step 7: Commit:** `feat: add Bark Beetle enemy with shell blocking and hit feedback`.

---

### Task 10: Look pass — renderer, quality presets, post stack, stylized materials, perf overlay

**Files:**

- Create: `src/view/quality.ts`, `src/view/post.ts`, `src/view/lighting.ts`,
  `src/view/materials.ts`, `src/view/outline.ts` and `src/view/perf.ts`.
- Modify: `src/view/renderer.ts`.
- Test: `tests/quality.test.ts` and `tests/post.browser.test.ts`.

**Interfaces (produces):**

```ts
export type Preset = 'high' | 'medium' | 'low';
export interface QualitySettings {
  renderScale: number;
  shadowMapSize: number;
  gtao: 'full' | 'half' | 'off';
  bloom: 'full' | 'half' | 'off';
  particleMul: number;
  outlines: boolean;
}
export const QUALITY: Record<Preset, QualitySettings>;
export function presetForRenderer(rendererString: string): Preset;
export function applyStylized(
  m: MeshStandardMaterial | MeshPhysicalMaterial,
  o?: { wrap?: number; rimColor?: Color; rimPower?: number; rimStrength?: number },
): void;
export function addOutline(
  mesh: Mesh | SkinnedMesh,
  thickness = 0.012,
  color = 0x2a1a12,
): Object3D;
export class PostStack {
  constructor(r: WebGLRenderer, scene: Scene, cam: Camera, q: QualitySettings);
  setSize(cssW: number, cssH: number, dpr: number): void;
  render(): void;
  dispose(): void;
}
export function frameStats(samplesMs: number[]): {
  p50: number;
  p95: number;
  p99: number;
  fps: number;
};
```

**Presets:**

| Preset | Render scale | Shadow map | GTAO | Bloom | Particles | Outlines |
| ------ | ------------ | ---------- | ---- | ----- | --------- | -------- |
| high   | 1.0          | 2048       | full | full  | 1.0       | yes      |
| medium | 0.75         | 1024       | half | half  | 0.6       | yes      |
| low    | 0.6          | 1024       | off  | off   | 0.3       | no       |

`presetForRenderer` picks the preset from the GPU name: `/NVIDIA|Radeon RX|Apple M/` gives `high`,
`/Intel|Iris|UHD/` gives `medium`, and `/SwiftShader|llvmpipe|Software/` or anything unknown gives
`low`. The user's choice in settings overrides it.

**Post stack:** `RenderPass` → `GTAOPass` (off, or `half` at half-resolution targets) →
`UnrealBloomPass` (strength 0.35, threshold 0.9, radius 0.4) → `GradeOutputPass`. That last pass is a
single ShaderPass that does lift/gamma/gain, saturation 1.08, a warm-highlights/cool-shadows split
tone and a vignette of 0.18. It then applies AgX tone mapping and sRGB output, using three's
`tonemapping_pars_fragment` / `colorspace_pars_fragment` chunks the same way `OutputPass` does.
`renderer.toneMapping` stays `NoToneMapping`, because the final pass owns it.

**Lighting:**

- Warm key light: directional, color `#ffd9a8`, intensity 2.6, with a PCF-soft shadow whose orthographic
  frustum is fitted to ±12 units around the camera target and snapped to texels.
- Cool `HemisphereLight`: `#9cc8ff` sky, `#5a4a32` ground, intensity 0.9.
- Rim light: directional from behind-left, `#bfe3ff`, intensity 1.4.
- Scene fog: `FogExp2('#cfe3d8', 0.012)`.

**Stylized material:** `applyStylized` patches `onBeforeCompile`:

- Wrap diffuse: `max((NdotL + wrap) / (1 + wrap), 0)`, with wrap 0.35.
- Rim: `rimStrength * pow(1 - NdotV, rimPower)`, with power 3 and strength 0.35.
- It sets `customProgramCacheKey`.

Use it on characters and enemies.

**Outlines:** inverted hull. A sibling `Mesh` or `SkinnedMesh` shares the geometry (and skeleton),
uses a `BackSide` `MeshBasicMaterial` whose vertex shader pushes along the normal by `thickness`, and
works with skinning.

**Perf overlay:** `?perf` shows the `WEBGL_debug_renderer_info` unmasked renderer, the preset, and
p50/p95/p99 frame times over 600 frames.

- [ ] **Step 1: Write the failing tests:**
  - `presetForRenderer`, with cases `ANGLE (NVIDIA GeForce RTX 3060…)` → high,
    `ANGLE (Intel, Mesa Intel(R) UHD Graphics 730…)` → medium, `SwiftShader` → low.
  - `frameStats percentiles`: on a known array, the expected p50, p95 and p99.
  - Browser `post resizes once`: `setSize(800, 600, 2)` on medium gives a composer render target of
    `800*2*0.75 × 600*2*0.75`. Calling it again with the same arguments changes nothing (no
    compounding).
  - Browser `stylized material compiles`: rendering one frame with a patched material gives no WebGL
    errors (`renderer.info.programs` contains it and `gl.getError() === 0`).
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Check it visually.** Screenshot the sandbox at high and low and **look at both**:
  - Hazel reads warm, with a soft rim.
  - The shadows are soft and grounded.
  - Nothing looks washed out or over-bloomed.
  - Tune the grade until it reads like a stylized animated film, not a tech demo.
- [ ] **Step 6: Commit:** `feat: add stylized lighting, post stack, quality presets and perf overlay`.

---

### Task 11: Codex art — textures, backdrops, key art, badger concept for the user

**Files:**

- Create: `tools/codex-image.sh`, `assets/art/**` (the originals), `assets/art/PROVENANCE.md`,
  `public/textures/*.jpg`, `public/backdrops/*.jpg`, `public/ui/title.jpg`,
  `assets/art/badger/concept-*.png` and `assets/art/badger/TRIPO-PROMPT.md`.

**Interfaces (produces):**

- `tools/codex-image.sh <out.png> <prompt>`: runs `codex exec` with the prompt prefixed by
  "Use your image generation tool to create …", then copies the generated image to `out.png`. First
  read `codex exec --help` and do one test run to find where Codex saves generated images and which
  flags are needed. Don't guess flags.
- Texture names, all 1024² JPEG: `bark`, `moss`, `dirt`, `leaf_litter`, `stone`, `mushroom_cap`,
  `wood_end` (log cross-section).
- Backdrop names: `sky`, `far`, `mid` and `near`, each 2048×1024 and **seamless left/right**. `far`,
  `mid` and `near` need alpha: generate them on a flat chroma color and key it out with ImageMagick
  (`magick … -fuzz 12% -transparent '#00ff00'`), then save as PNG.

**Prompt frames:**

- Textures reuse rivet's tileable frame (see `../rivet/assets/textures/PROVENANCE.md`), with
  "hand-painted stylized animated-feature look, soft shapes, rich saturated color, gentle detail"
  added.
- Backdrops: "a side-on painted background layer for a 3D animated-film-style forest side-scroller,
  {layer subject}, warm late-morning light from the left, atmospheric perspective, no characters,
  no text, horizontally seamless".
- Title key art: Hazel's silhouette is not reproduced from the model. Use a forest vista with
  light shafts, and leave empty space on the left for the HTML title.
- Badger concept: an original stocky, upright, armored badger warlord with bramble-and-bark
  samurai-style armor and a thorn-vine sash, cartoon animated-film style. Show the front view in a
  T-pose, arms clear of the body, empty hands, plantigrade feet, and a short tail curled away from
  the legs, on a plain light-gray background. Also generate a 3/4 hero view.

- [ ] **Step 1: Write the script and do one test generation.** Confirm `tools/codex-image.sh` works on
      one texture, and look at the result.
- [ ] **Step 2: Generate all textures and backdrops.** Look at each one. Re-roll anything that has
      text, seams or a muddy palette, at most twice per image. Resize with ImageMagick, and check that
      each backdrop tiles by viewing two copies side by side (`magick +append`).
- [ ] **Step 3: Generate the badger concept and write `TRIPO-PROMPT.md`.** The prompt file holds the
      text prompt plus the export checklist: GLB, a Mixamo skeleton, and these clips if the studio offers
      them: idle, walk, run, slash, box_01, front_kick_01, hit_to_body_01, defeat_02, angry_01, roar or
      `cheer`.
      **Notify the user** with `PushNotification` (load it via ToolSearch), giving the concept file path
      and asking them to make `badger.glb` in the Tripo studio. **Do not wait.** Keep going with Task 12.
- [ ] **Step 4: Write `PROVENANCE.md`** with every file, its prompt and the date.
- [ ] **Step 5: Commit:** `feat: add Codex-generated forest textures, backdrops and boss concept`.

---

### Task 12: Forest world kit, backdrops, particles, ground meshes, and the UHD 730 perf check

**Files:**

- Create: `src/view/kit/tree.ts`, `src/view/kit/rock.ts`, `src/view/kit/flora.ts`,
  `src/view/kit/log.ts`, `src/view/kit/ground.ts`, `src/view/backdrops.ts` and
  `src/view/particles.ts`.
- Test: `tests/kit.test.ts`.

**Interfaces (produces):**

```ts
export function makeTree(
  rng: Rng,
  o: { height: number; trunkRadius: number; lean: number },
): Object3D;
export function makeRock(rng: Rng, size: number): Object3D;
export function makeFlora(
  rng: Rng,
  kind: 'fern' | 'mushroom' | 'bush' | 'grassTuft' | 'flower',
): Object3D;
export function makeLog(rng: Rng, length: number, radius: number): Object3D;
export type GroundTextures = Record<
  'dirt' | 'moss' | 'bark' | 'leaf_litter' | 'stone',
  Texture
>;
export function buildGround(colliders: readonly Collider[], textures: GroundTextures): Object3D;
// each solid becomes a rounded soil block with a grass lip; each one-way becomes a branch or log;
// each slope becomes a ramp; each water hazard becomes an animated stream surface
export function buildDressing(items: LevelDef['dressing'], rng: Rng): Object3D; // InstancedMesh per kind
export class Backdrops {
  constructor(tex: Record<'sky' | 'far' | 'mid' | 'near', Texture>);
  update(cam: PerspectiveCamera): void;
} // layers at z = -80/-55/-35/-18, follow cam.x by
// (1 - parallax[i]) with parallax [0.02, 0.1, 0.25, 0.5]; UV repeat in x
export class Particles {
  constructor(kind: 'leaves' | 'pollen' | 'fireflies', count: number);
  update(dt: number, cam: Camera): void;
}
export function makeGodRays(count: number): Object3D; // additive slanted gradient planes, fog-faded
```

**Kit style:**

- Tree trunks are lathe or tube geometry with low-frequency noise bulges and flared roots, using the
  `bark` texture with a triplanar-ish UV scale of 0.5 per unit.
- Canopies are clusters of merged icosahedron blobs (detail 2), smooth-shaded, with leaf cards on an
  `InstancedMesh` around them.
- Mushrooms have glossy caps (cartoon red or cream).
- Everything uses `applyStylized` with a lower rim strength of 0.15.
- Shadows are cast by trunks, logs and rocks, but not by grass or leaf cards.

- [ ] **Step 1: Write the failing tests:**
  - `kit is deterministic`: `makeTree(new Rng(3), …)` twice gives equal vertex counts and positions.
  - `ground covers colliders`: for the sandbox, `buildGround`'s bounding box contains every solid.
  - `dressing instancing`: 500 ferns produce one `InstancedMesh` with `count === 500`.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Dress the sandbox and check it visually.** Dress the sandbox as a forest glade,
      screenshot it at high, medium and low, and **look at the shots**. It should read as a lush,
      saturated, animated-film forest with clear depth layers, and the play lane must stay readable:
      silhouettes behind the lane are darker and desaturated by fog.
- [ ] **Step 6: Run the perf check.** Launch headed Chromium via Playwright on this machine with
      `?perf`. Record the renderer string and p95 for the preset each GPU uses.
  - Try the UHD 730 with `DRI_PRIME=0` and with Chromium's `--use-angle=vulkan`.
  - Record exactly what was measured in `docs/perf.md`.
  - If Medium on Intel is over 16.7 ms p95, cut the budget until it fits, in this order: particle
    count, GTAO → off on medium, dressing density.
  - If the UHD 730 can't be reached from Chromium, say so in `docs/perf.md` and measure Low as the
    proxy.
- [ ] **Step 7: Commit:** `feat: add procedural forest kit, painted parallax backdrops and particles`.

---

### Task 13: Throwables and bomb effects

**Files:**

- Create: `src/sim/throwables.ts` and `src/view/throwables.ts`.
- Modify: `src/sim/player.ts` (throw state, inventory), `src/sim/enemies/beetle.ts` (bombs flip it)
  and `src/view/fx.ts`.
- Test: `tests/throwables.test.ts`.

**Interfaces (produces):**

```ts
export type BombKind = 'acorn' | 'pinecone' | 'puffball';
export interface Inventory {
  shurikens: number;
  bombs: Record<BombKind, number>;
}
export const INVENTORY_MAX: Inventory; // shurikens 10; acorn 5, pinecone 3, puffball 2
export const INVENTORY_START: Inventory; // shurikens 10; acorn 3, pinecone 1, puffball 1
export class Projectile {
  kind: 'shuriken' | 'stinger' | BombKind | 'bomblet';
  body: Body;
  team;
  fuse: number;
  update(sim: Sim): void;
}
export function bombLaunchVelocity(chargeTicks: number, facing: 1 | -1): Vec2; // 0..96 ticks → speed 7..15 at 50°
export function predictArc(v: Vec2, from: Vec2, world: CollisionWorld, steps: number): Vec2[];
```

**Rules:**

- **Shuriken:** speed 22, gravity 0, damage 1, interrupts (a 12-tick flinch), parryable. The player can
  throw on the ground or in the air.
- **Bombs:** the direction held at the press picks the kind: neutral = acorn, up = pinecone,
  down = puffball. Holding charges the throw for up to 96 ticks, and the view shows the `predictArc`
  dotted line. Releasing throws it.
- **Acorn bomb:** explodes on enemy contact or when its 144-tick fuse ends. Radius 2.2, damage 4,
  radial knockback 10. It flips beetles.
- **Pinecone:** on first contact it splits into 3 bomblets at −30°, 0° and +30° from vertical, each at
  speed 7, radius 1.4 and damage 2.
- **Puffball:** dropped at the feet. It makes a cloud of radius 3 for 480 ticks. Enemies inside are
  `confused`: no attacks, and they wander.
- **Pickups:** empty bushes drop nothing. Defeated enemies drop one random ammo kind (seeded) with
  probability 0.35.

- [ ] **Step 1: Write the failing tests:**
  - `shuriken travels and flinches`: it hits a beetle from behind 6 units away within 0.3 s.
  - `charge increases range`: the landing x of `predictArc` grows monotonically with charge.
  - `acorn bomb flips beetle frontally`: a bomb landing in front of a beetle flips it.
  - `pinecone splits into 3`: after first contact there are exactly 3 bomblets.
  - `puffball confuses`: an enemy inside the cloud produces no attacks for 480 ticks.
  - `inventory caps`: picking ammo up at max doesn't exceed `INVENTORY_MAX`. Throwing with 0 left
    does nothing and emits `empty`.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Build the view for throwables.** A spinning acorn-cap shuriken. Bombs as acorn, pinecone
      and puffball meshes, with a fuse spark. The explosion is a flash sphere, an expanding toon smoke puff
      ring made of soft sprites from a canvas-generated texture, plus debris. Screenshot and **look**.
- [ ] **Step 6: Commit:** `feat: add shuriken, acorn, pinecone and puffball throwables`.

---

### Task 14: Hornet and Crow

**Files:**

- Create: `src/sim/enemies/hornet.ts`, `src/sim/enemies/crow.ts`, `src/view/enemies/hornet.ts` and
  `src/view/enemies/crow.ts`.
- Test: `tests/flyers.test.ts`.

**Hornet:**

- 3 HP. Hovers 3–4 units above the ground with a sine bob, keeping a horizontal distance of 5–7 from
  the player.
- Every 264 ticks it winds up for 60 ticks (its abdomen glows), then fires a `stinger` projectile at
  speed 9 aimed at the player. Contact damage 1.
- A **parried stinger** reflects at speed 14 on the team `player` and deals 3 damage.
- The model: segmented, banded yellow and black, with translucent flickering wings (alpha planes) and
  big eyes.

**Crow:**

- 5 HP. It sits on one of its `perch` points.
- When the player comes within 9 units, it caws for 72 ticks, then swoops along a quadratic Bézier
  from the perch through the player's position at the end of the caw to a mirrored exit point, at
  speed 12. It then flies to the next perch.
- Swoop damage is 2. Hit during a swoop, it is knocked down and stunned on the ground for 180 ticks.
- The model: glossy blue-black with a big beak and a feather tuft, and flapping wing meshes.

- [ ] **Step 1: Write the failing tests:**
  - `hornet keeps distance`: with the player static, the hornet settles at a horizontal distance of
    5–7.
  - `stinger parry reflects`: parrying a stinger kills a 3-HP hornet.
  - `crow swoop passes target`: the swoop path passes within 0.3 of the locked target point.
  - `crow knocked down`: a hit during a swoop gives `state === 'grounded'` for 180 ticks.
  - `confused flyers don't attack`.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Screenshot both in the sandbox, look, and commit:**
      `feat: add Hornet and Crow flying enemies`.

---

### Task 15: Nunchaku, pickups, checkpoints, hazards, respawn

**Files:**

- Create: `src/sim/pickups.ts` and `src/view/pickups.ts`.
- Modify: `src/sim/player.ts`, `src/sim/sim.ts` and `src/main.ts` (rebaseline the input sampler on
  respawn and resume).
- Test: `tests/progression.test.ts`.

**Rules:**

- **Pickups:**
  - `acorn`: +10 score.
  - `goldenAcorn`: collectible, tracked by index for the results screen.
  - `berry`: +2 health, up to the maximum.
  - Ammo pickups add the matching ammo.
  - `nunchaku`: unlocks the second weapon, and `swap` toggles between weapons with a 20-tick lockout.
  - Pickup radius 0.6.
- **Checkpoints:** touching one makes it active and emits `checkpoint`.
- **Water hazard:** costs 2 health, then respawns the player at the active checkpoint after a 60-tick
  fade.
- **Thorns:** 1 damage plus knockback (0, 8), with a 60-tick invulnerability window.
- **Held buttons on respawn:** the sim records the actions held at the moment of respawn in a
  `suppressed` mask. Each tick it applies `pressed &= ~suppressed`, then `suppressed &= held`, so a
  button held through a respawn never counts as a new press. Because this lives in the sim, replays
  stay deterministic. Pause is handled outside the sim by `InputSampler.rebaseline()`.
- **KO:** respawns at the active checkpoint with full health. Ammo is reset to at least
  `INVENTORY_START`. Enemies in the current section reset. Collected pickups stay collected.

- [ ] **Step 1: Write the failing tests:**
  - `swap requires nunchaku`.
  - `swap changes move table` (nunchaku light1 has 27 total ticks).
  - `berry heals capped`.
  - `water respawns at checkpoint with -2`.
  - `ko respawn restores health and keeps collected golden acorns`.
  - `respawn does not register held jump as press`: a sim-level test with `nextFrame` and the
    re-baseline flag.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add nunchaku, pickups, checkpoints, hazards and respawn`.

---

### Task 16: Whispering Oaks — layout, validator, reachability, tutorial prompts

**Files:**

- Create: `src/levels/whispering-oaks.ts`, `src/sim/validate.ts` and `src/sim/reach.ts`.
- Test: `tests/level.test.ts`.

**Interfaces (produces):**

```ts
export interface LevelIssue {
  code: string;
  message: string;
  at?: Vec2;
}
export function validateLevel(l: LevelDef): LevelIssue[];
export function canReach(l: LevelDef, from: Vec2, to: Vec2): boolean;
// runs the real Player against the level's colliders under a fixed set of input scripts
// (run + jump on tick k ∈ {0, 6, 12, 18}; plus a double jump at the apex; plus glide hold; plus
// a wall jump), each for at most 360 ticks, in both directions; true if any script ends grounded
// within 0.5 of `to`
```

**Validator checks:**

- spawn, checkpoints and ground enemies stand on a surface (`groundHeightAt` within 0.05);
- nothing overlaps a solid;
- exactly 3 checkpoints and exactly 5 golden acorns;
- one `bossStart` trigger and one `arenaLock` trigger;
- every `route` edge satisfies `canReach`;
- sections tile `bounds.minX…maxX` with no gaps.

**Layout:** about 420 units long. The sections, in order:

| Section  | Length (units) | Contents                                                                                                                                        |
| -------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| meadow   | 0–60           | Tutorial prompts in order: move, jump, double jump, glide, light combo, heavy, dodge, block/parry, then shuriken and bombs at the first beetles |
| roots    | 60–130         | Low ceilings, a slide-under, one-ways and hornets                                                                                               |
| canopy   | 130–210        | A vertical wall-jump climb up trunks, branches as one-ways, crows, and the nunchaku pickup on a branch                                          |
| creek    | 210–280        | A water hazard with floating logs (static one-way colliders) and hornet cover fire                                                              |
| gauntlet | 280–360        | Mixed waves: beetles, hornets and crows                                                                                                         |
| boss     | 360–420        | A flat clearing 30 units wide with an arena lock and bramble walls                                                                              |

- **Checkpoints:** at the start of roots, canopy and gauntlet.
- **Golden acorns:** each one sits on an optional harder path: one in each of the first five sections.
- **Prompts:** text is chosen by device in Task 18, so `value` here is a prompt id.

- [ ] **Step 1: Write the failing tests:**
  - `sandbox passes the validator` (after adding a route to it).
  - `validator catches floating spawn`.
  - `canReach rejects a 12-unit gap` and `accepts a 5-unit gap`.
  - `whispering oaks is valid`: `validateLevel(whisperingOaks)` deep-equals `[]`.
  - Counts: 3 checkpoints and 5 golden acorns.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement the validator and author the level.**
      **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Dress the level and check it visually.** Set dressing density per section (meadow is
      bright and flowery; roots are dim with glowing mushrooms and fireflies; canopy has god rays; creek
      has a reflective stream; gauntlet is denser; boss is a bramble clearing). Run with the level loaded
      and take one screenshot per section. **Look at each:** composition, readability and mood shift.
- [ ] **Step 6: Commit:** `feat: add Whispering Oaks level with validator and reachability check`.

---

### Task 17: Bramble Badger boss

**Files:**

- Create: `src/sim/boss/badger.ts` and `src/view/enemies/badger.ts`.
- Modify: `src/sim/sim.ts`.
- Test: `tests/boss.test.ts`.

**Interfaces (produces):**

```ts
export type BadgerPhase = 1 | 2 | 3;
export class Badger extends Enemy {
  phase: BadgerPhase;
  staggerTicks: number;
  constructor(arena: Box, params: DifficultyParams);
  resetToPhaseStart(): void;
}
export interface BadgerView {
  root: Object3D;
  play(key: string): void;
  setPose(x: number, y: number, facing: 1 | -1): void;
  update(dt: number): void;
}
export function loadBadgerView(): Promise<BadgerView>; // public/models/badger.glb if present,
// else code-built placeholder
```

**Phases:** thresholds are at 66% and 33% of `bossHealth`.

| Attack         | Phases | Behavior                                                                                                                                                                                                         |
| -------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Charge         | 1+     | 84-tick windup (paws scrape, dust), then 9 u/s to the arena wall. Hitting the wall stuns it for 144 ticks. Contact damage 3.                                                                                     |
| Slam           | 1+     | 108-tick windup, then a jump and two shockwaves along the ground: 8 u/s outward, height 0.6, damage 2. Jumping clears them.                                                                                      |
| Thorn vines    | 2+     | Every 480 ticks, 3 spots glow for 96 ticks, then a vine erupts at each: a 1.2-wide, 3-high hazard (`thorns`) for 120 ticks.                                                                                      |
| Summon beetles | 2+     | On entering phase 2, spawns 2 beetles at the arena edges.                                                                                                                                                        |
| Claw combo     | 3      | Three strikes, each with a 42-tick tell, all parryable. Parrying all three staggers it for 360 ticks, during which it takes ×2 damage. On Ninja (`bossP3NeedsParry`), phase 3 takes 25% damage unless staggered. |

- **Placeholder view:** a chunky, code-built badger made of capsules and spheres, with a white
  face stripe and bramble armor plates. If `badger.glb` exists, use its clips through the same
  clip-map approach (`BADGER_CLIPS`, filled in when the file arrives) and the same tail-free
  `CharacterView`.

- [ ] **Step 1: Write the failing tests:**
  - `phase transitions at 66/33`.
  - `charge stuns on wall`.
  - `shockwave jumpable`: a scripted jump at the right tick takes 0 damage.
  - `vines telegraph 96 ticks before damage`.
  - `phase 2 summons 2 beetles once`.
  - `triple parry staggers`.
  - `ninja p3 damage reduction`.
  - `death mid-phase resets`: the player KO'd in phase 2 → respawn → the boss is at the start of
    phase 2 with 66% health, and the summoned beetles are cleared.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Use the badger model if it has arrived.** If `public/models/badger.glb` has arrived
      (check `~/Downloads` for a new badger GLB and copy it in), run `prepare_skinned.py` without the
      tail rig, render its clip sheets, fill in `BADGER_CLIPS` and commit the model with `PROVENANCE.md`.
      If it hasn't arrived, keep the placeholder and note it for the checkpoint. If the user says the
      studio route failed, use the spec's CLI fallback:
  - first run `--dry-run --json`;
  - check `tripo balance` before and after every paid step;
  - log a row in `assets/tripo-spend.tsv` (`date task credits_before credits_after note`, the same as
    rivet's);
  - stop and ask if the 215 cap would be exceeded.
- [ ] **Step 6: Screenshot each phase, look, and commit:**
      `feat: add Bramble Badger boss with three phases`.

---

### Task 18: UI, settings, persistence, results

**Files:**

- Create: `src/ui/ui.ts`, `src/ui/hud.ts`, `src/ui/screens.ts`, `src/ui/settings.ts`,
  `src/ui/storage.ts`, `src/ui/glyphs.ts`, `src/ui/ui.css` and `src/sim/results.ts`.
- Test: `tests/results.test.ts` and `tests/ui.browser.test.ts`.

**Interfaces (produces):**

```ts
export interface Settings {
  difficulty: Difficulty;
  preset: Preset | 'auto';
  master: number;
  music: number;
  sfx: number;
}
export interface SaveData {
  version: 1;
  settings: Settings;
  best: Record<string, { timeTicks: number; rank: Rank; golden: boolean[] }>;
}
export function loadSave(storage: Storage): SaveData; // corrupt or missing data → defaults
export function writeSave(storage: Storage, s: SaveData): void;
export type Rank = 'D' | 'C' | 'B' | 'A' | 'S';
export function levelRank(r: {
  timeTicks: number;
  parTicks: number;
  deaths: number;
  bestStyle: Rank;
  golden: number;
}): Rank; // score = time 40% + style 30% + deaths 20% + golden 10%
export function promptText(id: string, device: 'keyboard' | 'gamepad'): string;
```

**Screens:** HTML/CSS overlay, using the font stack
`"Nunito", "Avenir Next Rounded", "Segoe UI", system-ui`, weight 800–900, with no font files.

- **Title:** `title.jpg` key art, then "Nutshell Ninja" in CSS (a chunky stroke and a warm gradient),
  then the menu Start, Difficulty and Settings.
- **HUD:**
  - health shown as acorn icons in halves (inline SVG drawn in code);
  - the current weapon icon;
  - shuriken and bomb counts;
  - combo counter and style letter (it scales with a punch animation);
  - the boss health bar with phase notches;
  - the tutorial prompt bubble.
- **Pause:** Resume, Restart from Checkpoint, Settings, Quit to Title.
- **Settings:** difficulty, quality (Auto/High/Medium/Low), three volume sliders and a controls
  reference table for both devices.
- **Results:** time, acorns, golden acorns x/5, best combo, deaths and rank, plus Replay Level and
  Title.

Menus are fully navigable by keyboard (arrow keys, Enter, Esc) and by gamepad (D-pad or stick,
A, B).

- [ ] **Step 1: Write the failing tests:**
  - `levelRank` boundary cases.
  - `loadSave` with corrupt JSON returns defaults.
  - `save round-trips`.
  - `promptText` gives different glyphs for keyboard and gamepad.
  - Browser `menu navigable by keyboard`: ArrowDown + Enter on the title opens Settings.
  - Browser `pause rebaselines input`.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Screenshot the title, HUD, pause, settings and results, look, and commit:**
      `feat: add title, HUD, pause, settings and results screens`.

---

### Task 19: Audio — procedural SFX and music

**Files:**

- Create: `src/audio/sfx.ts` and `src/audio/music.ts`.
- Modify: `src/main.ts`, to unlock audio on the first input and route `SimEvent`s to sounds.
- Test: `tests/audio-map.test.ts` and `tests/audio.browser.test.ts`.

**Interfaces (produces):**

```ts
export type SfxName =
  | 'swing'
  | 'hit'
  | 'heavyHit'
  | 'shellBlock'
  | 'parry'
  | 'jump'
  | 'doubleJump'
  | 'land'
  | 'glide'
  | 'throw'
  | 'explosion'
  | 'puff'
  | 'acorn'
  | 'golden'
  | 'berry'
  | 'hurt'
  | 'ko'
  | 'checkpoint'
  | 'hornetBuzz'
  | 'crowCaw'
  | 'beetleScuttle'
  | 'bossRoar'
  | 'bossSlam'
  | 'uiMove'
  | 'uiSelect';
export const EVENT_SFX: Record<string, SfxName>; // SimEvent.type → sound
export class Sfx {
  constructor(ctx: AudioContext, out: AudioNode);
  play(name: SfxName, o?: { pan?: number; gain?: number; pitch?: number }): void;
}
export class Music {
  constructor(ctx: AudioContext, out: AudioNode, rng: Rng);
  setMode(m: 'explore' | 'combat' | 'boss' | 'silent'): void;
  update(): void;
} // 2 s crossfade
```

All sound is synthesized; there are no audio files.

- **Swings:** filtered noise sweeps. **Hits:** a thump plus a click. **Parry:** a bright bell with a
  pitch-down whoosh. **Explosion:** a noise burst plus a low sine drop.
- **Music:**
  - Karplus–Strong koto-like plucks in the _in_ scale (1, ♭2, 4, 5, ♭6) over a warm pad, plus taiko
    hits (a sine with a pitch drop and noise).
  - explore is 84 BPM and sparse; combat is 112 BPM and adds drums; boss is 128 BPM with a driving
    taiko ostinato.
  - Note choice uses the passed seeded `Rng`.
- Spatial panning by screen x.

- [ ] **Step 1: Write the failing tests:**
  - `every SimEvent type the sim emits has a sound or is listed as silent`: collect the emitted types
    by running the sandbox replay and a combat script.
  - Browser `sfx plays all names without throwing` (with an autoplay flag, as in pinball).
  - Browser `music mode switch crossfades`: gain ramps scheduled.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add procedural sound effects and adaptive music`.

---

### Task 20: Replays, end-to-end tests, final perf, README, and the checkpoint

**Files:**

- Create: `tests/e2e/slice.spec.ts`, `tests/replays/tutorial.json`, `tests/replays/boss-story.json`
  and `README.md`.
- Modify: `src/main.ts` (`?replay=<name>&fast`, plus a dev-only `?record`) and `justfile` (`e2e` in
  `ci`).

**Interfaces:**

- `?record` downloads a `ReplayFile` when you press F9.
- `?replay=<name>&fast` loads `tests/replays/<name>.json`, served from `public/replays` in dev builds
  only. It steps the sim as fast as possible and exposes `window.__nn = { tick, hash, scene, player }`
  for assertions.

- [ ] **Step 1: Record two replays** by playing in the browser, or by script, generating the inputs
      from the movement helper:
  - the tutorial from spawn through the first checkpoint;
  - a Story-difficulty boss fight from the arena checkpoint to the results screen.
- [ ] **Step 2: Write `slice.spec.ts`:**
  - `boots clean`: no console errors on the title.
  - `tutorial replay reaches checkpoint 1`: `__nn.player` x is past it, and `hash` equals the value
    stored in the replay file.
  - `boss replay reaches results`.
  - `gamepad stub moves player`: a `navigator.getGamepads` stub holds the D-pad right for 1 s, and x
    increases.
  - `screenshots`: on the Low preset, one shot per section and the boss.
- [ ] **Step 3: Run `just ci`.** Expected: all green, including e2e.
- [ ] **Step 4: Final perf pass.** Repeat Task 12's perf check across the whole level, and update
      `docs/perf.md`.
- [ ] **Step 5: Write the README.** Cover the pitch, controls (both devices), difficulty, how to
      run, the asset provenance summary and the project layout.
- [ ] **Step 6: Commit:** `test: add replay-driven end-to-end tests and README`.
- [ ] **Step 7: Checkpoint.** Stop here. Notify the user (`PushNotification`), then report:
  - how to play: `just run`;
  - what was built;
  - the perf numbers;
  - whether the badger GLB is in;
  - open issues.

  Wait for their playtest before any neighborhood or city work. Do not push.
