import {
  ConeGeometry,
  IcosahedronGeometry,
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Object3D,
} from 'three';
import { heightShade, kitMaterial, mergeParts, paint } from './shared';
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

/** Scalloped pads with a few blades growing through them, shared by every bank. */
function mossPad() {
  const cushion = new IcosahedronGeometry(1, 0);
  const parts: BufferGeometry[] = [paint(cushion, '#81b154')];
  for (let i = -3; i <= 3; i++) {
    const blade = new ConeGeometry(0.14, 1.1, 3);
    blade.rotateZ(-i * 0.22);
    blade.translate(i * 0.25, 1.04 - 0.095 * Math.abs(i), 0.2 * Math.sin(i * 3.5));
    parts.push(paint(blade, i % 2 ? '#d9eb68' : '#aed448'));
  }
  const g = mergeParts(parts);
  heightShade(g, -0.73, 1.3, 0.1);
  return g;
}

const pad = mossPad();

/** Keep the top of every tuft within a few centimeters of the playable surface. */
export function mossEdge(left: number, right: number, top: number, front: number, rng: Rng) {
  const group = new Group();
  const pose = new Object3D();
  const tint = new Color();
  group.name = 'moss edge';
  const mat = kitMaterial('moss pads', { vertexColors: true, rim: 0.015 });
  for (let start = left; start < right; start += 16) {
    const width = Math.min(16, right - start);
    const count = Math.ceil(width * 9);
    const pads = new InstancedMesh(pad, mat, count);
    for (let i = 0; i < count; i++) {
      const x = start + (width * (i + rng.next())) / count;
      const thick = 0.5 + 0.25 * Math.cos(x * 5) + 0.25 * Math.cos(x * 11);
      const h = rng.range(0.04, 0.093) + thick * 0.05;
      pose.position.set(
        x,
        top + rng.range(-0.04, 0.015) - h * 1.17,
        front + rng.range(-0.065, 0.07),
      );
      pose.scale.set(rng.range(0.09, 0.2), h, rng.range(0.09, 0.17));
      pose.rotation.y = rng.range(-1, 1);
      pose.updateMatrix();
      pads.setMatrixAt(i, pose.matrix);
      tint
        .setRGB(rng.range(0.28, 0.75), rng.range(0.42, 0.84), 0.35)
        .multiplyScalar(0.72 + thick * 0.4);
      pads.setColorAt(i, tint);
    }
    pads.receiveShadow = true;
    group.add(pads);
  }
  return group;
}
