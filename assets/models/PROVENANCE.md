# Model provenance

## Hazel — `public/models/hazel.glb`

|               |                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source        | `assets/models/source/hazel.glb`, made by the project owner in the Tripo web studio and supplied 2026-12-12 (original design; Tripo AIGC metadata kept in the file)    |
| Rig           | Tripo Mixamo-named biped skeleton (65 joints) + 5 tail bones `tail_01..tail_05` added here                                                                             |
| Clips         | 46 Tripo preset animations, `.001` suffix removed                                                                                                                      |
| Prepared with | `flatpak run org.blender.Blender -b --python tools/blender/prepare_skinned.py -- assets/models/source/hazel.glb public/models/hazel.glb --tail hazel` (absolute paths) |
| Result        | 39,979 triangles, 70 joints, ≤ 4 weights per vertex, 2048² JPEG (q88) base color, 9.1 MB                                                                               |

**Tail.** As supplied, the tail's vertices were weighted mostly to `mixamorig:LeftUpLeg` and
`mixamorig:Head`, so it swung with the left leg and nodded with the head. The prep script selects
every vertex behind the back (excluding the back of the skull), and re-weights it to a 5-bone chain
parented to the hips that follows the tail's centerline, blending into the hips at the root. The
game drives that chain with a cosmetic spring; keep per-bone spring angles small (≤ 15°), because
very large bends stretch a sliver near the curl tip.

**Size.** Animations are 4.4 MB and the mesh 4.3 MB of the 9.1 MB. Meshopt compression is the
next step if load time matters; nothing is decimated yet.

**Previews.** `assets/models/previews/{front,side,back,three_q}.png` (rest pose) and
`assets/models/previews/clips/sheet_{move,melee,misc}.png` (12 frames per clip, camera tracking the
hips) were used to choose the clip ranges in `src/view/clip-map.ts`.

## Bramble Badger — `public/models/badger.glb`

|               |                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source        | `assets/models/source/badger.glb`, made by the project owner in the Tripo web studio and supplied 2026-12-12 (original design; AIGC metadata kept)          |
| Rig           | Tripo Mixamo-named biped skeleton (66 joints); no tail rig, as the tail is a short stub                                                                     |
| Clips         | 32 Tripo preset animations, `.001` suffix removed                                                                                                           |
| Prepared with | `flatpak run org.blender.Blender -b --python tools/blender/prepare_skinned.py -- assets/models/source/badger.glb public/models/badger.glb` (absolute paths) |
| Result        | 36,397 triangles, ≤ 4 weights per vertex, 2048² JPEG (q88) base color, 6.5 MB                                                                               |

The model is one unit tall; the game scales it to 1.65 units (the sim body's 1.5 times the boss
draw scale of 1.1). **Previews:** `assets/models/previews/badger/turnaround.png` (rest pose) and
`sheet_{move,combat}.png` (12 frames per clip, side view) were used to choose the clip ranges in
`BADGER_CLIPS` (`src/view/enemies/badger.ts`).
