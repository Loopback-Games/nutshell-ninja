import { CylinderGeometry, Mesh, type Object3D } from 'three';
import type { Rng } from '../../sim/rng';
import { kitMaterial } from './shared';

const RADIAL = 14;

/** A fallen log lying along X, centered on the origin; sawn ends show the rings. */
export function makeLog(rng: Rng, length: number, radius: number): Object3D {
  const g = new CylinderGeometry(
    radius,
    radius * rng.range(0.92, 1.05),
    length,
    RADIAL,
    1,
    false,
  );
  // Bark texel density: 0.5 repeats per unit around and along (side vertices come first).
  const uv = g.getAttribute('uv');
  const side = (RADIAL + 1) * 2;
  const around = Math.max(1, Math.round(2 * Math.PI * radius * 0.5 * 2)) / 2;
  for (let i = 0; i < side; i++) uv.setXY(i, uv.getX(i) * around, uv.getY(i) * length * 0.5);
  g.rotateZ(Math.PI / 2);
  g.rotateX(rng.range(0, Math.PI * 2));
  const bark = kitMaterial('bark', { color: '#8a6a52', map: 'bark' });
  const end = kitMaterial('woodEnd', { color: '#d9b27a', map: 'wood_end', roughness: 0.75 });
  const m = new Mesh(g, [bark, end, end]);
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.kind = 'log';
  return m;
}
