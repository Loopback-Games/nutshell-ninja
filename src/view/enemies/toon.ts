import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LatheGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  RGBAFormat,
  SphereGeometry,
  SplineCurve,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Curve,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Building blocks for the film-style critters: smooth lathed and sculpted bodies, tapered limbs,
 * painted vertex color, and expressive eyes with irises and lids. Pure geometry and DataTextures,
 * so they build without a DOM.
 */

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/**
 * A smooth body of revolution along +X: `profile` is [x, radius] pairs from tail to nose, run
 * through a spline, so a few points give a soft organic silhouette. Ends close to a point.
 */
export function latheX(
  profile: ReadonlyArray<readonly [number, number]>,
  { samples = 40, radial = 32 }: { samples?: number; radial?: number } = {},
): BufferGeometry {
  const curve = new SplineCurve(profile.map(([x, r]) => new Vector2(r, x)));
  const pts = curve.getPoints(samples).map((p) => new Vector2(Math.max(0, p.x), p.y));
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first) first.x = 0;
  if (last) last.x = 0;
  const g = new LatheGeometry(pts, radial);
  // Lathe runs along +Y: turn it to run along +X (nose forward).
  g.rotateZ(-Math.PI / 2);
  return smooth(g);
}

const sharedGeometry = new Map<string, BufferGeometry>();

/**
 * Builds a geometry once per `key` and hands every later caller the same one. Sculpting and
 * painting cost tens of milliseconds per critter, and enemies are made on demand (spawns,
 * section resets), so per-instance building would hitch the frame.
 */
export function shared(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = sharedGeometry.get(key);
  if (!g) {
    g = make();
    sharedGeometry.set(key, g);
  }
  return g;
}

/** Welds seams (dropping UVs) and recomputes normals, so sculpted shapes shade without a crease. */
export function smooth(g: BufferGeometry): BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const merged = mergeVertices(g, 1e-5);
  merged.computeVertexNormals();
  return merged;
}

/** A high-resolution sphere pushed around by `fn` (which edits the point in place), welded. */
export function sculpt(
  radius: number,
  fn: (p: Vector3) => void,
  { w = 40, h = 28 }: { w?: number; h?: number } = {},
): BufferGeometry {
  const g = new SphereGeometry(radius, w, h);
  const pos = g.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    fn(p);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return smooth(g);
}

/** Bakes a per-vertex color from object-space position (use with `vertexColors: true`). */
export function paint(g: BufferGeometry, fn: (p: Vector3, out: Color) => void): BufferGeometry {
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const p = new Vector3();
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    c.setRGB(1, 1, 1);
    fn(p, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

/** Smoothstep from a to b. */
export function sstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A tube along `curve` whose radius follows `radius(t)` (t 0..1), closed at both ends: legs,
 * antennae, horns, feathers' quills. Taper `radius` to 0 at an end for a rounded tip.
 */
export function taperTube(
  curve: Curve<Vector3>,
  radius: (t: number) => number,
  { tubular = 24, radial = 10 }: { tubular?: number; radial?: number } = {},
): BufferGeometry {
  const frames = curve.computeFrenetFrames(tubular, false);
  const verts: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  const n = new Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, p);
    const N = frames.normals[i] ?? Y;
    const B = frames.binormals[i] ?? X;
    const r = Math.max(0, radius(t));
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      n.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      verts.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  // End caps: fans to the center points.
  for (const [ring, flip] of [
    [0, true],
    [tubular, false],
  ] as const) {
    curve.getPointAt(ring / tubular, p);
    const c = verts.length / 3;
    verts.push(p.x, p.y, p.z);
    for (let j = 0; j < radial; j++) {
      const a = ring * (radial + 1) + j;
      if (flip) index.push(c, a + 1, a);
      else index.push(c, a, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
  g.setIndex(index);
  return smooth(g);
}

/* ------------------------------------------------------------------------------------------ */
/* Eyes                                                                                        */
/* ------------------------------------------------------------------------------------------ */

const irisCache = new Map<string, DataTexture>();

/**
 * The iris and pupil, painted on a spherical cap whose v runs from the cap's rim (0) to its
 * center (1): limbal ring, a light-to-dark iris with fine striations, a soft pupil.
 */
function irisTexture(color: string, pupil: number): DataTexture {
  const key = `${color}:${pupil}`;
  const hit = irisCache.get(key);
  if (hit) return hit;
  const W = 64;
  const H = 64;
  const data = new Uint8Array(W * H * 4);
  const base = new Color(color);
  const light = base.clone().lerp(new Color('#fff6d8'), 0.45);
  const dark = base.clone().multiplyScalar(0.45);
  const ring = base.clone().multiplyScalar(0.18);
  const c = new Color();
  for (let y = 0; y < H; y++) {
    const r = 1 - y / (H - 1); // 0 at center, 1 at rim
    for (let x = 0; x < W; x++) {
      const a = (x / W) * Math.PI * 2;
      const stria = 0.5 + 0.5 * Math.sin(a * 23 + Math.sin(a * 7) * 2);
      // Light near the pupil, darker outward, then the dark limbal ring.
      c.copy(light).lerp(dark, sstep(pupil, 0.95, r) * 0.9);
      c.multiplyScalar(0.85 + 0.25 * stria * sstep(pupil, pupil + 0.15, r));
      c.lerp(ring, sstep(0.78, 0.97, r));
      c.lerp(new Color('#050405'), 1 - sstep(pupil - 0.04, pupil + 0.03, r));
      const i = (y * W + x) * 4;
      data[i] = Math.round(c.r * 255);
      data[i + 1] = Math.round(c.g * 255);
      data[i + 2] = Math.round(c.b * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new DataTexture(data, W, H, RGBAFormat);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  irisCache.set(key, tex);
  return tex;
}

/** Shared eye materials: a wet, faintly warm sclera and a bright catchlight. */
const SCLERA = new MeshPhysicalMaterial({
  color: '#f7f2e8',
  // A little self-light keeps the whites white in shadow, as film eyes are lit.
  emissive: '#f7f2e8',
  emissiveIntensity: 0.18,
  roughness: 0.3,
  clearcoat: 1,
  clearcoatRoughness: 0.05,
});
const CATCHLIGHT = new MeshStandardMaterial({
  color: '#ffffff',
  emissive: '#ffffff',
  emissiveIntensity: 1.4,
});
const irisMats = new Map<string, MeshPhysicalMaterial>();

export interface ToonEyeOptions {
  radius: number;
  /** Iris hue. */
  iris: string;
  /** Iris cap's angular size (radians from its center to its rim). */
  irisSize?: number;
  /** Pupil radius as a share of the iris. */
  pupil?: number;
  /**
   * Where the eye looks, in the eye's parent space. Default: mostly toward the camera (+Z) and
   * a little ahead, the side-scroller cheat that keeps the iris readable in profile.
   */
  look?: Vector3;
  /** The lids' material: skin, fur, chitin. Omit for lidless eyes. */
  lid?: MeshStandardMaterial | MeshPhysicalMaterial;
  /** Adds a lower lid too. */
  lower?: boolean;
}

/**
 * A film-style cartoon eye: wet sclera, a painted iris cap aimed along `look`, two catchlights,
 * and lids that close (`open`) and slant (`slant`) for expression. Built eyeball-forward (+X).
 */
export class ToonEye {
  readonly root = new Group();
  readonly ball: Mesh;
  private readonly aim = new Group();
  /** -1 while tracking from a character turned to face -X: mirrors the lid slant. */
  private mirror = 1;
  private readonly upperPivot = new Group();
  private readonly upper = new Group();
  private readonly lowerPivot = new Group();
  private readonly lowerLid = new Group();

  constructor(o: ToonEyeOptions) {
    const r = o.radius;
    this.ball = new Mesh(new SphereGeometry(r, 28, 20), SCLERA);
    const aim = this.aim;
    aimFrame(o.look ?? new Vector3(0.3, 0, 1), Y, aim.quaternion);

    const size = o.irisSize ?? 0.62;
    const key = `${o.iris}:${o.pupil ?? 0.42}`;
    let irisMat = irisMats.get(key);
    if (!irisMat) {
      irisMat = new MeshPhysicalMaterial({
        map: irisTexture(o.iris, o.pupil ?? 0.42),
        roughness: 0.55,
        clearcoat: 0.35,
        clearcoatRoughness: 0.1,
      });
      irisMats.set(key, irisMat);
    }
    const iris = new Mesh(
      new SphereGeometry(r * 1.004, 32, 10, 0, Math.PI * 2, 0, size),
      irisMat,
    );
    // The cap is built around +Y: point it along the eye's forward axis.
    iris.quaternion.setFromUnitVectors(Y, X);
    aim.add(iris);

    // Catchlights ride the iris, up and to one side; flat enough to stay under the lids.
    const glints = [
      { dir: new Vector3(0.95, 0.17, 0.26), s: 0.14 },
      { dir: new Vector3(0.95, -0.18, -0.22), s: 0.07 },
    ].map(({ dir, s }) => {
      const g = new Mesh(new SphereGeometry(r * s, 10, 8), CATCHLIGHT);
      g.position.copy(dir.normalize().multiplyScalar(r * 0.985));
      g.lookAt(0, 0, 0);
      g.scale.set(1, 1, 0.25);
      return g;
    });

    aim.add(...glints);
    this.root.add(this.ball, aim);
    if (o.lid) {
      // Lids: shells a touch larger than the ball, hinged on the eye's side axis.
      const shell = new SphereGeometry(r * 1.045, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const top = new Mesh(shell, o.lid);
      this.upper.add(top);
      this.upperPivot.add(this.upper);
      aim.add(this.upperPivot);
      if (o.lower) {
        const bottom = new Mesh(shell, o.lid);
        bottom.rotation.x = Math.PI;
        this.lowerLid.add(bottom);
        this.lowerPivot.add(this.lowerLid);
        aim.add(this.lowerPivot);
      }
      this.setLids(0.75, 0);
    }
  }

  /**
   * `open` 0 (shut) .. 1 (wide); `slant` tilts the lid line (radians; positive drops its front
   * edge, a scowl). `lowerOpen` likewise for the lower lid (1 = out of the way).
   */
  setLids(open: number, slant: number, lowerOpen = 1): void {
    // Upper shell covers the top hemisphere at rotation 0; rotating about Z lifts its front.
    this.upper.rotation.z = -1.45 + open * 2.2;
    this.upperPivot.rotation.x = slant * this.mirror;
    this.lowerLid.rotation.z = 1.45 - lowerOpen * 2.0;
    this.lowerPivot.rotation.x = -slant * 0.5 * this.mirror;
  }

  /**
   * Re-aims the eye in world terms, once a frame after the character's transforms are set:
   * the eye nearer the camera looks mostly at it, the far one more along `ahead` (the facing
   * sign), both lifted by `gazeY`. Keeps irises readable whichever way the character turns.
   */
  track(ahead: number, gazeY = -0.05): void {
    const parent = this.root.parent;
    if (!parent) return;
    parent.updateWorldMatrix(true, false);
    parent.getWorldQuaternion(tmpQ);
    this.root.getWorldPosition(tmpP);
    parent.getWorldPosition(tmpC);
    const near = tmpP.z >= tmpC.z;
    tmpL.set(ahead * (near ? 0.3 : 0.7), gazeY, 1);
    tmpQ.invert();
    tmpL.applyQuaternion(tmpQ);
    tmpU.copy(Y).applyQuaternion(tmpQ);
    aimFrame(tmpL, tmpU, this.aim.quaternion);
    this.mirror = ahead < 0 ? -1 : 1;
  }
}

const tmpQ = new Quaternion();
const tmpP = new Vector3();
const tmpC = new Vector3();
const tmpL = new Vector3();
const tmpU = new Vector3();
const fX = new Vector3();
const fY = new Vector3();
const fZ = new Vector3();
const fM = new Matrix4();

/** A frame whose +X runs along `look`, with +Y as close to `up` as it can be. */
function aimFrame(look: Vector3, up: Vector3, out: Quaternion): Quaternion {
  fX.copy(look).normalize();
  fZ.crossVectors(fX, up).normalize();
  fY.crossVectors(fZ, fX);
  return out.setFromRotationMatrix(fM.makeBasis(fX, fY, fZ));
}
