import {
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  Mesh,
  TorusGeometry,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Rng } from '../../sim/rng';
import { kitMaterial, mergeParts, paint } from './shared';

const RADIAL = 18;

/** Fallen oak with a ridged bark surface and two sawn ends. The walkable logs
 * have rope lashings and a cushion of moss just below the landing height. */
export function makeLog(rng: Rng, length: number, radius: number, platform = false): Object3D {
  const rings = Math.ceil(length * 4);
  const g = new CylinderGeometry(radius, radius, length, RADIAL, rings);
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  const phase = rng.range(0, Math.PI * 2);
  const around = Math.max(1, Math.round(2 * Math.PI * radius));
  for (let i = 0; i < (RADIAL + 1) * (rings + 1); i++) {
    const a = uv.getX(i) * Math.PI * 2;
    const x = pos.getY(i);
    const taper = Math.cos((Math.PI * x) / length);
    const k =
      1 + taper * (0.055 * Math.sin(a * 7 + phase + x) + 0.045 * Math.cos(x * 4 + a * 2));
    pos.setXYZ(i, pos.getX(i) * k, x, pos.getZ(i) * k);
    uv.setXY(i, uv.getX(i) * around, uv.getY(i) * length * 0.5);
  }
  g.computeVertexNormals();
  g.rotateZ(Math.PI / 2);
  g.rotateX(phase);
  const bark = kitMaterial('log', { color: '#e5bb8c', map: 'bark' });
  const end = kitMaterial('woodEnd', { color: '#e5b57c', map: 'wood_end', roughness: 0.75 });
  const m = new Mesh(g, [bark, end, end]);
  m.castShadow = m.receiveShadow = true;
  m.userData.kind = 'log';
  if (platform) {
    const trim: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const rope = new TorusGeometry(radius + 0.003, 0.021, 6, 24);
        rope.rotateY(Math.PI / 2);
        rope.rotateZ(rng.range(-0.09, 0.09));
        rope.translate(side * (length / 2 - 0.17 - i * 0.043), 0, 0);
        trim.push(paint(rope, i === 1 ? '#94613e' : '#d39854'));
      }
    }
    for (let x = -length / 2 + 0.48; x < length / 2 - 0.42; x += rng.range(0.1, 0.23)) {
      const tuft = new IcosahedronGeometry(1, 1);
      tuft.scale(rng.range(0.12, 0.29), rng.range(0.045, 0.08), 0.14);
      tuft.translate(x, radius - 0.05, 0.068);
      trim.push(paint(tuft, new Color('#4e8129').lerp(new Color('#b6cf4a'), rng.next())));
    }
    const detail = new Mesh(
      mergeParts(trim),
      kitMaterial('log trim', { vertexColors: true, rim: 0.05 }),
    );
    detail.receiveShadow = true;
    m.add(detail);
  }
  return m;
}
