# Nutshell Ninja

A 3D side-scroller for desktop browsers, built with three.js. Hazel is a ninja squirrel with a
twig katana, hazelnut nunchaku, shuriken and a bag of woodland bombs: chestnut burrs, pinecones
that split in three and puffballs that confuse. She fights her way through the Whispering Oaks to
the Bramble Badger.

This is the first vertical slice: one complete forest level, made to look and play like the
finished game before the neighborhood and city levels are built.

## Run it

```sh
just setup   # first time: toolchain (mise), dependencies, test browsers
just run     # dev server; open the URL it prints
```

Play with a keyboard or any standard gamepad. The game picks a quality preset for your GPU:
High for discrete cards, Medium for Intel integrated graphics, and Low for software rendering.
You can change it under Settings; the change applies to the next run.

## Controls

| Action                   | Keyboard                       | Gamepad                        |
| ------------------------ | ------------------------------ | ------------------------------ |
| Move                     | `A` `D` or `←` `→`             | Left stick                     |
| Jump, double jump        | `Space`                        | Ⓐ                              |
| Glide (hold in the air)  | hold `Space`                   | hold Ⓐ                         |
| Punch (combo)            | `J`                            | Ⓧ                              |
| Kick (twice: roundhouse) | `K`                            | Ⓨ                              |
| Bash / launcher          | hold `S` / `W`, `K`            | hold stick ▼ / ▲, Ⓨ            |
| Air kick / slam          | `K` / hold `S`, `K` in the air | Ⓨ / hold stick ▼, Ⓨ in the air |
| Slide (hits and trips)   | hold `S`, `Shift`              | hold stick ▼, Ⓑ                |
| Block, parry (tap)       | `U`                            | LB                             |
| Dodge roll               | `Shift`                        | Ⓑ                              |
| Shuriken                 | `L`                            | RB                             |
| Bomb (hold to aim)       | `I`                            | RT                             |
| Choose bomb              | `E`                            | D-pad ▼                        |
| Swap weapon              | `Q`                            | D-pad ▲                        |
| Pause                    | `Esc`                          | Start                          |

If RT pauses and RB throws bombs, choose **Settings → Gamepad → Linux raw**. Auto uses
that layout for unmapped pads with at least 15 buttons. Choose Standard to override it.

Tap block just before a hit lands to parry. A parry opens a slow-motion counter window, and it
is the way through the badger's final phase on Ninja.

## Difficulty

| Setting | Health | Enemies                         | Parry window | Boss                                    |
| ------- | ------ | ------------------------------- | ------------ | --------------------------------------- |
| Story   | 10     | half damage, slower, calmer     | 14 ticks     | 80 HP; light combos chain by themselves |
| Normal  | 6      | as designed                     | 10 ticks     | 120 HP                                  |
| Ninja   | 4      | 1.5× damage, faster, aggressive | 6 ticks      | 150 HP; phase 3 must be parried         |

Health is counted in acorns, two halves each. Acorns are also what heals: each one picked up
restores a whole acorn, and defeated foes sometimes drop one while Hazel is hurt. Ticks are 1/120 s.

## The level

Whispering Oaks runs from a sunny meadow tutorial through root tunnels, a canopy climb, a creek of
floating logs and a beetle gauntlet to the boss clearing. It has three checkpoints, a trail of
berries to collect, healing acorns and five hidden ninja scrolls. The results screen ranks you on
time, style, deaths and scrolls, and shows the run's stats: time, deaths, restarts and best combo;
berries, scrolls and acorns collected; foes defeated and parries; and every throw, hit and swing
by weapon.

## Development

| Recipe       | What it does                                                                          |
| ------------ | ------------------------------------------------------------------------------------- |
| `just test`  | Vitest: node tests for the simulation, browser tests for rendering, models, UI, audio |
| `just e2e`   | Playwright against the dev server: replays, results, a gamepad stub, screenshots      |
| `just lint`  | Prettier and `tsc`                                                                    |
| `just ci`    | Everything CI runs: install, lint, security, coverage, build, smoke, e2e              |
| `just watch` | Node tests on change                                                                  |

The game runs a deterministic simulation at 120 Hz (`src/sim`), which never touches three.js,
the DOM, clocks or `Math.random`. The view interpolates between ticks (`src/view`). That is what
makes replays possible:

- `?replay=tutorial` or `?replay=boss-story` plays a recorded run, and `&fast` skips ahead
  without rendering. Replays are served in dev builds only, from `tests/replays/`.
- `?record` (dev builds) records your inputs; `F9` downloads the replay file.
- The replays are generated by test bots. After a tuning change, rewrite them with
  `WRITE_REPLAYS=1 npx vitest run tests/replays.test.ts`.

Other dev URL options:

- `?start` skips the title.
- `?quality=high|medium|low` overrides the quality preset.
- `?perf` shows a frame-time overlay.

Performance targets and measurements are in [`docs/perf.md`](docs/perf.md). The design is in
[`docs/superpowers/specs/`](docs/superpowers/specs/) and the build plan in
[`docs/superpowers/plans/`](docs/superpowers/plans/).

## Layout

```text
src/sim       deterministic game logic: physics, player, combat, enemies, boss, level format
src/levels    level data (Whispering Oaks, a sandbox)
src/view      three.js rendering: characters, materials, post stack, camera, effects, world kit
src/ui        HTML overlay: title, HUD, pause, settings, results
src/audio     procedural sound effects and adaptive music (Web Audio, no audio files)
src/input     keyboard and gamepad sampling
assets        source art and models, with provenance
public        what the game loads: prepared models, textures, backdrops
tools/blender headless Blender scripts that prepare the character models
tests         Vitest suites, Playwright specs, bot-made replays
```

## Assets

- **Characters:**
  - Hazel and the Bramble Badger are the project owner's own designs, made in the Tripo studio.
  - They were prepared for the game with `tools/blender/prepare_skinned.py`.
  - Hazel's tail gets its own bone chain, with a damped bend that follows her speed.
- **Textures, backdrops and title art:** generated with the Codex CLI. Prompts and processing are
  in [`assets/art/PROVENANCE.md`](assets/art/PROVENANCE.md).
- **Code-built:** the trees, brambles, enemies, effects, sounds and music.

Model details are in [`assets/models/PROVENANCE.md`](assets/models/PROVENANCE.md).

## License

MIT, © Loopback Games. See [`LICENSE`](LICENSE).
