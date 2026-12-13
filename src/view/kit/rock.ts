import { IcosahedronGeometry, Mesh, type BufferGeometry, type Object3D } from 'three';
import type { Rng } from '../../sim/rng';
import { kitMaterial, makeNoise2, smooth, worldUV } from './shared';

/** A soft lumpy boulder, about `size` wide, resting on y=0. */
export function rockGeometry(rng: Rng, size: number): BufferGeometry {
  const g = smooth(new IcosahedronGeometry(1, 3));
  const noise = makeNoise2(rng, 3);
  const sx = rng.range(0.9, 1.3);
  const sy = rng.range(0.5, 0.75);
  const sz = rng.range(0.7, 1);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.18 * noise(a, y * 2.5);
    pos.setXYZ(i, x * k * sx * size * 0.5, y * k * sy * size * 0.5, z * k * sz * size * 0.5);
  }
  g.computeBoundingBox();
  const minY = g.boundingBox?.min.y ?? 0;
  g.translate(0, -minY - size * 0.08, 0);
  g.computeVertexNormals();
  worldUV(g, 0.6);
  return g;
}

export function makeRock(rng: Rng, size: number): Object3D {
  const m = new Mesh(
    rockGeometry(rng, size),
    kitMaterial('rock', { color: '#c9c3b8', map: 'stone' }),
  );
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.kind = 'rock';
  return m;
}
