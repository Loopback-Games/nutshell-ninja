import {
  BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three';
import type { LevelDef } from '../../sim/level';
import { FX_LAYER } from '../post';

const widths: Readonly<Record<string, number>> = {
  tree: 4.4,
  bush: 1.65,
  rock: 1.5,
  fern: 1.2,
  bigMushroom: 1,
  log: 3.4,
};

/** Soft contact shadows remain visible when the low preset turns off screen-space AO. */
export function groundShade(items: LevelDef['dressing']) {
  const plane = new PlaneGeometry(1, 1, 8, 8);
  const p = plane.getAttribute('position');
  const color = new BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    const r2 = 4 * (p.getX(i) ** 2 + p.getY(i) ** 2);
    color.setXYZW(i, 0.012, 0.009, 0.027, 0.66 * Math.max(0, 1 - r2) ** 2);
  }
  plane.setAttribute('color', color);
  plane.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const plants = items.filter((item) => widths[item.kind] !== undefined);
  const shade = new InstancedMesh(plane, mat, plants.length);
  const matrix = new Matrix4();
  plants.forEach((item, i) => {
    const width = item.scale * (widths[item.kind] ?? 1);
    matrix.makeScale(width, 1, item.kind === 'log' ? item.scale : width * 0.72);
    matrix.setPosition(item.x, item.y + 0.038, item.z);
    shade.setMatrixAt(i, matrix);
  });
  const feet = new Mesh(plane, mat);
  feet.scale.set(0.85, 1, 0.54);
  for (const m of [feet, shade]) m.layers.set(FX_LAYER);
  return { shade, feet };
}
