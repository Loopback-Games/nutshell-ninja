import { DoubleSide, PlaneGeometry } from 'three';
import { kitMaterial } from './shared';

/** Bow the painted sprays toward the light so the silhouette and highlights
 * change with the angle of view. Geometry is shared by all instances. */
function spray() {
  const g = new PlaneGeometry(1, 1, 6, 6);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setZ(i, -0.55 * (x * x + y * y));
  }
  g.computeVertexNormals();
  return g;
}
export const oakSpray = spray();

export function oakMaterial() {
  const mat = kitMaterial('oak', { map: 'oak', roughness: 0.95, rim: 0.01 });
  mat.alphaTest = 0.46;
  mat.side = DoubleSide;
  return mat;
}
