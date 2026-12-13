# Performance log

Target: 60 fps at 1920×1080. High on the RTX 3060, Medium on the UHD 730.

## How it was measured

- Script: Playwright Chromium (bundled build), headless, viewport 1920×1080, device scale 1.
- Page: the movement sandbox with forest dressing, `?perf&quality=<preset>`, holding Right for
  22 seconds so the camera scrolls through the scene. Figures are the overlay's last 600 frames,
  so shader compilation at startup has dropped out of the window.
- Frame times are capped by the display rate (16.7 ms), so 60.0 fps and p95 ≈ 16.7 ms mean
  "holds vsync". Headroom beyond that is not measured.
- GPU selection:
  - RTX 3060: `--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist`.
  - UHD 730: `--use-angle=gl-egl --ignore-gpu-blocklist`. ANGLE's Vulkan backend picked the
    NVIDIA card even with `DRI_PRIME=0`, so Intel was reached through EGL instead.
  - Plain headless (no flags) falls back to SwiftShader; numbers from it are meaningless.

## Results — 2026-12-12, Task 12 (forest kit, backdrops, particles)

| GPU (renderer string)                                        | Preset | fps  | p50 ms | p95 ms | p99 ms |
| ------------------------------------------------------------ | ------ | ---- | ------ | ------ | ------ |
| ANGLE (NVIDIA, Vulkan 1.4.357 (NVIDIA GeForce RTX 3060))     | high   | 60.0 | 16.7   | 16.7   | 16.8   |
| ANGLE (NVIDIA, Vulkan 1.4.357 (NVIDIA GeForce RTX 3060))     | medium | 60.0 | 16.7   | 16.8   | 16.8   |
| ANGLE (Intel, Mesa Intel UHD Graphics 730 (ADL-S GT1), GLES) | medium | 60.0 | 16.7   | 16.8   | 16.8   |
| ANGLE (Intel, Mesa Intel UHD Graphics 730 (ADL-S GT1), GLES) | low    | 60.0 | 16.7   | 16.7   | 16.8   |
| ANGLE (Intel, Mesa Intel UHD Graphics 730 (ADL-S GT1), GLES) | high   | 43.7 | 16.7   | 100.0  | 100.0  |

Medium on the UHD 730 holds 60 fps, so no budget cuts were needed. High on the UHD 730 does not
(GTAO and full-resolution bloom), which is why auto-detection picks Medium for Intel.

## Results — 2026-12-12, Task 20 (full level, studio badger, final pass)

Method: the same browser and GPU flags as above, at 1920×1080.

- **Level sections:** `?start`, Hazel placed on each section's route and running right for 6 s.
- **Replays:** `?replay=tutorial` and `?replay=boss-story` at real speed, measured for 20 s and
  25 s **from the moment the page is ready**, so first-use costs count.
- **Columns:** frame time is rAF-to-rAF; max is the single worst frame.

| Segment                      | UHD 730 Medium fps | p95 ms | p99 ms | max ms | RTX 3060 High fps | p95 ms | p99 ms | max ms |
| ---------------------------- | ------------------ | ------ | ------ | ------ | ----------------- | ------ | ------ | ------ |
| Meadow                       | 60.2               | 16.8   | 16.8   | 17     | 60.2              | 16.7   | 16.8   | 17     |
| Root tunnels                 | 60.2               | 16.7   | 16.8   | 17     | 60.2              | 16.7   | 16.8   | 17     |
| Canopy climb                 | 60.2               | 16.8   | 16.8   | 17     | 60.2              | 16.7   | 16.8   | 17     |
| Creek                        | 60.2               | 16.8   | 16.8   | 17     | 60.2              | 16.8   | 16.8   | 17     |
| Beetle gauntlet              | 60.2               | 16.8   | 16.8   | 17     | 60.2              | 16.7   | 16.8   | 17     |
| Tutorial replay, from boot   | 60.0               | 16.7   | 16.8   | 17     | 60.0              | 16.7   | 16.8   | 17     |
| Boss fight replay, from boot | 60.0               | 16.8   | 16.8   | 17     | 60.0              | 16.8   | 16.8   | 17     |

**What it took on the UHD 730.** Before this pass, Medium averaged 56 fps in the boss fight, with
a 67–150 ms frame about once a second, and the tutorial had 50–83 ms stalls. There were two
separate causes:

1. **First-use shader links.** Each new material (golden-acorn clearcoat, hornet iridescence,
   beetle sheen, alpha-tested shadow casters) linked its program the first time it came on
   screen. Counting `linkProgram` calls per frame showed every tutorial stall a few frames after
   a link. `src/view/warmup.ts` now renders the whole level once while loading, everything shown
   and unculled, plus samples of things made on demand (enemies, throwables, effects). No
   program links during play now. It adds about 0.2 s to boot on the UHD 730.
2. **GPU budget in the arena.** The main thread was about 60% idle during the stalls, and the
   arena draws more than other sections (about 1.66M triangles per frame across the main,
   shadow and AO passes, against about 1.26M elsewhere). Any one of GTAO, bloom or outlines
   switched off removed the stalls, so the arena was just past budget. Two changes fixed it:
   - Outline hulls moved to `FX_LAYER`, so the AO prepass no longer re-skins Hazel and the
     badger twice.
   - Medium fades AO out over 0.6 s while the arena is locked (`bossAo: false`). High keeps it.

Profiling scripts are not kept in the repo. Each was a Playwright page with a
`WebGL2RenderingContext` wrapper counting `linkProgram`, `texImage2D` and draw calls per frame,
plus a `Profiler` CDP session for the main thread.

Still not measured: a headed browser on the desktop session.

## Results — 2026-12-13, post stack (MSAA scope, one shadow pass)

After the enemy rebuild, Medium on the UHD 730 dropped below vsync in two places that were
already marginal: 57 fps among the canopy crows (x≈180), and 83–116 ms stalls about every 0.6 s
near the hornet glade (x≈338). Neither came from the enemies' cost on the main thread (JS was
5–6 ms per frame and no GL uploads happened in the slow frames). Any one of GTAO, bloom or
outlines switched off removed the stalls, so the GPU was just past budget.

**Method.** `EXT_disjoint_timer_query_webgl2`, which ANGLE's gl-egl backend exposes on the
UHD 730, wrapped around every framebuffer bind, so each segment of a frame got its own GPU time.
At x=338 the frame took 17.1 ms of GPU time against the 16.7 ms budget. Two costs bought nothing:

1. **The full-screen passes wrote into a 4× multisampled target.** EffectComposer clones its
   render target, so with outlines on (which needs MSAA for the scene) GTAO's output and bloom's
   composite also landed in multisampled buffers. Each paid a ~0.7 ms resolve. Now only the
   scene target is multisampled; the other ping-pong target is single-sampled, and
   `PostStack.render()` swaps back when a frame ends on the wrong one (an odd swap count when
   the boss arena fades GTAO out).
2. **The shadow map was drawn twice per frame** (about 200 draws, 0.4–0.5 ms each). three.js
   redraws shadows on every `renderer.render` call, and the GTAO normal prepass is a second one.
   `shadowMap.autoUpdate` is now off and `PostStack.render()` requests one update per frame.

GPU time per frame afterward: 15.7 ms at x=338 (was 17.1) and 15.3 ms at x=180. The image is
unchanged: screenshots at x=104 and x=300 differ from the old build by a mean of 0.3 and 0.2
out of 255.

`node tools/gallery/perf-enemies.mjs <url> gl-egl medium 104 180 300 338`, UHD 730 Medium:

| x   | Before fps | p99 ms | After fps | p99 ms |
| --- | ---------- | ------ | --------- | ------ |
| 104 | 59.5       | 16.8   | 60.0      | 16.8   |
| 180 | 57.2       | 16.8   | 60.0      | 16.8   |
| 300 | 60.0       | 16.8   | 60.0      | 16.8   |
| 338 | 53.7       | 99.9   | 60.0      | 16.8   |
