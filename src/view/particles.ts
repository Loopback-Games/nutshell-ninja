import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Euler,
  Vector3,
  type Camera,
  type Object3D,
  type Texture,
} from 'three';
import { Rng } from '../sim/rng';
import { FX_LAYER } from './post';

export type ParticleKind = 'leaves' | 'petals' | 'pollen' | 'fireflies';

/** Particles live in a box around the camera target and wrap at its edges. */
const BOX = { x: 15, yLo: -3, yHi: 9, zLo: -7, zHi: 3 };

function glowTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

interface Mote {
  p: Vector3;
  v: Vector3;
  phase: number;
  spin: Vector3;
  rot: Euler;
}

/** Ambient motes: tumbling leaves, drifting pollen or pulsing fireflies. View-only. */
export class Particles {
  readonly object: Object3D;
  private readonly motes: Mote[] = [];
  private readonly centre = new Vector3();
  private time = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();

  constructor(
    readonly kind: ParticleKind,
    count: number,
    seed = 7,
  ) {
    const rng = new Rng(seed);
    for (let i = 0; i < count; i++) {
      this.motes.push({
        p: new Vector3(
          rng.range(-BOX.x, BOX.x),
          rng.range(BOX.yLo, BOX.yHi),
          rng.range(BOX.zLo, BOX.zHi),
        ),
        v:
          kind === 'leaves' || kind === 'petals'
            ? new Vector3(rng.range(0.2, 0.7), -rng.range(0.4, 0.9), rng.range(-0.1, 0.1))
            : kind === 'pollen'
              ? new Vector3(rng.range(-0.08, 0.15), rng.range(0.02, 0.12), 0)
              : new Vector3(rng.range(-0.2, 0.2), rng.range(-0.1, 0.1), rng.range(-0.1, 0.1)),
        phase: rng.range(0, Math.PI * 2),
        spin: new Vector3(rng.range(-3, 3), rng.range(-3, 3), rng.range(-3, 3)),
        rot: new Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)),
      });
    }
    if (kind === 'leaves' || kind === 'petals') {
      const leaf = new PlaneGeometry(0.1, 0.19, 2, 4);
      const vertices = leaf.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        const y = vertices.getY(i);
        const x = vertices.getX(i) * (1 - (y / 0.095) ** 2);
        vertices.setXYZ(i, x, y, Math.abs(x) * 0.42 + y * y * 2);
      }
      if (kind === 'petals') leaf.scale(0.73, 0.5, 0.72);
      leaf.computeVertexNormals();
      const mat = new MeshStandardMaterial({
        color: '#ffffff',
        side: DoubleSide,
        roughness: 0.8,
      });
      const inst = new InstancedMesh(leaf, mat, count);
      const palette = (
        kind === 'petals'
          ? ['#ff95ba', '#ffe0e1', '#ffbed9', '#ff7289']
          : ['#c9822f', '#d9a23a', '#8fae3c', '#b5542b']
      ).map((c) => new Color(c));
      for (let i = 0; i < count; i++)
        inst.setColorAt(i, palette[rng.int(0, palette.length)] ?? new Color('#c9822f'));
      inst.frustumCulled = false;
      this.object = inst;
    } else {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('color', new BufferAttribute(new Float32Array(count * 3), 3));
      const mat = new PointsMaterial({
        size: kind === 'pollen' ? 0.06 : 0.14,
        map: glowTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
      });
      const pts = new Points(geo, mat);
      pts.frustumCulled = false;
      this.object = pts;
    }
  }

  /** Shows only this share (0–1) of the pool, so a mood can thin or hide it. */
  setShare(share: number): void {
    const n = Math.round(this.motes.length * Math.min(1, Math.max(0, share)));
    if (this.object instanceof InstancedMesh) this.object.count = n;
    else if (this.object instanceof Points) this.object.geometry.setDrawRange(0, n);
    this.object.visible = n > 0;
  }

  update(dt: number, cam: Camera): void {
    this.time += dt;
    this.centre.set(cam.position.x, cam.position.y - 1, 0);
    const wrap = (v: number, lo: number, hi: number) =>
      v < lo ? v + (hi - lo) : v > hi ? v - (hi - lo) : v;
    const c = this.centre;
    this.motes.forEach((mo, i) => {
      const sway = Math.sin(this.time * 1.3 + mo.phase);
      mo.p.x +=
        (mo.v.x + (this.object instanceof InstancedMesh ? sway * 0.5 : sway * 0.05)) * dt;
      mo.p.y += mo.v.y * dt;
      mo.p.z += mo.v.z * dt;
      // Keep each mote inside the box around the camera (relative coordinates wrap).
      const rx = wrap(mo.p.x - c.x, -BOX.x, BOX.x);
      const ry = wrap(mo.p.y - c.y, BOX.yLo, BOX.yHi);
      mo.p.x = c.x + rx;
      mo.p.y = c.y + ry;
      mo.p.z = wrap(mo.p.z, BOX.zLo, BOX.zHi);
      if (this.object instanceof InstancedMesh) {
        mo.rot.x += mo.spin.x * dt;
        mo.rot.y += mo.spin.y * dt;
        mo.rot.z += mo.spin.z * dt;
        this.q.setFromEuler(mo.rot);
        this.m.compose(mo.p, this.q, this.s.set(1, 1, 1));
        this.object.setMatrixAt(i, this.m);
      } else if (this.object instanceof Points) {
        const pos = this.object.geometry.getAttribute('position');
        const col = this.object.geometry.getAttribute('color');
        pos.setXYZ(i, mo.p.x, mo.p.y, mo.p.z);
        const k =
          this.kind === 'fireflies'
            ? Math.max(0, Math.sin(this.time * 2.2 + mo.phase)) ** 3
            : 0.55 + 0.25 * Math.sin(this.time * 3 + mo.phase);
        if (this.kind === 'fireflies') col.setXYZ(i, 1.4 * k, 1.3 * k, 0.4 * k);
        else col.setXYZ(i, 1 * k, 0.9 * k, 0.6 * k);
      }
    });
    if (this.object instanceof InstancedMesh) this.object.instanceMatrix.needsUpdate = true;
    else if (this.object instanceof Points) {
      this.object.geometry.getAttribute('position').needsUpdate = true;
      this.object.geometry.getAttribute('color').needsUpdate = true;
    }
  }
}

function rayTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const along = g.createLinearGradient(0, 0, 0, 256);
  along.addColorStop(0, 'rgba(255,236,190,0.9)');
  along.addColorStop(0.6, 'rgba(255,236,190,0.35)');
  along.addColorStop(1, 'rgba(255,236,190,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, 64, 256);
  // Soft edges across the shaft.
  g.globalCompositeOperation = 'destination-in';
  const across = g.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 64, 256);
  return new CanvasTexture(c);
}

/** Slanted additive light shafts from the upper left, faded by the scene fog. */
export function makeGodRays(count: number, seed = 11): Object3D {
  const rng = new Rng(seed);
  const root = new Group();
  root.name = 'godRays';
  const tex = rayTexture();
  for (let i = 0; i < count; i++) {
    const w = rng.range(1.2, 3);
    const h = rng.range(14, 22);
    const mat = new MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });
    mat.userData.baseOpacity = rng.range(0.16, 0.28);
    mat.opacity = mat.userData.baseOpacity as number;
    const plane = new Mesh(new PlaneGeometry(w, h), mat);
    plane.layers.set(FX_LAYER);
    plane.geometry.translate(0, -h / 2, 0);
    plane.position.set(
      (i - count / 2) * 6 + rng.range(-1.5, 1.5),
      rng.range(9, 13),
      rng.range(-12, -4),
    );
    plane.rotation.z = rng.range(0.32, 0.45);
    plane.renderOrder = 5;
    root.add(plane);
  }
  return root;
}

/** Recycle shafts beyond the view so they keep their parallax throughout the level. */
export function followGodRays(rays: Object3D, x: number, y: number): void {
  rays.position.set(x * 0.6, y - 2, 0);
  const span = rays.children.length * 6;
  for (const shaft of rays.children) {
    const offset = shaft.position.x + rays.position.x - x;
    shaft.position.x -= Math.round(offset / span) * span;
  }
}

/** Scales every shaft's opacity from its base; 0 hides the rays. */
export function setGodRayStrength(rays: Object3D, k: number): void {
  rays.visible = k > 0.01;
  rays.traverse((o) => {
    if (o instanceof Mesh && o.material instanceof MeshBasicMaterial) {
      const base = o.material.userData.baseOpacity;
      if (typeof base === 'number') o.material.opacity = base * k;
    }
  });
}
