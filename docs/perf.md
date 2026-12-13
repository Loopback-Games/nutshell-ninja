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

Not yet measured: a headed browser on the desktop session, and the full level and boss (Task 20
repeats this check).
