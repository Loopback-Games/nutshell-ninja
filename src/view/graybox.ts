import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import type { Collider } from '../sim/collision';

const DEPTH = 3;
const MATS = {
  solid: new MeshStandardMaterial({ color: '#7a6a4f', roughness: 0.9 }),
  oneway: new MeshStandardMaterial({ color: '#9b7a4a', roughness: 0.8 }),
  slope: new MeshStandardMaterial({ color: '#6f7d4a', roughness: 0.9 }),
  water: new MeshStandardMaterial({
    color: '#3f7fa8',
    roughness: 0.2,
    transparent: true,
    opacity: 0.7,
  }),
  thorns: new MeshStandardMaterial({ color: '#5a2d3a', roughness: 0.7 }),
};

/** Plain blocks for every collider: the level as the sim sees it. */
export function buildGraybox(colliders: readonly Collider[]): Group {
  const g = new Group();
  g.name = 'graybox';
  for (const c of colliders) {
    if (c.kind === 'slope') {
      const m = new Mesh(wedge(c.x0, c.y0, c.x1, c.y1), MATS.slope);
      m.receiveShadow = m.castShadow = true;
      g.add(m);
      continue;
    }
    const b = c.box;
    const mat = c.kind === 'hazard' ? MATS[c.effect] : MATS[c.kind];
    const m = new Mesh(new BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, DEPTH), mat);
    m.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 0);
    m.receiveShadow = m.castShadow = true;
    g.add(m);
  }
  return g;
}

/** A ramp prism: the slope's surface line, extruded down to the lower end and across the lane. */
function wedge(x0: number, y0: number, x1: number, y1: number): BufferGeometry {
  const base = Math.min(y0, y1) - 4;
  const z0 = -DEPTH / 2;
  const z1 = DEPTH / 2;
  // Quad strips: top, front, back, bottom, ends.
  const p = [
    [x0, y0, z1],
    [x1, y1, z1],
    [x1, y1, z0],
    [x0, y0, z0], // top
    [x0, base, z1],
    [x1, base, z1],
    [x1, y1, z1],
    [x0, y0, z1], // front
    [x1, base, z0],
    [x0, base, z0],
    [x0, y0, z0],
    [x1, y1, z0], // back
    [x0, base, z0],
    [x0, base, z1],
    [x0, y0, z1],
    [x0, y0, z0], // left end
    [x1, base, z1],
    [x1, base, z0],
    [x1, y1, z0],
    [x1, y1, z1], // right end
  ];
  const pos: number[] = [];
  for (let q = 0; q < p.length; q += 4) {
    const [a, b, c, d] = [p[q], p[q + 1], p[q + 2], p[q + 3]];
    if (!a || !b || !c || !d) continue;
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
