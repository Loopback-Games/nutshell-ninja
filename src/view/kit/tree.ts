import {
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  ShapeGeometry,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../../sim/rng';
import { applyStylized } from '../materials';
import { heightShade, kitMaterial, makeNoise2, mergeParts, paint, smooth } from './shared';

const TRUNK_SEGMENTS = 28;
const LEAF_CARDS = 210;

export interface TreeOptions {
  height: number;
  trunkRadius: number;
  /** Horizontal drift of the top, in units per unit of height². */
  lean: number;
}

let leafMaterial: MeshStandardMaterial | null = null;
function leafCardMaterial(): MeshStandardMaterial {
  if (leafMaterial) return leafMaterial;
  leafMaterial = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.7,
    side: DoubleSide,
  });
  applyStylized(leafMaterial, { rimStrength: 0.1, wrap: 0.6 });
  return leafMaterial;
}

let leafGeometry: BufferGeometry | null = null;
function leafCard(): BufferGeometry {
  if (leafGeometry) return leafGeometry;
  const s = new Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.09, 0.1, 0, 0.26);
  s.quadraticCurveTo(-0.09, 0.1, 0, 0);
  leafGeometry = new ShapeGeometry(s, 3);
  return leafGeometry;
}

/** A chunky storybook tree: flared, bulging trunk with roots, branches and blobby canopy. */
export function makeTree(rng: Rng, o: TreeOptions): Object3D {
  const root = new Group();
  root.userData.kind = 'tree';
  const trunkTop = o.height * rng.range(0.55, 0.65);
  const noise = makeNoise2(rng, 3);
  const leanAt = (y: number) => (o.lean * y * y) / Math.max(1, trunkTop);

  // Trunk: a lathe profile with a root flare and taper, bulged by low-frequency noise.
  const pts: Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = o.trunkRadius * (1 + 1.1 * Math.exp(-t * 10)) * (1 - 0.4 * t);
    pts.push(new Vector2(Math.max(0.02, r), -0.3 + t * (trunkTop + 0.3)));
  }
  const trunk = new LatheGeometry(pts, TRUNK_SEGMENTS);
  const pos = trunk.getAttribute('position');
  const uv = trunk.getAttribute('uv');
  const circumference = 2 * Math.PI * o.trunkRadius;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k =
      1 +
      0.16 * noise(Math.cos(a) * 2 + Math.sin(a), y * 0.6) +
      0.075 * Math.cos(7 * a + y * 1.2);
    pos.setXYZ(i, x * k + leanAt(Math.max(0, y)), y, z * k);
    uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(circumference * 0.5)), y * 0.5);
  }
  trunk.computeVertexNormals();
  const bark = kitMaterial('bark', { color: '#cba389', map: 'bark' });
  const trunkMesh = new Mesh(trunk, bark);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  root.add(trunkMesh);

  // Roots: tapered tubes curling from the flare into the ground.
  const rootCount = rng.int(4, 7);
  const roots: BufferGeometry[] = [];
  for (let i = 0; i < rootCount; i++) {
    const a = (i / rootCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const reach = o.trunkRadius * rng.range(1.8, 2.8);
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a));
    const curve = new CatmullRomCurve3([
      dir
        .clone()
        .multiplyScalar(o.trunkRadius * 0.9)
        .setY(o.trunkRadius * 0.9),
      dir
        .clone()
        .multiplyScalar(o.trunkRadius * 1.6)
        .setY(o.trunkRadius * 0.25),
      dir.clone().multiplyScalar(reach).setY(-0.15),
    ]);
    roots.push(taperedTube(curve, o.trunkRadius * 0.32, 10));
  }

  // Branches reaching from the upper trunk into the canopy.
  const crown = new Vector3(leanAt(trunkTop), trunkTop, 0);
  const canopyR = o.height * 0.22;
  const branchCount = rng.int(2, 4);
  const blobCenters: Vector3[] = [crown.clone().add(new Vector3(0, canopyR * 0.6, 0))];
  for (let i = 0; i < branchCount; i++) {
    const a = rng.range(0, Math.PI * 2);
    const y0 = trunkTop * rng.range(0.42, 0.78);
    const start = new Vector3(leanAt(y0), y0, 0);
    const end = crown
      .clone()
      .add(
        new Vector3(
          Math.cos(a) * canopyR * 1.1,
          canopyR * rng.range(0.1, 0.6),
          Math.sin(a) * canopyR * 0.6,
        ),
      );
    const mid = start
      .clone()
      .lerp(end, 0.5)
      .add(new Vector3(Math.cos(a) * canopyR * 0.27, -canopyR * 0.24, 0));
    roots.push(taperedTube(new CatmullRomCurve3([start, mid, end]), o.trunkRadius * 0.56, 12));
    blobCenters.push(end);
  }
  const woody = mergeWoody(roots);
  const woodyMesh = new Mesh(woody, bark);
  woodyMesh.castShadow = true;
  woodyMesh.receiveShadow = true;
  root.add(woodyMesh);

  // Canopy: overlapping icosahedron blobs, welded and smooth-shaded, darker underneath.
  const extra = rng.int(3, 6);
  for (let i = 0; i < extra; i++) {
    const a = rng.range(0, Math.PI * 2);
    blobCenters.push(
      crown
        .clone()
        .add(
          new Vector3(
            Math.cos(a) * canopyR * rng.range(0.4, 1.0),
            canopyR * rng.range(0.2, 1.1),
            Math.sin(a) * canopyR * rng.range(0.3, 0.7),
          ),
        ),
    );
  }
  const greens = ['#6eac36', '#a1bd39', '#80bc3e', '#389763'];
  const base = new Color(greens[rng.int(0, greens.length)]);
  const radii: number[] = [];
  const blobs = blobCenters.map((c) => {
    const r = canopyR * rng.range(0.55, 0.85);
    radii.push(r);
    const g = new IcosahedronGeometry(r, 4);
    const points = g.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i),
        y = points.getY(i),
        z = points.getZ(i);
      const k = 1 + 0.23 * noise(2 * x + z + c.x, 2 * y - z + c.y);
      points.setXYZ(i, x * k, y * k, z * k);
    }
    g.scale(1, rng.range(0.8, 0.95), 1);
    g.translate(c.x, c.y, c.z);
    return g;
  });
  const canopyGeo = smooth(mergeParts(blobs));
  paint(canopyGeo, base.clone().offsetHSL(rng.range(-0.02, 0.02), 0, rng.range(-0.03, 0.03)));
  canopyGeo.computeBoundingBox();
  const cb = canopyGeo.boundingBox;
  if (cb) heightShade(canopyGeo, cb.min.y, cb.max.y, 0.55);
  const colors = canopyGeo.getAttribute('color');
  const points = canopyGeo.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const variation = noise(points.getX(i) * 3, points.getY(i) * 3 + points.getZ(i));
    colors.setXYZ(
      i,
      colors.getX(i) * (1 + variation * 0.95),
      colors.getY(i) * (1 + variation * 0.55),
      colors.getZ(i) + 0.025,
    );
  }
  const canopy = new Mesh(
    canopyGeo,
    kitMaterial('canopy', { vertexColors: true, roughness: 0.9, rim: 0.12 }),
  );
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  root.add(canopy);

  // Leaf cards scattered over the canopy surface, facing outward.
  const leaves = new InstancedMesh(leafCard(), leafCardMaterial(), LEAF_CARDS);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const tint = new Color();
  for (let i = 0; i < LEAF_CARDS; i++) {
    const index = rng.int(0, blobCenters.length);
    const c = blobCenters[index] ?? crown;
    const dir = new Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    const p = c.clone().addScaledVector(dir, (radii[index] ?? canopyR) * 0.9);
    q.setFromUnitVectors(up, dir);
    const s = rng.range(1.1, 2.1) * (o.height / 9);
    m.compose(p, q, new Vector3(1.65 * s, s, s));
    leaves.setMatrixAt(i, m);
    leaves.setColorAt(
      i,
      tint.copy(base).offsetHSL(rng.range(-0.03, 0.05), 0.05, rng.range(-0.05, 0.12)),
    );
  }
  leaves.castShadow = false;
  leaves.receiveShadow = true;
  root.add(leaves);
  return root;
}

/** A tube along a curve that tapers from `radius` to a point. */
export function taperedTube(
  curve: CatmullRomCurve3,
  radius: number,
  segments: number,
): BufferGeometry {
  const g = new TubeGeometry(curve, segments, radius, 8, false);
  const pos = g.getAttribute('position');
  const ring = 9;
  const centre = new Vector3();
  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    curve.getPointAt(t, centre);
    const k = 1 - 0.85 * t;
    for (let j = 0; j < ring; j++) {
      const i = s * ring + j;
      if (i >= pos.count) break;
      pos.setXYZ(
        i,
        centre.x + (pos.getX(i) - centre.x) * k,
        centre.y + (pos.getY(i) - centre.y) * k,
        centre.z + (pos.getZ(i) - centre.z) * k,
      );
    }
  }
  g.computeVertexNormals();
  return g;
}

function mergeWoody(parts: BufferGeometry[]): BufferGeometry {
  // Tubes share position/normal/uv; stretch U so the bark repeats around each tube.
  for (const g of parts) {
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('makeTree: could not merge roots and branches');
  return merged;
}
