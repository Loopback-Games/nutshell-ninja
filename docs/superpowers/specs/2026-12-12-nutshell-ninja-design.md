# Nutshell Ninja — forest vertical slice (design)

## Context

The user wants a new Loopback Games title: a 3D side-scroller in three.js starring a ninja squirrel,
with a "beautiful cartoon, Pixar-movie stylized" look, melee combos, close-combat weapons and woodland
bombs (acorns, nuts, pinecones). Environments eventually span forest → neighborhood → city.

Decisions the user made (2026-12-12):

- **Art: hybrid.** Tripo for the hero-quality characters, code-built worlds and effects, and **Codex CLI
  image generation** for textures, painted backgrounds, concept art and UI art.
- **Audience: both, layered.** Kid-friendly tone and easy to pick up; combos, juggles, parries and tough
  bosses for skilled players.
- **Platform: desktop browsers, keyboard + gamepad.** No touch/mobile.
- **First milestone: one polished forest level** (movement, combat, weapons, bombs, enemies, boss), then
  **pause for the user's reaction** before neighborhood/city.
- **Tripo budget: stay within the 215 credits on the account.** The user supplied the hero, rigged with
  46 animations. Tripo is used only for the boss. Regular enemies and props are built in code.
- **Working title: Nutshell Ninja** (repo `nutshell-ninja`). Hero name "Hazel" is my proposal.

Workspace facts this builds on: sibling browser games (`pinball/`) use TS + Vite + Vitest + Playwright +
mise + just with `just ci` as the single CI entry, MIT "Loopback Games", published at
`loopback-games.github.io/<name>/`. `rivet/` already proved the asset pipeline: `codex exec` image gen with
a prompt frame + `PROVENANCE.md`, Tripo with a spend ledger (`assets/tripo-spend.tsv`), and Blender
(flatpak `org.blender.Blender`) cleanup via `rivet/tools/blender/prepare_model.py`.

## Approaches considered

1. **three.js WebGLRenderer + addons post-processing, custom 2.5D physics (chosen).** Mature, every
   effect needed (shadows, GTAO, bloom, color grade, outline) exists in `three/addons`; one runtime dep.
2. three.js WebGPURenderer + TSL nodes: newer, nicer post stack, but more fallback/debug risk for a
   desktop-browser game; revisit later.
3. A physics engine (Rapier) for movement: platformer feel wants hand-tuned kinematics (coyote time,
   jump buffering, wall cling), which a rigid-body engine fights. Rejected for the player; not needed for
   bombs either (simple ballistic arcs).

## Design

### Game feel (the slice)

- **Hazel moves:** run, variable-height jump, coyote time + jump buffer, double jump (tail flip), wall
  cling / wall jump on trunks, tail glide (hold jump), dodge roll with i-frames, ground slide.
- **Melee (Twig Katana):** 3-hit light string, heavy finisher, launcher → air combo → slam, dash-attack.
  Second weapon found mid-level: **Hazelnut Nunchaku** (faster, wider, lower damage). Swap with a button.
- **Throwables:** acorn-cap shuriken (fast, low damage, interrupts), **acorn bombs** (hold to aim a
  visible arc, fuse, radial knockback), **pinecone cluster bomb** (splits into 3), **puffball smoke**
  (stuns, lets you slip past). Limited counts; refills from bushes / defeated enemies.
- **Layered depth:** hitstop, knockback, juggle state, combo counter and style rank (D→S), **parry**
  (tap block just before a hit → slow-mo counter window). Difficulty: Story (more health, slower foes,
  optional auto-combo), Normal, Ninja (aggressive AI, boss demands parries).
- **Controls:** move A/D·←/→ / stick·D-pad; jump Space / A; light J / X; heavy K / Y; block-parry U / LB;
  shuriken L / RB; bomb I / RT (hold to aim); dodge Shift / B; swap weapon Q / D-pad up; pause Esc / Start.
  Standard Gamepad API mapping.
- **Enemies (code-built, stylized):** **Bark Beetle** (front shell blocks hits: launch or flank it),
  **Hornet** (flying, fires stingers, parryable back), **Crow** (perches, swoops in an arc).
  Insects and birds are shapes procedural modeling handles well.
- **Boss (Tripo): Bramble Badger.** Three phases: charging + slam shockwaves; thorn-vine arena hazards
  and summoned beetles; enraged combos with parry-able tells.
- **Level "Whispering Oaks"** (~5–7 min): sunny meadow tutorial → root tunnels → vertical canopy climb on
  branches → creek with floating logs → beetle gauntlet → boss clearing. 3 checkpoints, 5 golden
  acorns, health berries, regular acorns as score. Results screen: time, rank, collectibles.

### Look ("Pixar-stylized")

- Warm key light + cool sky fill (hemisphere) + strong rim light; soft PCF shadows on a camera-fitted
  shadow frustum; AgX/ACES tone mapping; GTAO; subtle bloom; color grade; atmospheric depth fog.
- Character shading: `MeshStandardMaterial` extended via `onBeforeCompile` with wrap lighting
  (soft "subsurface" falloff) and fresnel rim; inverted-hull outlines (cheap, no OutlinePass).
  **Shell-fur tail**: its own mesh attached to the hip bone. Its shape is evaluated in the vertex shader
  from spring-chain points passed as uniforms. Shells are instanced and alpha-tested: 16 on High, 6 on
  Medium, cards on Low. The spring is cosmetic, updated at render time and not part of sim state.
  Squash-and-stretch on jump and land; big, readable anticipation poses.
- World: procedural stylized kit (bulbous trunks with noise displacement, canopy blobs + instanced leaf
  cards, mushrooms, ferns, rocks, fallen logs) using Codex tileable textures (bark, moss, dirt, leaf
  litter, stone). **Painted parallax backdrops** (Codex, 3–4 depth layers) behind the 3D play lane;
  god-ray light shafts, drifting leaves/pollen/fireflies, sparkle trails on acorns.
- Quality presets (High / Medium / Low) toggling GTAO, shadow resolution, fur shells, particle counts,
  render scale. Tone map, grade and fog are folded into one final pass. Medium: 0.75 render scale,
  half-res or no GTAO, one 1024 shadow map, half-res bloom. Target: **60 fps at 1080p**: High on the
  RTX 3060, Medium on the UHD 730.

### Architecture (repo `nutshell-ninja/`)

- Tooling copied from `pinball/` conventions: `mise.toml` (node 24.20.0, just, gitleaks, osv-scanner),
  `justfile` with `setup fmt lint test security build run clean ci`, Vite, TypeScript, Prettier,
  Vitest, Playwright (Chromium only). Runtime dependency: **`three` only** (MIT, very active; passes
  vetting). MIT license, "Loopback Games". Local git repo; **no remote/push until the user says so**.
- `src/engine/` — fixed-timestep loop (120 Hz sim, interpolated render), input (keyboard + Gamepad API
  → action map, input recording/replay), Web Audio procedural SFX + a synthesized ambient music loop
  (unlocked on first input), GLB loading (`GLTFLoader`), seeded RNG.
- **Determinism rules** (input replay depends on them):
  - Inputs are recorded per sim tick, with press and release flags.
  - The sim uses only the seeded RNG and never reads clocks.
  - Hitboxes come from frame-data tables, never from animation mixer time or bone positions. Mixers are
    display-only.
  - Hitstop and parry slow-mo skip sim ticks rather than changing the timestep.
  - `?replay&fast` steps ticks directly, without waiting on requestAnimationFrame.
- `src/game/` — kinematic 2.5D character physics (swept AABB vs level colliders, slopes, one-way
  platforms, walls), player state machine, combat (frame-data tables for hitboxes/hurtboxes, hitstop,
  knockback, juggles, parry), weapons + throwables, enemy AI, boss phases, pickups, checkpoints, camera
  (look-ahead follow, vertical framing, arena lock).
- `src/world/` — level data format (typed TS modules: geometry spans, colliders, spawns, triggers) +
  validator, forest kit builders, parallax backdrop layers, particles.
- `src/render/` — renderer setup, lighting rig, material extensions (rim/wrap, shell fur), post stack,
  quality presets.
- `src/ui/` — HTML/CSS overlay: title, HUD (health acorns, bomb counts, combo/rank), pause, settings
  (difficulty, quality, volume, control reference), results.
- `assets/` — `models/` (GLBs + `PROVENANCE.md`), `textures/` + `backdrops/` (Codex output + prompts in
  `PROVENANCE.md`), `tripo-spend.tsv` ledger. `tools/blender/` — adapted from `rivet`'s
  `prepare_model.py` (decimate, base color 1–2K, tail separation).

### Asset pipeline and Tripo budget (hard cap 215 = account balance)

Measured costs from `tripo usage`: image-to-model 40, text-to-model 30, retarget 10 per clip; rig cost
unknown until the first rig (assume ~25, record the real number in the ledger).

1. Codex: concept sheet for Hazel and the badger, iterated at no Tripo cost until it reads right. Draw
   them rig-friendly: front-facing T-pose, plantigrade legs, arms clear of the body, empty hands, tail as
   a small stub curled away from the legs, plain background.
2. Tripo `image-to-model` (textured, detailed), **one candidate per character**. The Codex iteration
   replaces the second candidate. Every call is validated with `--dry-run --json` first,
   `tripo balance` is checked before and after, and the spend goes in `assets/tripo-spend.tsv`.
3. `tripo anim check` (free) → `tripo anim rig` with **rig-v1.0 explicitly** (needed for `preset:biped:*`
   combat presets), `--spec mixamo` (predictable hand bones for weapon sockets) → `retarget` with
   `--animate-in-place`. Hazel clips by priority: idle, run, jump, fall, slash, front_kick, hurt, flip,
   climb, victory_celebration.
4. Blender (`tools/blender/prepare_skinned.py`, a skinned variant of rivet's `prepare_model.py`): keep the
   armature, vertex groups and actions; skip `transform_apply`; at most 4 weights per vertex; decimate the
   hero to ~20–30k tris; strip the mesh tail's weights or hide it under the code fur tail. Merge the
   per-retarget GLBs into one file with all clips, and check that bone names match across them.
5. Combat strings beyond the presets are code-layered bone offsets on top of preset clips. Clips are
   time-scaled to each move's frame-data length.
6. **Hazel is supplied by the user, so steps 1–4 apply only to the boss.**
   - **Source:** `~/Downloads/nutshell ninja.glb` (12 MB, made in Tripo), copied to
     `assets/models/source/hazel.glb` and credited in `PROVENANCE.md`.
   - **What's in the file** (read from its JSON header):
     - one skinned mesh of 39,979 triangles, with a single JPEG base-color texture;
     - a 65-joint **Mixamo-named** skeleton (`mixamorig:*`, with full finger bones and **no tail bones**);
     - **46 clips**: idle, walk, run, jump, jump_down, fall, flip, climb, dive, turn, slash, chop,
       front_kick_01/02, box_01/02/03, shoot, hit_to_body_01/02, hit_to_head, hit_to_side,
       hit_to_stomach, afraid, defeat_02/03, bow, swagger, laugh_01, angry_01/02, fold_arms,
       standing_relax, look_around, wait, and more. Clip names carry a `.001` suffix.
   - **Prep** (`tools/blender/prepare_skinned.py` plus a clip manifest):
     - Rename clips to drop `.001`.
     - Downscale the texture to 2K WebP or JPEG.
     - Keep the mesh at about 40k triangles. One hero can afford it; decimate only if the perf check
       says so.
     - Map clip sub-ranges to game moves: long clips like `slash` (6.6 s) hold several moves, so trim
       them with `AnimationUtils.subclip`.
     - Strip root motion from the hips' X/Z translation in code.
   - **Move map** (draft):

     | Game move                | Clip                                  |
     | ------------------------ | ------------------------------------- |
     | Light combo              | box_01, box_02, box_03                |
     | Heavy                    | slash, chop                           |
     | Kick launcher            | front_kick_02                         |
     | Shuriken and bomb throws | shoot, with a code-layered arm offset |
     | Double jump              | flip                                  |
     | Wall cling               | climb                                 |
     | Dodge                    | dive                                  |
     | Hurt                     | hit_to_*                              |
     | KO                       | defeat_03                             |
     | Results screen           | swagger, laugh_01, bow                |
     | Idle variety             | look_around                           |

   - **Tail:** the mesh tail is likely weighted to the hips or spine. Check it in Blender, then either
     keep it and add spring-driven tail bones, or hide it under the code-built fur tail.
   - **Two Tripo wallets.** The CLI's API platform wallet (`openapi.tripo3d.ai`, profile `default`)
     holds 215. The user's Tripo web studio shows 1,745 credits. These are most likely separate
     balances (not yet confirmed), so the CLI can't spend the studio credits.
   - **Preferred boss route** (my call; uses the studio credits):
     1. I make the Codex concept sheet and write the Tripo prompt.
     2. The user generates and rigs the Bramble Badger in the studio, the same way they made Hazel:
        a Mixamo skeleton and a similar animation set, especially the box, slash, kick and hit clips.
     3. They export it as GLB.
     4. The build pauses at the boss step until the file arrives. All other work keeps going.
   - **The CLI's 215 is the reserve**: re-rolls, an extra clip, or a landmark prop. The fallback, used
     only if the studio route doesn't work, is the CLI budget below:

     | Step                                                                       | Credits                          |
     | -------------------------------------------------------------------------- | -------------------------------- |
     | Codex concept sheet                                                        | 0                                |
     | Model, one candidate                                                       | 40                               |
     | Re-roll, only if the first fails                                           | 40                               |
     | Rig, with `--spec mixamo` so the badger shares Hazel's bone names and code | about 25                         |
     | About 8 clips: idle, walk, run, slash, box_01, front_kick_01, hurt, defeat | 80                               |
     | **Total**                                                                  | **about 185**, under the 215 cap |

     If a step would exceed the cap, stop and ask (standing Tripo rule).

### Process

- After approval: write this design to `nutshell-ninja/docs/superpowers/specs/2026-12-12-nutshell-ninja-design.md`,
  then a task-by-task implementation plan (writing-plans) in `docs/superpowers/plans/`. Commit per
  task with Conventional Commits.
- Build order:
  1. Scaffold and CI.
  2. Movement sandbox, graybox, feel first, with Hazel's real GLB loaded from the start, because her
     proportions drive the colliders and camera framing. Render a Blender turntable of her for visual
     review.
  3. Combat and one enemy.
  4. Look pass: lighting, post-processing, world kit, Codex textures and backdrops. **Then a UHD 730
     perf check.**
  5. Hazel's full move set mapped to clips, with the fur or spring tail.
  6. Remaining enemies and throwables.
  7. Level layout.
  8. Boss. I deliver the badger concept sheet and Tripo prompt early, at step 4, so the user has time
     to make the GLB in the studio. Then I build the boss AI once the file arrives.
  9. UI, audio and difficulty.
  10. Final perf pass.
  11. **Checkpoint: pause for the user's playtest.**
- Save project memory (decisions above) once the repo exists.

## Verification

- `just ci` green: Prettier, `tsc`, Vitest (physics, jump/coyote/buffer timings, combat frame data,
  parry window, state machine, level validator, input mapping, ledger parsing), Playwright e2e,
  gitleaks, osv-scanner.
- Level validator includes a reachability check: jump and glide arcs against every gap and ledge.
- Playwright e2e:
  - The page boots without console errors.
  - **Input-replay test** (`?replay&fast`): drives a deterministic run through the tutorial and
    asserts position and checkpoints.
  - A scripted boss fight on Story difficulty reaches the results screen.
  - Gamepad input is tested by stubbing `navigator.getGamepads`, since Playwright has no gamepad
    emulation.
  - E2E screenshots use the Low preset.
- Visual review: Playwright screenshots of title, each level section, boss phases; I inspect them
  before committing visual changes (bad-looking results don't get committed).
- Performance: in-game `?perf` overlay shows the WebGL renderer string (to confirm which GPU or
  SwiftShader is in use) and frame-time percentiles; measure in headed Chromium on the
  RTX 3060 (High) and UHD 730 (Medium) at 1080p. (Unverified whether headless Chromium gets the real
  GPU here; if not, the user's headed run is the source of truth.)
- Final: the user plays the slice locally (`just run`) — that review is the milestone gate.

## Amendment (2026-12-12, after inspecting `hazel.glb` in Blender)

- **Measurements.** Hazel's rest pose is 1.0 unit tall: the hips are at 0.41, the head at 0.69 and the
  ears reach 1.0. Her texture is 4096².
- **Facing.** She faces −Y in Blender, which is +Z in glTF and three.js.
- **The tail.** It's a large, sculpted S-curve with a good painted fur texture, so **it stays**. That
  replaces the code-built shell-fur tail.
- **The tail's weighting.** Most of its vertices are weighted to `mixamorig:LeftUpLeg`, so as shipped
  it would swing with her left leg.
- **Tail prep fix.** Add a five-bone `tail_01…tail_05` chain parented to `mixamorig:Hips`, and reweight
  every vertex behind the hips to that chain. At runtime, a cosmetic spring drives those bones on top
  of each clip.
