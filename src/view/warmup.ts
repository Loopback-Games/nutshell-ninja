import { Group, type Object3D, type Scene } from 'three';

/**
 * Builds every shader the level can need before play starts, so a material's first appearance
 * does not stall a frame while its program links (50–80 ms on an integrated GPU).
 *
 * `samples` stand in for things made on demand (enemy views, throwables, effects). For one
 * `render` call, everything in the scene is shown and unculled, so the main, shadow and
 * ambient-occlusion passes each meet every material; then every flag is put back.
 */
export function warmUp(scene: Scene, samples: Object3D[], render: () => void): void {
  const group = new Group();
  for (const s of samples) group.add(s);
  scene.add(group);
  const saved: Array<[Object3D, boolean, boolean]> = [];
  scene.traverse((o) => {
    saved.push([o, o.visible, o.frustumCulled]);
    o.visible = true;
    o.frustumCulled = false;
  });
  try {
    render();
  } finally {
    for (const [o, visible, culled] of saved) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
    for (const s of samples) group.remove(s);
    scene.remove(group);
  }
}
