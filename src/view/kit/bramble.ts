import {
  CatmullRomCurve3,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Rng } from '../../sim/rng';
import { applyStylized } from '../materials';
import { heightShade, mergeParts, paint } from './shared';

let shared: MeshStandardMaterial | null = null;
function brambleMaterial(): MeshStandardMaterial {
  if (shared) return shared;
  shared = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  applyStylized(shared, { rimStrength: 0.35 });
  return shared;
}

const UP = new Vector3(0, 1, 0);

/**
 * A clump of thorny bramble canes: a few arching tubes studded with thorns, a leaf or two and
 * the odd dark berry, merged into one vertex-colored mesh standing on y=0.
 */
export function makeBramble(rng: Rng, scale: number): Object3D {
  const parts: BufferGeometry[] = [];
  const canes = rng.int(5, 9);
  for (let i = 0; i < canes; i++) {
    const yaw = rng.range(0, Math.PI * 2);
    const reach = rng.range(0.5, 1.3) * scale;
    const height = rng.range(0.35, 0.95) * scale;
    const dir = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const side = new Vector3(-dir.z, 0, dir.x).multiplyScalar(rng.range(-0.5, 0.5));
    const pts = [0, 0.3, 0.6, 0.85, 1].map((t) =>
      dir
        .clone()
        .multiplyScalar(reach * t)
        .add(side.clone().multiplyScalar(Math.sin(t * Math.PI)))
        .setY(height * Math.sin(t * Math.PI * 0.92) + (t === 1 ? -0.05 : 0)),
    );
    const curve = new CatmullRomCurve3(pts);
    const r = 0.065 * scale * rng.range(0.8, 1.2);
    const tube = new TubeGeometry(curve, 16, r, 5, false);
    paint(tube, rng.next() < 0.5 ? '#5a3442' : '#4a3a2a');
    parts.push(tube);
    // Thorns along the cane, pointing outward.
    const thorns = rng.int(10, 16);
    for (let k = 0; k < thorns; k++) {
      const t = rng.range(0.08, 0.95);
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const out = new Vector3(rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1))
        .cross(tan)
        .normalize();
      const len = 0.13 * scale;
      const cone = new ConeGeometry(r * 0.9, len, 4);
      cone.translate(0, len / 2 + r * 0.6, 0);
      cone.applyQuaternion(new Quaternion().setFromUnitVectors(UP, out));
      cone.translate(p.x, p.y, p.z);
      paint(cone, '#d8c0a0');
      parts.push(cone);
    }
    for (let k = rng.int(1, 4); k > 0; k--) {
      const p = curve.getPointAt(rng.range(0.2, 0.8));
      const leaf = new SphereGeometry(0.075 * scale, 6, 4);
      leaf.scale(1.6, 0.25, 0.8);
      leaf.rotateZ(rng.range(-0.9, 0.9));
      leaf.rotateY(rng.range(0, Math.PI * 2));
      leaf.translate(p.x, p.y + 0.02, p.z);
      paint(leaf, rng.next() < 0.5 ? '#3f6a2a' : '#56803a');
      parts.push(leaf);
    }
    if (rng.next() < 0.5) {
      const p = curve.getPointAt(rng.range(0.2, 0.8));
      const berry = new SphereGeometry(0.05 * scale, 6, 4);
      berry.translate(p.x, p.y - 0.06, p.z);
      paint(berry, '#3a1838');
      parts.push(berry);
    }
  }
  const geo = mergeParts(parts);
  heightShade(geo, 0, 1.2 * scale, 0.55);
  const mesh = new Mesh(geo, brambleMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const g = new Group();
  g.add(mesh);
  g.userData.kind = 'bramble';
  return g;
}
