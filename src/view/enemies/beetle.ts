import {
  CatmullRomCurve3,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import type { Beetle } from '../../sim/enemies/beetle';
import { Rng } from '../../sim/rng';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { ease, setFlash } from './common';
import { latheX, paint, sculpt, sstep, taperTube, ToonEye } from './toon';

/** The body pivot's height when standing (feet at y=0). */
const STAND = 0.175;
/** Hip height in the body pivot's space. */
const HIP_Y = -0.02;
const SIDES = [-1, 1] as const;
/** Hip x positions, front to rear. */
const HIP_X = [0.13, -0.03, -0.18] as const;
/** Each eye's look in its own rest frame: near eye (+Z) and far eye. */
const LOOK_NEAR = new Vector3(0.3, -0.05, 1);
const LOOK_FAR = new Vector3(0.65, -0.05, 1);

const CHESTNUT = new Color('#9a4a22');
const MAHOGANY = new Color('#5c2311');
const DEEP = new Color('#2c0f08');
const HOOD = new Color('#2e120a');
/** The horn's tip: worn pale, like old bone, so the armored front reads at a glance. */
const IVORY = new Color('#e6cf9f');
const BUMP = new Color('#b4693a');
const HEAD = new Color('#4a2211');
const MUZZLE = new Color('#7a4320');
const BELLY = new Color('#a3703f');
const BELLY_DARK = new Color('#6e4120');

/** Parts the view animates. */
interface BeetleRig {
  root: Group;
  /** Tilts for the rear-up and flips for the on-its-back state. */
  pivot: Group;
  head: Group;
  legs: Group[];
  antennae: Group[];
  mandibles: Mesh[];
  eyes: ToonEye[];
  materials: MeshPhysicalMaterial[];
  /** The big shapes worth an outline. */
  outlined: Mesh[];
}

const rigs = new WeakMap<Object3D, BeetleRig>();

function shade(base: string, rng: Rng, amount: number): Color {
  const c = new Color(base);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(
    hsl.h + rng.range(-amount, amount) * 0.1,
    hsl.s,
    hsl.l * (1 + rng.range(-amount, amount)),
  );
}

/** A per-instance multiplier for vertex-painted materials: warmer or cooler, lighter or darker. */
function tint(rng: Rng, amount: number): Color {
  const warm = rng.range(-1, 1) * amount;
  const l = 1 + rng.range(-amount, amount * 0.6);
  return new Color(l * (1 + 0.12 * warm), l, l * (1 - 0.18 * warm));
}

/**
 * A tube through `points` (a rounded Catmull-Rom path) whose radius passes through `radii`, one
 * per point, so joints land on the bends: legs with knees, antennae with elbows.
 */
function jointed(
  points: Vector3[],
  radii: number[],
  { tubular = 32, radial = 8 }: { tubular?: number; radial?: number } = {},
): BufferGeometry {
  const curve = new CatmullRomCurve3(points, false, 'centripetal');
  const div = 200;
  const lengths = curve.getLengths(div);
  const total = lengths[div] ?? 1;
  const knots = points.map((_, k) => {
    const i = Math.round((k / (points.length - 1)) * div);
    return (lengths[i] ?? 0) / total;
  });
  const radius = (u: number): number => {
    for (let k = 1; k < knots.length; k++) {
      const a = knots[k - 1] ?? 0;
      const b = knots[k] ?? 1;
      if (u <= b || k === knots.length - 1) {
        const ra = radii[k - 1] ?? 0;
        const rb = radii[k] ?? 0;
        return ra + (rb - ra) * sstep(a, b, u);
      }
    }
    return 0;
  };
  return taperTube(curve, radius, { tubular, radial });
}

/** Pushes `p` (on a unit sphere) toward a superellipsoid: fuller, boxier volumes. */
function fuller(p: Vector3, n: number): void {
  const m = (Math.abs(p.x) ** n + Math.abs(p.y) ** n + Math.abs(p.z) ** n) ** (1 / n);
  if (m > 0) p.multiplyScalar(1 / m);
}

/* ------------------------------------------------------------------------------------------ */
/* Shared geometry: built once, painted in neutral tones, tinted per instance by material.     */
/* ------------------------------------------------------------------------------------------ */

interface BeetleGeometry {
  elytra: BufferGeometry;
  hood: BufferGeometry;
  horn: BufferGeometry;
  head: BufferGeometry;
  belly: BufferGeometry;
  /** By side (index 0 = far, -Z; 1 = near, +Z), then front to rear. */
  legs: BufferGeometry[][];
  mandibles: BufferGeometry[];
  antennae: BufferGeometry[];
}

let shared: BeetleGeometry | null = null;

/** The wing covers: a full dome, split by a sunken seam, grooved, with a flared dark rim. */
function elytraGeometry(): BufferGeometry {
  const L = 0.255;
  const H = 0.3;
  const W = 0.25;
  const g = sculpt(
    1,
    (p) => {
      fuller(p, 2.35);
      const up = p.y;
      const front = p.x;
      p.x *= L * (front > 0 ? 0.96 : 1);
      p.y *= up > 0 ? H : 0.06;
      p.z *= W;
      // Sides fall nearly straight, then tuck under: a chunky barrel.
      p.z *= 1 + 0.06 * sstep(0.7, 0.1, Math.abs(up));
      // The lower rim flares out a touch.
      const rim = Math.exp(-(((up + 0.05) / 0.13) ** 2));
      p.z *= 1 + 0.05 * rim;
      p.x *= 1 + 0.03 * rim;
      // The seam: a sunken line down the middle with a low ridge either side.
      const z = Math.abs(p.z);
      const top = sstep(0.05, 0.4, up);
      p.y -= top * (0.011 * Math.exp(-((z / 0.012) ** 2)));
      p.y += top * 0.004 * Math.exp(-(((z - 0.028) / 0.014) ** 2));
      // Shallow grooves running nose to tail.
      const a = Math.atan2(z, Math.max(0.001, p.y + 0.02));
      for (const ga of [0.42, 0.78, 1.12]) {
        const d = Math.exp(-(((a - ga) / 0.045) ** 2)) * sstep(0.95, 0.6, Math.abs(front));
        p.y -= d * 0.004 * Math.cos(a);
        p.z -= d * 0.004 * Math.sin(a) * Math.sign(p.z);
      }
    },
    { w: 120, h: 80 },
  );
  return paint(g, (p, c) => {
    const t = (p.y + 0.02) / H;
    const z = Math.abs(p.z);
    // Chestnut crown, deep mahogany flanks and tail, near-black rim.
    c.copy(MAHOGANY).lerp(CHESTNUT, sstep(0.35, 0.95, t) * sstep(-0.27, -0.05, p.x));
    c.lerp(DEEP, sstep(0.22, 0.02, t) * 0.85);
    c.lerp(DEEP, sstep(-0.16, -0.26, p.x) * 0.45);
    // The underside, seen only when it lies on its back: dark, so it never glares.
    c.lerp(DEEP, sstep(-0.012, -0.03, p.y));
    // The seam and grooves, painted darker than they dent.
    c.lerp(DEEP, Math.exp(-((z / 0.009) ** 2)) * sstep(0.1, 0.4, t) * 0.9);
    const a = Math.atan2(z, Math.max(0.001, p.y + 0.02));
    for (const ga of [0.42, 0.78, 1.12]) {
      const d = Math.exp(-(((a - ga) / 0.035) ** 2)) * sstep(0.24, 0.16, Math.abs(p.x));
      c.lerp(DEEP, d * 0.35);
    }
  });
}

/**
 * The pronotum: a broad armored hood over the head. Its front leans out into a visor with a
 * rolled, studded brow: the blocking face of the shell.
 */
function hoodGeometry(): BufferGeometry {
  const studs = [-0.5, -0.25, 0, 0.25, 0.5].map((z) => new Vector3(0.95, 0.3, z).normalize());
  const studAt = (u: Vector3): number => {
    let b = 0;
    for (const k of studs) b = Math.max(b, Math.exp(-u.distanceToSquared(k) / 0.006));
    return b;
  };
  const u = new Vector3();
  const g = sculpt(
    1,
    (p) => {
      u.copy(p);
      fuller(p, 2.4);
      const up = u.y;
      const front = u.x;
      p.multiplyScalar(1 + 0.05 * studAt(u));
      p.x *= 0.19;
      p.y *= up > 0 ? 0.165 : 0.08;
      p.z *= 0.25;
      // The visor: the upper front leans forward to overhang the face.
      p.x += 0.05 * sstep(-0.2, 0.4, up) * sstep(-0.1, 0.7, front);
      // A rolled brow lip along the front edge.
      p.x += 0.02 * Math.exp(-(((up - 0.12) / 0.16) ** 2)) * sstep(0.2, 0.8, front);
      p.y += 0.012 * Math.exp(-(((up - 0.12) / 0.16) ** 2)) * sstep(0.3, 0.9, front);
      // The hood flares wider at the shoulders where it meets the wing covers.
      p.z *= 1 + 0.05 * sstep(0.2, -0.8, front);
    },
    { w: 96, h: 64 },
  );
  return paint(g, (p, c) => {
    c.copy(HOOD).lerp(CHESTNUT, sstep(0.04, 0.16, p.y) * sstep(-0.1, 0.1, p.x) * 0.25);
    c.lerp(DEEP, sstep(0.02, -0.07, p.y) * 0.85);
    c.lerp(DEEP, sstep(-0.08, -0.18, p.x) * 0.5);
    // The brow catches light: a paler rim along the visor's leading edge.
    c.lerp(BUMP, sstep(0.17, 0.23, p.x) * sstep(-0.02, 0.05, p.y) * 0.7);
  });
}

function hornGeometry(): BufferGeometry {
  const g = jointed(
    [
      new Vector3(-0.06, -0.06, 0),
      new Vector3(0.0, 0.0, 0),
      new Vector3(0.06, 0.035, 0),
      new Vector3(0.12, 0.085, 0),
      new Vector3(0.143, 0.125, 0),
      new Vector3(0.145, 0.138, 0),
    ],
    [0.062, 0.052, 0.039, 0.027, 0.017, 0.0],
    { tubular: 28, radial: 16 },
  );
  return paint(g, (p, c) => {
    c.copy(HOOD)
      .lerp(MAHOGANY, sstep(-0.02, 0.05, p.x))
      .lerp(IVORY, sstep(0.05, 0.13, p.x) * 0.9);
  });
}

/** A jowly bulldog head with a broad muzzle; it sits under the hood. */
function headGeometry(): BufferGeometry {
  const g = sculpt(
    1,
    (p) => {
      const low = sstep(0.1, -0.7, p.y);
      p.x *= 0.12;
      p.y *= 0.11;
      p.z *= 0.125 * (1 + 0.22 * low);
      // Muzzle juts forward and down under the eyes.
      p.x += 0.035 * low * sstep(-0.2, 0.8, p.x / 0.12);
    },
    { w: 48, h: 32 },
  );
  return paint(g, (p, c) => {
    c.copy(HEAD).lerp(MUZZLE, sstep(0.0, 0.12, p.x) * sstep(0.02, -0.06, p.y) * 0.8);
  });
}

/** The underside: a lighter, segmented belly. */
function bellyGeometry(): BufferGeometry {
  const g = latheX(
    [
      [-0.4, 0],
      [-0.37, 0.09],
      [-0.27, 0.15],
      [-0.1, 0.175],
      [0.08, 0.15],
      [0.2, 0.09],
      [0.27, 0],
    ],
    { samples: 80, radial: 40 },
  );
  g.scale(1, 0.6, 1.45);
  return paint(g, (p, c) => {
    c.copy(BELLY).lerp(BELLY_DARK, sstep(-0.02, 0.06, p.y) * 0.6);
    // Sternite seams across the abdomen, and a darker thorax plate up front.
    let seam = 0;
    for (const sx of [-0.31, -0.23, -0.15, -0.07, 0.01]) {
      seam = Math.max(seam, Math.exp(-(((p.x - sx) / 0.009) ** 2)));
    }
    c.lerp(BELLY_DARK, seam * 0.8 * sstep(0.03, -0.03, p.y));
    c.lerp(BELLY_DARK, sstep(0.04, 0.09, p.x) * 0.7);
  });
}

/** A jointed leg, hip at the origin: coxa, a thick femur up to the knee, tibia down, hooked foot. */
function legGeometry(side: -1 | 1, i: number): BufferGeometry {
  const fwd = [1, 0.1, -1][i] ?? 0;
  const lean = fwd * 0.085;
  // Down from the hip to the ground.
  const drop = STAND + HIP_Y;
  return jointed(
    [
      new Vector3(0, 0, 0),
      new Vector3(lean * 0.3, -0.03, side * 0.06),
      new Vector3(lean * 0.8, -0.01, side * 0.16),
      new Vector3(lean * 1.2 + 0.02 * fwd, 0.025, side * 0.245),
      new Vector3(lean * 1.45 + 0.01 * fwd, -0.035, side * 0.285),
      new Vector3(lean * 1.6, -drop + 0.03, side * 0.3),
      new Vector3(lean * 1.65 + 0.012 * fwd, -drop + 0.012, side * 0.306),
      new Vector3(lean * 1.65 + 0.035 * fwd + 0.01, -drop + 0.008, side * 0.322),
      new Vector3(lean * 1.65 + 0.055 * fwd + 0.018, -drop + 0.02, side * 0.332),
    ],
    [0.034, 0.042, 0.036, 0.024, 0.022, 0.017, 0.014, 0.011, 0.0],
    { tubular: 36, radial: 8 },
  );
}

function mandibleGeometry(side: -1 | 1): BufferGeometry {
  return jointed(
    [
      new Vector3(0, 0, 0),
      new Vector3(0.045, -0.008, side * 0.02),
      new Vector3(0.082, 0.0, side * 0.004),
      new Vector3(0.096, 0.008, -side * 0.024),
    ],
    [0.026, 0.021, 0.013, 0.0],
    { tubular: 16, radial: 8 },
  );
}

/** Elbowed antenna: a long scape forward and down, then a stalk curling up to a fat club. */
function antennaGeometry(side: -1 | 1): BufferGeometry {
  return jointed(
    [
      new Vector3(0, 0, 0),
      new Vector3(0.045, -0.025, side * 0.04),
      new Vector3(0.09, -0.04, side * 0.06),
      new Vector3(0.12, -0.025, side * 0.072),
      new Vector3(0.137, 0.0, side * 0.078),
      new Vector3(0.148, 0.02, side * 0.08),
      new Vector3(0.157, 0.042, side * 0.081),
      new Vector3(0.159, 0.05, side * 0.081),
    ],
    [0.012, 0.009, 0.008, 0.007, 0.018, 0.025, 0.016, 0.0],
    { tubular: 32, radial: 8 },
  );
}

function geometry(): BeetleGeometry {
  if (shared) return shared;
  shared = {
    elytra: elytraGeometry(),
    hood: hoodGeometry(),
    horn: hornGeometry(),
    head: headGeometry(),
    belly: bellyGeometry(),
    legs: SIDES.map((s) => HIP_X.map((_, i) => legGeometry(s, i))),
    mandibles: SIDES.map((s) => mandibleGeometry(s)),
    antennae: SIDES.map((s) => antennaGeometry(s)),
  };
  return shared;
}

/**
 * A chunky, grumpy bark beetle facing +X with its feet at y=0: domed, grooved wing covers with
 * a green-bronze sheen, a heavy studded hood and stubby horn up front (the shell that blocks
 * hits), a jowly head with big scowling eyes tucked under the brow, pincers, clubbed antennae, a
 * pale segmented belly and six jointed legs.
 */
export function makeBeetleMesh(rng: Rng): Object3D {
  const geo = geometry();
  const root = new Group();
  root.name = 'beetle';
  const pivot = new Group();
  pivot.position.y = STAND;
  root.add(pivot);

  const shellTint = tint(rng, 0.14);
  const shell = new MeshPhysicalMaterial({
    vertexColors: true,
    color: shellTint,
    roughness: 0.42,
    specularIntensity: 0.6,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
    iridescence: rng.range(0.6, 0.9),
    iridescenceIOR: 1.5,
    iridescenceThicknessMinimum: 100,
    iridescenceThicknessMaximum: 380,
    // A green-bronze glint at grazing angles, the oil-slick sheen of a beetle's back.
    sheen: 0.55,
    sheenRoughness: 0.4,
    sheenColor: new Color('#7f9f3e'),
  });
  const hoodMat = new MeshPhysicalMaterial({
    vertexColors: true,
    color: shellTint,
    roughness: 0.46,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
    iridescence: 0.5,
    iridescenceIOR: 1.5,
    iridescenceThicknessMinimum: 100,
    iridescenceThicknessMaximum: 380,
    sheen: 0.4,
    sheenRoughness: 0.35,
    sheenColor: new Color('#7f9f3e'),
  });
  const headMat = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.48,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
  });
  const belly = new MeshPhysicalMaterial({
    vertexColors: true,
    color: tint(rng, 0.1),
    roughness: 0.62,
    sheen: 0.5,
    sheenRoughness: 0.5,
    sheenColor: new Color('#ffcf94'),
  });
  const limb = new MeshPhysicalMaterial({
    color: shade('#2e150b', rng, 0.12),
    roughness: 0.45,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
  });
  const lid = new MeshPhysicalMaterial({
    color: shade('#5e2913', rng, 0.08),
    roughness: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
  });

  const elytra = new Mesh(geo.elytra, shell);
  elytra.position.set(-0.17, -0.04, 0);
  const hood = new Mesh(geo.hood, hoodMat);
  hood.position.set(0.11, 0.12, 0);
  // The horn: no oil-slick sheen, so its pale tip stays pale.
  const hornMat = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.4,
  });
  const horn = new Mesh(geo.horn, hornMat);
  horn.position.set(0.27, 0.23, 0);
  const underside = new Mesh(geo.belly, belly);
  underside.position.set(0, -0.025, 0);

  // Head: hinged at the neck so it can nod; the face looks out from under the brow.
  const head = new Group();
  head.position.set(0.27, 0.0, 0);
  // A touch oversized, for a readable face at play distance.
  head.scale.setScalar(1.1);
  const skull = new Mesh(geo.head, headMat);
  skull.position.set(0.08, 0.03, 0);
  const eyes = SIDES.map((side) => {
    const eye = new ToonEye({
      radius: 0.07,
      iris: '#d9a21e',
      irisSize: 0.6,
      pupil: 0.36,
      look: side === 1 ? LOOK_NEAR : LOOK_FAR,
      lid,
      lower: true,
    });
    eye.root.position.set(0.15, 0.08, side * 0.076);
    return eye;
  });
  const mandibles = SIDES.map((side, i) => {
    const m = new Mesh(geo.mandibles[i], limb);
    m.position.set(0.19, -0.04, side * 0.05);
    return m;
  });
  const antennae = SIDES.map((side, i) => {
    const a = new Group();
    a.position.set(0.11, -0.04, side * 0.1);
    a.add(new Mesh(geo.antennae[i], limb));
    return a;
  });
  head.add(skull, ...eyes.map((e) => e.root), ...mandibles, ...antennae);

  // Six legs on hip pivots under the wing covers; the walk cycle swings and lifts them.
  const legs: Group[] = [];
  SIDES.forEach((side, si) => {
    HIP_X.forEach((lx, i) => {
      const hip = new Group();
      hip.position.set(lx, HIP_Y, side * 0.08);
      hip.add(new Mesh(geo.legs[si]?.[i], limb));
      legs.push(hip);
    });
  });

  pivot.add(underside, elytra, hood, horn, head, ...legs);
  root.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });
  rigs.set(root, {
    root,
    pivot,
    head,
    legs,
    antennae,
    mandibles,
    eyes,
    materials: [shell, hoodMat, hornMat, headMat, belly, limb, lid],
    outlined: [elytra, hood, horn, skull, underside],
  });
  return root;
}

const tmpQ = new Quaternion();
const tmpQ2 = new Quaternion();
const tmpM = new Matrix4();
const tmpV = new Vector3();
const tmpF = new Vector3();
const tmpY = new Vector3();
const tmpZ = new Vector3();
const UP = new Vector3(0, 1, 0);
const Y_AXIS = new Vector3(0, 1, 0);

/** The rotation taking +X to `look` while keeping +Y as close to world up as it can. */
function aimFrame(look: Vector3, out: Quaternion): Quaternion {
  tmpF.copy(look).normalize();
  tmpZ.crossVectors(tmpF, UP).normalize();
  tmpY.crossVectors(tmpZ, tmpF);
  tmpM.makeBasis(tmpF, tmpY, tmpZ);
  return out.setFromRotationMatrix(tmpM);
}

/** Drives one beetle mesh from its sim state. */
export class BeetleView {
  readonly root: Object3D;
  private readonly rig: BeetleRig;
  private readonly restFrames: Quaternion[];
  private walk = 0;
  private time = 0;
  private flashFrames = 0;
  private tilt = 0;
  private roll = 0;
  private yaw = 0;
  private koScale = 1;
  private lift = 0;

  constructor(seed: number, outlines = true) {
    this.root = makeBeetleMesh(new Rng(seed));
    const rig = rigs.get(this.root);
    if (!rig) throw new Error('beetle rig missing');
    this.rig = rig;
    this.restFrames = SIDES.map((s) =>
      aimFrame(s === 1 ? LOOK_NEAR : LOOK_FAR, new Quaternion()).invert(),
    );
    // Each instance starts its blink and idle cycles at its own moment.
    this.time = (seed % 997) * 0.37;
    stylizeTree(this.root, { rimStrength: 0.25, rimColor: new Color('#ffd9a8') });
    if (outlines) {
      for (const m of rig.outlined) addOutline(m, 0.01);
      for (const e of rig.eyes) addOutline(e.ball, 0.006);
    }
  }

  /** White for three rendered frames. */
  flash(): void {
    this.flashFrames = 3;
  }

  update(b: Beetle, x: number, y: number, dt: number): void {
    this.time += dt;
    const r = this.rig;
    const t = this.time;
    this.root.position.set(x, y, 0);
    const targetYaw = b.facing === 1 ? 0 : Math.PI;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 14);
    this.root.rotation.y = this.yaw;

    const speed = Math.abs(b.body.vx);
    this.walk += dt * (4 + speed * 9);
    const flipped = b.state === 'flipped';
    const rearing = b.state === 'rear';
    const charging = b.state === 'charge';
    const recovering = b.state === 'recover';
    const dazed = b.stunned > 0 || b.confused > 0;
    const tiltTarget = rearing
      ? 0.48 + Math.sin(t * 30) * 0.03
      : charging
        ? -0.12
        : flipped
          ? -0.2
          : 0;
    this.tilt = ease(this.tilt, tiltTarget, 10, dt);
    // On its back it rocks on the dome, legs flailing.
    const rock = flipped ? Math.sin(t * 6.5) * 0.12 : 0;
    // Past a half turn, tipped so the belly and flailing legs face the camera.
    this.roll = ease(this.roll, flipped ? Math.PI + 0.3 * b.facing : 0, 12, dt);
    this.lift = ease(this.lift, flipped ? 0.22 : rearing ? 0.12 : 0, 12, dt);
    const stepping = speed > 0.1 && !flipped;
    const bob = stepping ? Math.abs(Math.sin(this.walk)) * 0.012 : Math.sin(t * 2.2) * 0.004;
    r.pivot.rotation.z = this.tilt;
    r.pivot.rotation.x = this.roll + rock + (stepping ? Math.sin(this.walk) * 0.03 : 0);
    r.pivot.position.y = STAND + this.lift + bob;

    // Tripod gait: front and rear legs of one side step with the middle leg of the other.
    r.legs.forEach((leg, i) => {
      const side = i < 3 ? -1 : 1;
      const k = i % 3;
      const phase = this.walk + (k === 1 ? Math.PI : 0) + (side === 1 ? Math.PI : 0);
      if (flipped) {
        leg.rotation.y = side * Math.sin(t * 17 + i * 1.7) * 0.45;
        leg.rotation.x = -side * (0.25 + Math.sin(t * 13 + i * 2.3) * 0.3);
        leg.rotation.z = 0;
        return;
      }
      const amp = stepping ? 0.42 : rearing ? 0.1 : 0.04;
      // Rearing: the front pair paws the air like a bull about to charge.
      const paw = rearing && k === 0 ? 0.35 + Math.sin(t * 14 + side) * 0.3 : 0;
      leg.rotation.y = side * Math.sin(phase) * amp;
      leg.rotation.x = -side * (Math.max(0, Math.cos(phase)) * amp * 0.6 + paw);
      // Planted legs stay upright as the body tilts, so the feet keep to the ground.
      leg.rotation.z = rearing && k === 0 ? 0 : -this.tilt;
    });

    // Head: a gruff idle nod, tucked down to charge, a low huff while recovering.
    const nod = charging
      ? -0.12
      : rearing
        ? -0.06
        : recovering
          ? -0.08 + Math.sin(t * 5) * 0.05
          : Math.sin(t * 1.6) * 0.035;
    r.head.rotation.z = ease(r.head.rotation.z, nod, 8, dt);
    r.head.rotation.x = dazed ? Math.sin(t * 6) * 0.15 : 0;
    // Pincers: idle chewing, snapping fast as it charges or flails.
    const snap = charging || flipped ? Math.sin(t * 22) : Math.sin(t * 3) * 0.4;
    r.mandibles.forEach((m, i) => {
      const side = i === 0 ? -1 : 1;
      m.rotation.y = side * (0.12 + snap * 0.18);
    });
    r.antennae.forEach((a, i) => {
      const side = i === 0 ? -1 : 1;
      // Charging, they lift and fold back along the jowls; flipped, they wave in a panic.
      const lift = charging ? 0.3 : rearing ? 0.25 : flipped ? Math.sin(t * 15 + i) * 0.35 : 0;
      a.rotation.z = Math.sin(t * 4 + i * 1.3) * 0.1 + lift;
      a.rotation.y = charging ? -side * 0.5 : 0;
      a.rotation.x = side * (Math.sin(t * 2.7 + i) * 0.08 - (dazed ? 0.3 : 0));
    });

    this.updateEyes(b, flipped, rearing, charging, recovering, dazed);

    if (b.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of r.materials) setFlash(m, flashing);
  }

  /**
   * Eyes are aimed in world space, not with the body: whichever eye is nearer the camera looks
   * at it, a little ahead in the facing direction, lids level with the world. So the irises stay
   * readable when the beetle turns round or lies on its back.
   */
  private updateEyes(
    b: Beetle,
    flipped: boolean,
    rearing: boolean,
    charging: boolean,
    recovering: boolean,
    dazed: boolean,
  ): void {
    const r = this.rig;
    const ahead = Math.cos(this.yaw);
    // The head's world rotation, which the eye roots sit in.
    const parent = tmpQ
      .setFromAxisAngle(Y_AXIS, this.yaw)
      .multiply(r.pivot.quaternion)
      .multiply(r.head.quaternion);
    const inverse = tmpQ2.copy(parent).invert();
    const gazeY = charging ? -0.15 : flipped ? 0.1 : -0.05;

    const blink = this.time % 4.1 < 0.12;
    let open = 0.8;
    let slant = 0.38;
    let lower = 0.86;
    if (flipped) [open, slant, lower] = [1.05, -0.3, 1];
    else if (dazed) [open, slant, lower] = [0.58, -0.2, 0.86];
    else if (rearing) [open, slant, lower] = [0.77, 0.5, 0.76];
    else if (charging) [open, slant, lower] = [0.76, 0.48, 0.78];
    else if (recovering) [open, slant, lower] = [0.66, 0.12, 0.82];
    if (b.state === 'ko') [open, slant, lower] = [0.3, 0, 0.7];
    if (blink && !flipped) open = 0.04;

    r.eyes.forEach((eye, i) => {
      // Which side of the head this eye is on right now, from the camera's point of view.
      tmpV.copy(eye.root.position).applyQuaternion(parent);
      const near = tmpV.z >= 0;
      const look = tmpF.set(ahead * (near ? 0.3 : 0.65), gazeY, 1);
      const rest = this.restFrames[i];
      if (!rest) return;
      aimFrame(look, eye.root.quaternion).multiply(rest).premultiply(inverse);
      // Lid slant is a roll about the look axis: mirror it when facing -X so the scowl holds.
      eye.setLids(open, slant * Math.sign(ahead || 1), lower);
    });
  }
}
