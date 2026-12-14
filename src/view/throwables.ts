import { persimmon } from './enemies/neighborhood';
import {
  AdditiveBlending,
  type BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sim } from '../sim/sim';
import {
  bombLaunchVelocity,
  CLOUD,
  predictArc,
  type DropKind,
  type ProjectileKind,
} from '../sim/throwables';
import { applyStylized } from './materials';
import { FX_LAYER } from './post';

const ARC_DOTS = 48;
const ARC_EVERY = 3;
const SPIN_SHURIKEN = 28;
const CLOUD_PUFFS = 14;

function toon(color: string, roughness = 0.7): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness });
  applyStylized(m, { rimStrength: 0.3 });
  return m;
}

/** A soft round puff with a slightly firmer edge, for smoke and spore clouds. */
export function puffTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const grad = g.createRadialGradient(56, 52, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.6, 'rgba(245,245,240,0.95)');
  grad.addColorStop(0.85, 'rgba(225,225,220,0.6)');
  grad.addColorStop(1, 'rgba(220,220,215,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function glowTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,230,1)');
  grad.addColorStop(0.4, 'rgba(255,200,90,0.8)');
  grad.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

/** The chestnut burr's husk radius; its spikes reach past it to about the 0.16 collision radius. */
export const BURR_CORE_RADIUS = 0.11;
const BURR_SPIKE = 0.065;
const BURR_PETALS = 4;
/** Where the husk's split opening starts, measured down from the top (radians). */
const BURR_OPEN = 1.15;
/** How far each husk quarter leans out from its base. */
const BURR_PEEL = 0.38;

/**
 * The husk of a chestnut burr: four spiny quarters of a cup, split and peeled back from the nut,
 * merged into one geometry so a burr costs one draw call however many spikes it has.
 */
function burrGeometry(): BufferGeometry {
  const R = BURR_CORE_RADIUS;
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  const n = new Vector3();
  const q = new Quaternion();
  const m = new Matrix4();
  const gap = 0.22;
  const span = (Math.PI * 2) / BURR_PETALS - gap;
  for (let p = 0; p < BURR_PETALS; p++) {
    const phi0 = (p / BURR_PETALS) * Math.PI * 2 + gap / 2;
    const petal: BufferGeometry[] = [
      new SphereGeometry(R, 10, 8, phi0, span, BURR_OPEN, Math.PI - BURR_OPEN),
    ];
    const rows = 4;
    const cols = 4;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const theta = BURR_OPEN + 0.18 + (i / (rows - 1)) * (Math.PI - BURR_OPEN - 0.5);
        const phi = phi0 + ((j + 0.5 + (i % 2) * 0.25) / cols) * span * 0.95;
        // three's sphere parameterization, so the spikes sit on the husk.
        n.set(
          -Math.cos(phi) * Math.sin(theta),
          Math.cos(theta),
          Math.sin(phi) * Math.sin(theta),
        );
        const spike = new ConeGeometry(0.012, BURR_SPIKE, 4, 1);
        q.setFromUnitVectors(up, n);
        m.compose(
          n.clone().multiplyScalar(R + BURR_SPIKE / 2 - 0.006),
          q,
          new Vector3(1, 1, 1),
        );
        spike.applyMatrix4(m);
        petal.push(spike);
      }
    }
    // A spike at the very bottom of every other quarter keeps the underside spiny.
    if (p % 2 === 0) {
      const spike = new ConeGeometry(0.012, BURR_SPIKE, 4, 1);
      spike.rotateZ(Math.PI);
      spike.translate(0, -(R + BURR_SPIKE / 2 - 0.006), 0);
      petal.push(spike);
    }
    const quarter = mergeGeometries(petal);
    for (const g of petal) g.dispose();
    if (!quarter) throw new Error('burr: quarters did not merge');
    // Lean the quarter outward about its base so the husk reads as split open.
    const mid = phi0 + span / 2;
    quarter.translate(0, R, 0);
    quarter.applyMatrix4(
      new Matrix4().makeRotationAxis(new Vector3(Math.sin(mid), 0, Math.cos(mid)), BURR_PEEL),
    );
    quarter.translate(0, -R, 0);
    parts.push(quarter);
  }
  const burr = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!burr) throw new Error('burr: husk did not merge');
  return burr;
}

/** Every throwable's geometry, built once and shared by every mesh that shows one. */
function makeShapes() {
  const pine: Vector2[] = [];
  const rows = 7;
  for (let i = 0; i <= rows * 2; i++) {
    const t = i / (rows * 2);
    const env = Math.sin(Math.PI * Math.pow(t, 0.8)) * 0.15;
    pine.push(new Vector2(i % 2 === 0 ? env * 0.75 : env, -0.2 + t * 0.4));
  }
  pine[0] = new Vector2(0, -0.2);
  pine.push(new Vector2(0, 0.2));
  return {
    shurikenDisc: new SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    shurikenTip: new ConeGeometry(0.035, 0.13, 6),
    acornBody: new SphereGeometry(0.13, 18, 14),
    acornCap: new SphereGeometry(0.145, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    acornStem: new CylinderGeometry(0.015, 0.02, 0.08, 6),
    pinecone: new LatheGeometry(pine, 10),
    puffball: new IcosahedronGeometry(0.18, 2),
    puffDot: new SphereGeometry(0.025, 6, 4),
    stinger: new ConeGeometry(0.04, 0.22, 8),
    burr: burrGeometry(),
    chestnut: new SphereGeometry(0.085, 18, 14),
    fuse: new CylinderGeometry(0.009, 0.012, 0.08, 6),
  };
}

let shapesCache: ReturnType<typeof makeShapes> | null = null;
function shapes(): ReturnType<typeof makeShapes> {
  shapesCache ??= makeShapes();
  return shapesCache;
}

/** Builds the meshes for every throwable; shared between flying objects and drops. */
export class Models {
  readonly cap = toon('#6b4426', 0.85);
  readonly nut = toon('#c98a4a', 0.45);
  readonly cone = toon('#7a4a28', 0.8);
  readonly puff = toon('#efe6cf', 0.9);
  readonly sting = toon('#f2c230', 0.4);
  readonly blade = toon('#d8c9a8', 0.35);
  readonly husk = toon('#6fa83a', 0.75);
  readonly chestnutShell = toon('#5e3216', 0.3);
  readonly twine = toon('#e3c48e', 0.8);
  readonly sparkMat: SpriteMaterial;
  private readonly geo = shapes();

  constructor() {
    this.husk.side = DoubleSide;
    this.sparkMat = new SpriteMaterial({
      map: glowTexture(),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
  }

  spark(): Sprite {
    const s = new Sprite(this.sparkMat);
    s.layers.set(FX_LAYER);
    s.scale.setScalar(0.16);
    s.name = 'spark';
    return s;
  }

  shuriken(): Object3D {
    const g = new Group();
    const disc = new Mesh(this.geo.shurikenDisc, this.cap);
    disc.scale.set(1, 0.45, 1);
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    for (let i = 0; i < 4; i++) {
      const tip = new Mesh(this.geo.shurikenTip, this.blade);
      const a = (i / 4) * Math.PI * 2;
      tip.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0);
      tip.rotation.z = a - Math.PI / 2;
      g.add(tip);
    }
    return g;
  }

  acorn(withSpark: boolean): Object3D {
    const g = new Group();
    const body = new Mesh(this.geo.acornBody, this.nut);
    body.scale.set(1, 1.2, 1);
    body.position.y = -0.03;
    const cap = new Mesh(this.geo.acornCap, this.cap);
    cap.position.y = 0.05;
    cap.scale.set(1, 0.7, 1);
    const stem = new Mesh(this.geo.acornStem, this.cap);
    stem.position.y = 0.15;
    g.add(body, cap, stem);
    if (withSpark) {
      const s = this.spark();
      s.position.y = 0.2;
      g.add(s);
    }
    return g;
  }

  /** The chestnut bomb: a glossy nut in a spiny husk split open, with a twine fuse. */
  chestnut(withSpark: boolean): Object3D {
    const g = new Group();
    const burr = new Mesh(this.geo.burr, this.husk);
    burr.name = 'burr';
    const nut = new Mesh(this.geo.chestnut, this.chestnutShell);
    nut.scale.set(1, 0.9, 1);
    nut.position.y = 0.012;
    const fuse = new Mesh(this.geo.fuse, this.twine);
    fuse.position.set(0.012, 0.115, 0);
    fuse.rotation.z = -0.3;
    g.add(burr, nut, fuse);
    if (withSpark) {
      const s = this.spark();
      s.position.set(0.026, 0.16, 0);
      g.add(s);
    }
    return g;
  }

  pinecone(withSpark: boolean, scale = 1): Object3D {
    const mesh = new Mesh(this.geo.pinecone, this.cone);
    mesh.scale.setScalar(scale);
    const g = new Group();
    g.add(mesh);
    if (withSpark) {
      const s = this.spark();
      s.position.y = 0.24 * scale;
      g.add(s);
    }
    return g;
  }

  puffball(): Object3D {
    const g = new Group();
    const ball = new Mesh(this.geo.puffball, this.puff);
    ball.scale.set(1, 0.85, 1);
    g.add(ball);
    for (let i = 0; i < 6; i++) {
      const dot = new Mesh(this.geo.puffDot, this.cap);
      const a = (i / 6) * Math.PI * 2;
      dot.position.set(Math.cos(a) * 0.15, 0.06 + (i % 2) * 0.04, Math.sin(a) * 0.15);
      g.add(dot);
    }
    return g;
  }

  stinger(): Object3D {
    const m = new Mesh(this.geo.stinger, this.sting);
    m.rotation.z = -Math.PI / 2;
    const g = new Group();
    g.add(m);
    return g;
  }

  forProjectile(kind: ProjectileKind): Object3D {
    switch (kind) {
      case 'shuriken': {
        const s = this.shuriken();
        s.scale.setScalar(1.4);
        return s;
      }
      case 'persimmon':
        return persimmon();
      case 'stinger':
        return this.stinger();
      case 'chestnut':
        return this.chestnut(true);
      case 'pinecone':
        return this.pinecone(true);
      case 'bomblet':
        return this.pinecone(true, 0.45);
      case 'puffball':
        return this.puffball();
    }
  }

  forDrop(kind: DropKind): Object3D {
    switch (kind) {
      case 'shurikens': {
        const g = new Group();
        for (let i = 0; i < 3; i++) {
          const s = this.shuriken();
          s.position.set((i - 1) * 0.08, i * 0.02, -i * 0.03);
          g.add(s);
        }
        return g;
      }
      case 'chestnut':
        return this.chestnut(false);
      case 'acorn': {
        const a = this.acorn(false);
        a.scale.setScalar(1.6);
        return a;
      }
      case 'pinecone':
        return this.pinecone(false);
      case 'puffball':
        return this.puffball();
    }
  }
}

interface Tracked {
  obj: Object3D;
  prevX: number;
  prevY: number;
  currX: number;
  currY: number;
  spin: number;
}

interface CloudView {
  group: Group;
  puffs: Sprite[];
  age: number;
}

/** Flying shurikens and bombs, the aiming arc, spore clouds and ammo drops. */
export class ThrowablesView {
  private readonly models = new Models();
  private readonly flying = new Map<number, Tracked>();
  private readonly drops = new Map<number, Object3D>();
  private readonly clouds: CloudView[] = [];
  private readonly arc: InstancedMesh;
  private readonly ring: Mesh;
  private readonly puffTex = puffTexture();
  private readonly m = new Matrix4();
  private time = 0;

  constructor(private readonly parent: Object3D) {
    const dotMat = new MeshBasicMaterial({ color: '#fff7dc', transparent: true, opacity: 0.9 });
    this.arc = new InstancedMesh(new SphereGeometry(0.045, 8, 6), dotMat, ARC_DOTS);
    this.arc.count = 0;
    this.arc.frustumCulled = false;
    this.ring = new Mesh(
      new TorusGeometry(0.3, 0.03, 6, 24),
      new MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.85 }),
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;
    this.arc.layers.set(FX_LAYER);
    this.ring.layers.set(FX_LAYER);
    parent.add(this.arc, this.ring);
  }

  /** Call after each sim step: tracks positions for interpolation, adds and retires views. */
  afterStep(sim: Sim): void {
    const alive = new Set<number>();
    for (const p of sim.projectiles) {
      alive.add(p.id);
      const cy = p.body.y + p.body.halfW;
      let t = this.flying.get(p.id);
      if (!t) {
        const obj = this.models.forProjectile(p.kind);
        obj.castShadow = true;
        this.parent.add(obj);
        t = { obj, prevX: p.body.x, prevY: cy, currX: p.body.x, currY: cy, spin: 0 };
        this.flying.set(p.id, t);
      }
      t.prevX = t.currX;
      t.prevY = t.currY;
      t.currX = p.body.x;
      t.currY = cy;
      t.spin = p.body.vx;
    }
    for (const [id, t] of this.flying) {
      if (alive.has(id)) continue;
      this.parent.remove(t.obj);
      this.flying.delete(id);
    }

    const dropsAlive = new Set<number>();
    for (const d of sim.drops) {
      dropsAlive.add(d.id);
      let obj = this.drops.get(d.id);
      if (!obj) {
        obj = this.models.forDrop(d.kind);
        this.parent.add(obj);
        this.drops.set(d.id, obj);
      }
      obj.userData.baseY = d.body.y + 0.25;
      obj.position.set(d.body.x, d.body.y + 0.25, 0);
    }
    for (const [id, obj] of this.drops) {
      if (dropsAlive.has(id)) continue;
      this.parent.remove(obj);
      this.drops.delete(id);
    }

    while (this.clouds.length < sim.clouds.length) this.clouds.push(this.makeCloud());
    while (this.clouds.length > sim.clouds.length) {
      const c = this.clouds.shift();
      if (c) this.parent.remove(c.group);
    }
    sim.clouds.forEach((c, i) => {
      const v = this.clouds[i];
      if (!v) return;
      v.group.position.set(c.x, c.y, 0);
      v.age = c.ticks;
    });
  }

  private makeCloud(): CloudView {
    const group = new Group();
    const puffs: Sprite[] = [];
    for (let i = 0; i < CLOUD_PUFFS; i++) {
      const mat = new SpriteMaterial({
        map: this.puffTex,
        color: new Color('#d9e6c4').lerp(new Color('#c7b8e0'), (i % 4) / 4),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const s = new Sprite(mat);
      s.layers.set(FX_LAYER);
      const a = (i / CLOUD_PUFFS) * Math.PI * 2;
      const r = 0.6 + ((i * 7) % 5) * 0.45;
      s.position.set(Math.cos(a) * r, Math.sin(a * 2) * 0.5 + 0.2, Math.sin(a) * 0.7 - 0.6);
      s.userData.base = s.position.clone();
      s.userData.phase = i * 1.7;
      puffs.push(s);
      group.add(s);
    }
    this.parent.add(group);
    return { group, puffs, age: 0 };
  }

  render(sim: Sim, alpha: number, dt: number): void {
    this.time += dt;
    for (const t of this.flying.values()) {
      t.obj.position.set(
        t.prevX + (t.currX - t.prevX) * alpha,
        t.prevY + (t.currY - t.prevY) * alpha,
        0,
      );
      t.obj.rotation.z -=
        Math.sign(t.spin || 1) * SPIN_SHURIKEN * dt * (Math.abs(t.spin) > 10 ? 1 : 0.35);
      const spark = t.obj.getObjectByName('spark');
      if (spark) spark.scale.setScalar(0.12 + 0.08 * Math.abs(Math.sin(this.time * 40)));
    }
    for (const obj of this.drops.values()) {
      obj.rotation.y += dt * 2;
      obj.position.y = Number(obj.userData.baseY ?? 0) + Math.sin(this.time * 3) * 0.04;
    }
    for (const c of this.clouds) {
      // Fade in over the first half second and out over the last second.
      const fade = Math.min(1, (CLOUD.ticks - c.age) / 60, c.age / 120);
      c.puffs.forEach((s) => {
        const base = s.userData.base as { x: number; y: number; z: number };
        const ph = (s.userData.phase as number) + this.time * 0.6;
        s.position.set(base.x + Math.sin(ph) * 0.2, base.y + Math.cos(ph * 0.8) * 0.15, base.z);
        const size = 1.6 + 0.4 * Math.sin(ph * 1.3);
        s.scale.set(size, size, 1);
        (s.material as Material).opacity = 0.42 * Math.max(0, fade);
      });
    }
    this.renderArc(sim);
  }

  private renderArc(sim: Sim): void {
    const p = sim.player;
    if (p.bombCharge < 0 || p.bombKind === 'puffball') {
      this.arc.count = 0;
      this.ring.visible = false;
      return;
    }
    const pts = predictArc(
      bombLaunchVelocity(p.bombCharge, p.facing),
      p.throwOrigin(),
      sim.world,
      ARC_DOTS * ARC_EVERY,
    );
    let n = 0;
    for (let i = ARC_EVERY; i < pts.length && n < ARC_DOTS; i += ARC_EVERY) {
      const q = pts[i];
      if (!q) continue;
      this.m.makeTranslation(q.x, q.y, 0);
      this.arc.setMatrixAt(n++, this.m);
    }
    this.arc.count = n;
    this.arc.instanceMatrix.needsUpdate = true;
    const end = pts[pts.length - 1];
    this.ring.visible = end !== undefined;
    if (end) this.ring.position.set(end.x, end.y - 0.12, 0);
  }
}
