import { Color, Group, InstancedMesh, Object3D } from 'three';
import { Rng } from '../../sim/rng';
import { oakMaterial, oakSpray } from './foliage';

/** Near-camera foliage breaks the cut edge of long banks into layers of parallax.
 * Root the fans below the moss so even the tallest leaves stay out of the lane. */
export function makeFringe() {
  const rng = new Rng(0x57ed);
  const pose = new Object3D();
  const tint = new Color();
  return (left: number, right: number, top: number): Group => {
    const group = new Group();
    group.name = 'bank foliage';
    for (let start = left; start < right; start += 14) {
      const end = Math.min(right, start + 14);
      const count = Math.ceil((end - start) * 3);
      const fans = new InstancedMesh(oakSpray, oakMaterial(), count);
      for (let i = 0; i < count; i++) {
        const x = rng.range(start, end);
        const front = i % 3 === 0;
        const s = rng.range(0.95, 1.6) * (front ? 1.55 : 1);
        const drop = front ? rng.range(0.16, 0.62) : rng.range(0.04, 0.46);
        pose.position.set(x, top - 0.5 * s - drop, front ? 3.3 : 2.05);
        pose.rotation.y = rng.range(-0.8, 0.8);
        pose.scale.set(s * rng.range(1.1, 1.7), s, s);
        pose.updateMatrix();
        fans.setMatrixAt(i, pose.matrix);
        tint.set(front ? '#224264' : '#417875').multiplyScalar(rng.range(0.65, 1.2));
        fans.setColorAt(i, tint);
      }
      fans.receiveShadow = true;
      group.add(fans);
    }
    return group;
  };
}
