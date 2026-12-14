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
  cottage: 5,
  log: 3.4,
};

/** Soft contact shadows remain visible when the low preset turns off screen-space AO. */
export function contactShadow(opacity = 0.66) {
  const plane = new PlaneGeometry(1, 1, 8, 8);
  const p = plane.getAttribute('position');
  const color = new BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    const r2 = 4 * (p.getX(i) ** 2 + p.getY(i) ** 2);
    color.setXYZW(i, 0.012, 0.009, 0.027, opacity * Math.max(0, 1 - r2) ** 2);
  }
  plane.setAttribute('color', color);
  plane.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const shadow = new Mesh(plane, mat);
  shadow.layers.set(FX_LAYER);
  return shadow;
}

export function groundShade(items: LevelDef['dressing']) {
  const feet = contactShadow();
  feet.scale.set(0.85, 1, 0.54);
  const plants = items.filter((item) => widths[item.kind] !== undefined);
  const shade = new InstancedMesh(feet.geometry, feet.material, plants.length);
  shade.layers.set(FX_LAYER);
  const matrix = new Matrix4();
  plants.forEach((item, i) => {
    const width = item.scale * (widths[item.kind] ?? 1);
    matrix.makeScale(width, 1, item.kind === 'log' ? item.scale : width * 0.72);
    matrix.setPosition(item.x, item.y + 0.038, item.z);
    shade.setMatrixAt(i, matrix);
  });
  return { shade, feet };
}
