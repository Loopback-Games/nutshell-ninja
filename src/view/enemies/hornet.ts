import {
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RGBAFormat,
  ShapeGeometry,
  Shape,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { Hornet } from '../../sim/enemies/hornet';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { FX_LAYER } from '../post';
import { ease, setFlash } from './common';
import { latheX, paint, sculpt, shared, sstep, taperTube, ToonEye } from './toon';

/** Drawn a bit larger than its hitbox so it reads at gameplay distance. */
const DRAW_SCALE = 1.3;
const RUST = new Color('#8a3a17');
const RUST_DARK = new Color('#4a1d0e');
const YELLOW = new Color('#f5bf1f');
const GOLD = new Color('#e59a12');
const FACE = new Color('#ffdc45');
const INK = new Color('#21140d');

function wingShape(len: number, width: number): Shape {
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(len * 0.25, width * 1.05, len * 0.85, width * 1.0, len, width * 0.2);
  s.bezierCurveTo(len * 0.95, -width * 0.35, len * 0.35, -width * 0.4, 0, 0);
  return s;
}

/** Maps a flat shape's UVs to 0..1 across its bounds. */
function fitUvs(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const pos = g.getAttribute('position');
  if (!bb) return g;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x);
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y);
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

let wingTex: DataTexture | null = null;
/** Smoky amber membrane with dark veins fanning from the root and a darker leading edge. */
function wingTexture(): DataTexture {
  if (wingTex) return wingTex;
  const W = 128;
  const H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const v = y / (H - 1);
      // Veins: a few curves fanning out from the root (u=0, v≈0.6).
      let vein = 0;
      for (const k of [-0.5, -0.15, 0.2, 0.55]) {
        const line = 0.6 + k * u ** 0.8 + 0.08 * Math.sin(u * 5 + k * 4);
        vein = Math.max(vein, 1 - sstep(0.008, 0.022, Math.abs(v - line)));
      }
      // A cross vein near the middle, and the dark stigma on the leading edge.
      vein = Math.max(vein, (1 - sstep(0.006, 0.018, Math.abs(u - 0.42))) * sstep(0.2, 0.3, v));
      const lead = sstep(0.78, 0.92, v) * (1 - sstep(0.6, 0.75, u));
      const tint = 0.3 + 0.4 * (1 - u);
      const i = (y * W + x) * 4;
      const dark = Math.max(vein * 0.85, lead * 0.6);
      data[i] = Math.round(255 * (0.93 - 0.75 * dark));
      data[i + 1] = Math.round(255 * (0.82 - 0.68 * dark));
      data[i + 2] = Math.round(255 * (0.6 - 0.5 * dark));
      data[i + 3] = Math.round(255 * Math.min(1, 0.22 * tint + 0.12 + dark * 0.75));
    }
  }
  wingTex = new DataTexture(data, W, H, RGBAFormat);
  wingTex.colorSpace = SRGBColorSpace;
  wingTex.magFilter = LinearFilter;
  wingTex.minFilter = LinearFilter;
  wingTex.needsUpdate = true;
  return wingTex;
}

/**
 * A grumpy European hornet: rust-red head and fuzzy thorax, a yellow face with big amber eyes
 * under a scowl, a glossy banded abdomen that curls to aim, a stinger that glows as it winds up,
 * smoky veined wings and jointed legs. Faces +X.
 */
export class HornetView {
  readonly root = new Group();
  private readonly pivot = new Group();
  private readonly headGroup = new Group();
  private readonly abdomen = new Group();
  private readonly wings: Mesh[] = [];
  private readonly legs: Group[] = [];
  private readonly antennae: Group[] = [];
  private readonly eyes: ToonEye[] = [];
  private readonly bodyMats: MeshStandardMaterial[];
  private readonly glowMat: MeshStandardMaterial;
  private readonly wingMat: MeshPhysicalMaterial;
  private time = 0;
  private yaw = 0;
  private flashFrames = 0;
  private koScale = 1;
  private droop = 0;
  private wingPhase = 0;

  constructor(outlines = true) {
    // Fuzz: high roughness with a warm sheen reads as velvet hair.
    const fuzz = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.82,
      sheen: 1,
      sheenRoughness: 0.45,
      sheenColor: new Color('#ffb35c'),
    });
    const head = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.55,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
    });
    const shell = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.4,
      clearcoat: 0.6,
      clearcoatRoughness: 0.3,
    });
    const chitin = new MeshPhysicalMaterial({
      color: '#a8501a',
      roughness: 0.4,
      clearcoat: 0.6,
      clearcoatRoughness: 0.3,
    });
    const ink = new MeshStandardMaterial({ color: INK, roughness: 0.45 });
    // The stinger: dark at rest, glowing orange through the wind-up.
    this.glowMat = new MeshStandardMaterial({ color: '#3b2414', roughness: 0.35 });
    this.bodyMats = [fuzz, head, shell, chitin, ink];
    this.wingMat = new MeshPhysicalMaterial({
      map: wingTexture(),
      transparent: true,
      roughness: 0.45,
      // A flat membrane mirrors the key light into a bloom blob; keep its glint small.
      specularIntensity: 0.25,
      side: DoubleSide,
      depthWrite: false,
      iridescence: 0.8,
      iridescenceIOR: 1.4,
    });

    this.root.add(this.pivot);
    this.pivot.position.y = 0.27;

    // Thorax: a fuzzy egg with yellow shoulder flashes.
    const thoraxGeo = shared('hornet.thorax', () =>
      paint(
        sculpt(0.11, (p) => {
          p.x *= 1.08;
          p.z *= 0.95;
          p.y *= p.y > 0 ? 1.02 : 0.92;
        }),
        (p, c) => {
          c.copy(RUST).lerp(RUST_DARK, sstep(0.0, -0.1, p.y) * 0.7);
          // A paler collar of fuzz where the head meets the thorax.
          c.lerp(GOLD, sstep(0.06, 0.115, p.x) * 0.45);
        },
      ),
    );
    const thorax = new Mesh(thoraxGeo, fuzz);

    // Head: wide and heart-shaped from the front, a yellow face under a rust crown.
    this.headGroup.position.set(0.19, 0.06, 0);
    const headGeo = shared('hornet.head', () =>
      paint(
        sculpt(
          0.142,
          (p) => {
            p.z *= 1.0;
            p.x *= 0.85;
            // Jowls taper toward the mandibles; the brow bulges over the eyes.
            const low = sstep(0.02, -0.12, p.y);
            p.z *= 1 - 0.28 * low;
            p.x += 0.025 * low;
            p.y += 0.012 * sstep(0.05, 0.11, p.y);
          },
          { w: 64, h: 44 },
        ),
        (p, c) => {
          // The yellow face wraps the front and cheeks, under the eyes.
          const face = sstep(-0.04, 0.02, p.x + 0.25 * p.y) * sstep(0.04, 0.0, p.y);
          c.copy(RUST).lerp(FACE, face);
          c.lerp(RUST_DARK, sstep(0.0, -0.09, p.x) * 0.6);
        },
      ),
    );
    const headMesh = new Mesh(headGeo, head);

    // Eyes: big amber eyes on the front corners; rust lids carry the scowl.
    for (const side of [-1, 1] as const) {
      const eye = new ToonEye({
        radius: 0.078,
        iris: '#ffb020',
        irisSize: 0.62,
        pupil: 0.36,
        look: new Vector3(side === 1 ? 0.3 : 0.7, -0.05, 1),
        lid: chitin,
        lower: true,
      });
      eye.root.position.set(0.072, 0.045, side * 0.078);
      this.eyes.push(eye);
    }

    // Mandibles: curved pincers.
    const mandibleGeo = shared('hornet.mandible', () =>
      taperTube(
        new CatmullRomCurve3([
          new Vector3(0, 0, 0),
          new Vector3(0.035, -0.012, 0.006),
          new Vector3(0.055, -0.01, -0.018),
        ]),
        (t) => 0.016 * (1 - t * 0.85),
        { tubular: 12, radial: 8 },
      ),
    );
    const mandibles = ([-1, 1] as const).map((side) => {
      const m = new Mesh(mandibleGeo, chitin);
      m.position.set(0.1, -0.075, side * 0.032);
      m.scale.z = side;
      return m;
    });

    // Elbowed antennae with a slight club.
    const antennaGeo = shared('hornet.antenna', () =>
      taperTube(
        new CatmullRomCurve3([
          new Vector3(0, 0, 0),
          new Vector3(0.01, 0.07, 0.01),
          new Vector3(0.02, 0.12, 0.02),
          new Vector3(0.08, 0.15, 0.04),
          new Vector3(0.14, 0.14, 0.05),
        ]),
        (t) => 0.0085 + 0.004 * sstep(0.7, 0.95, t) - 0.004 * sstep(0.95, 1, t),
        { tubular: 28, radial: 7 },
      ),
    );
    for (const side of [-1, 1] as const) {
      const a = new Group();
      a.position.set(0.08, 0.1, side * 0.035);
      a.rotation.x = side * -0.35;
      a.add(new Mesh(antennaGeo, ink));
      this.antennae.push(a);
    }
    this.headGroup.add(headMesh, ...this.eyes.map((e) => e.root), ...mandibles);
    this.headGroup.add(...this.antennae);

    // The waist, then the abdomen: a glossy lathe with painted chevron bands.
    const petiole = new Mesh(
      shared('hornet.petiole', () =>
        taperTube(
          new CatmullRomCurve3([new Vector3(-0.09, -0.02, 0), new Vector3(-0.16, -0.035, 0)]),
          () => 0.028,
          { tubular: 4, radial: 10 },
        ),
      ),
      ink,
    );
    this.abdomen.position.set(-0.15, -0.035, 0);
    this.abdomen.rotation.z = 0.35;
    const abdGeo = shared('hornet.abdomen', () =>
      paint(
        latheX(
          [
            [-0.47, 0],
            [-0.44, 0.035],
            [-0.37, 0.088],
            [-0.27, 0.13],
            [-0.15, 0.148],
            [-0.06, 0.125],
            [0, 0.065],
            [0.015, 0],
          ],
          { samples: 140, radial: 48 },
        ),
        (p, c) => {
          // Bands step back toward the tail; each dips into a chevron along the top.
          const x = p.x - 0.018 * sstep(0.02, 0.13, p.y) - 0.012 * (1 - Math.abs(p.z) / 0.15);
          // The black first segment at the waist, black bands, and a black tail tip.
          let black = sstep(-0.075, -0.068, x);
          for (const [a, b] of [
            [-0.168, -0.142],
            [-0.262, -0.232],
            [-0.35, -0.322],
          ] as const) {
            const band = sstep(a - 0.005, a + 0.002, x) * (1 - sstep(b - 0.002, b + 0.005, x));
            black = Math.max(black, band);
          }
          black = Math.max(black, 1 - sstep(-0.43, -0.415, x));
          // Two little black spots per yellow band, on the sides.
          for (const sx of [-0.115, -0.205, -0.295]) {
            const d = Math.hypot(p.x - sx, (Math.abs(p.z) - 0.1) * 1.2, p.y * 0.8 - 0.02);
            black = Math.max(black, 1 - sstep(0.012, 0.02, d));
          }
          c.copy(YELLOW).lerp(INK, black);
          // Warm underside shading baked in.
          c.lerp(GOLD, sstep(0.02, -0.12, p.y) * (1 - black) * 0.5);
        },
      ),
    );
    const abdomenMesh = new Mesh(abdGeo, shell);
    this.abdomen.scale.set(0.86, 0.86, 0.8);
    const stinger = new Mesh(
      shared('hornet.stinger', () =>
        taperTube(
          new CatmullRomCurve3([
            new Vector3(-0.44, 0, 0),
            new Vector3(-0.5, -0.008, 0),
            new Vector3(-0.56, -0.025, 0),
          ]),
          (t) => 0.02 * (1 - t) ** 1.3,
          { tubular: 12, radial: 8 },
        ),
      ),
      this.glowMat,
    );
    this.abdomen.add(abdomenMesh, stinger);

    // Wings: two pairs on the thorax, veined and smoky.
    for (const side of [-1, 1] as const) {
      for (const [len, w, tilt] of [
        [0.42, 0.13, 0.25],
        [0.29, 0.09, -0.12],
      ] as const) {
        const wing = new Mesh(
          shared(`hornet.wing:${len}`, () => fitUvs(new ShapeGeometry(wingShape(len, w), 16))),
          this.wingMat,
        );
        wing.rotation.order = 'YXZ';
        wing.rotation.y = Math.PI / 2 + side * 0.35;
        wing.rotation.z = tilt;
        wing.position.set(-0.03, 0.11, side * 0.045);
        wing.userData.side = side;
        wing.layers.set(FX_LAYER);
        this.wings.push(wing);
      }
    }

    // Six jointed legs: femur out, a knee, then the shin and foot tucked under.
    for (const side of [-1, 1] as const) {
      for (const [i, lx] of [0.06, 0.0, -0.06].entries()) {
        const back = i * 0.025;
        const legGeo = shared(`hornet.leg:${side}:${i}`, () =>
          taperTube(
            new CatmullRomCurve3([
              new Vector3(0, 0, 0),
              new Vector3(0.02 - back, -0.05, side * 0.06),
              new Vector3(0.0 - back * 1.5, -0.1, side * 0.075),
              new Vector3(-0.025 - back * 2, -0.155, side * 0.07),
              new Vector3(-0.02 - back * 2, -0.17, side * 0.068),
            ]),
            (t) => 0.014 - 0.007 * t + 0.003 * Math.exp(-(((t - 0.36) / 0.06) ** 2)),
            { tubular: 22, radial: 7 },
          ),
        );
        const hip = new Group();
        hip.position.set(lx, -0.075, side * 0.04);
        hip.add(new Mesh(legGeo, chitin));
        this.legs.push(hip);
      }
    }

    this.pivot.add(thorax, this.headGroup, petiole, this.abdomen, ...this.wings, ...this.legs);
    this.root.traverse((o) => {
      if (o instanceof Mesh && o.material !== this.wingMat) o.castShadow = true;
    });
    stylizeTree(this.root, { rimStrength: 0.3, rimColor: new Color('#fff1c8') });
    if (outlines) {
      for (const m of [thorax, headMesh, abdomenMesh]) addOutline(m, 0.01);
      for (const e of this.eyes) addOutline(e.ball, 0.006);
    }
  }

  flash(): void {
    this.flashFrames = 3;
  }

  update(h: Hornet, x: number, y: number, dt: number): void {
    this.time += dt;
    this.root.position.set(x, y, 0);
    this.yaw = ease(this.yaw, h.facing === 1 ? 0 : Math.PI, 12, dt);
    this.root.rotation.y = this.yaw;

    const dazed = h.stunned > 0 || h.confused > 0;
    const tired = h.state === 'tired';
    const aiming = h.state === 'windup';
    this.droop = ease(this.droop, tired ? 1 : 0, 6, dt);
    // Lean into horizontal motion; curl the abdomen forward while aiming.
    const tilt = -h.body.vx * h.facing * 0.06 - 0.3 * this.droop;
    this.pivot.rotation.z = ease(this.pivot.rotation.z, tilt, 8, dt);
    const curl = aiming ? 0.35 + 0.9 * h.charge : 0.35 - 0.15 * this.droop;
    this.abdomen.rotation.z = ease(this.abdomen.rotation.z, curl, 10, dt);
    this.abdomen.rotation.x = Math.sin(this.time * 9) * 0.06 * (1 - this.droop);
    // Winded after a shot: nose drooping, a tired sway, the wings laboring.
    this.pivot.rotation.x = dazed
      ? Math.sin(this.time * 6) * 0.35
      : Math.sin(this.time * 3.2) * 0.12 * this.droop;
    // Winded, the head lifts against the body's droop so the tired eyes still face out.
    const nod = aiming ? -0.12 : tired ? 0.22 : Math.sin(this.time * 1.7) * 0.05;
    this.headGroup.rotation.z = ease(this.headGroup.rotation.z, nod, 8, dt);

    // Expression: a scowl at rest, eyes narrowing to aim, droopy and half-shut when winded.
    const blink = this.time % 3.7 < 0.12;
    const open = blink ? 0.05 : dazed ? 0.45 : tired ? 0.7 : aiming ? 0.7 : 0.8;
    const slant = tired ? -0.12 : aiming ? 0.45 : 0.3;
    for (const e of this.eyes) {
      e.track(Math.cos(this.yaw), aiming ? -0.15 : -0.05);
      e.setLids(open, slant, tired ? 0.84 : 0.9);
    }
    this.antennae.forEach((a, i) => {
      a.rotation.z =
        Math.sin(this.time * 4 + i * 1.3) * 0.12 - 0.35 * this.droop + (aiming ? 0.15 : 0);
    });

    // Wings beat fast enough to blur: alternate between two sweeps and flicker the alpha.
    this.wingPhase += dt * (95 - 55 * this.droop);
    const beat = Math.sin(this.wingPhase);
    for (const w of this.wings) {
      const side = Number(w.userData.side);
      w.rotation.x = side * (0.25 + beat * 0.55);
    }
    this.wingMat.opacity = 0.75 + 0.25 * Math.abs(beat);
    this.legs.forEach(
      (l, i) => (l.rotation.z = 0.25 + Math.sin(this.time * 4 + i) * 0.1 + this.droop * 0.3),
    );

    if (h.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale * DRAW_SCALE);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of this.bodyMats) setFlash(m, flashing);
    setFlash(this.glowMat, flashing, '#ff7a18', h.charge * 2.6);
  }
}
