import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SplineCurve,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Crow } from '../../sim/enemies/crow';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { ease, setFlash } from './common';
import { latheX, paint, sculpt, sstep, taperTube, ToonEye } from './toon';

/* Plumage: near-black blue that the sheen and iridescence push toward blue-violet and green. */
const INK = new Color('#121624');
const CHEST = new Color('#26304d');
const NAPE = new Color('#363b4b');
const DEEP = new Color('#10131d');
const QUILL_BASE = new Color('#17284a');
const QUILL_TIP = new Color('#0d1220');
const BEAK = new Color('#3a3a40');
const BEAK_RIDGE = new Color('#6b6b74');
const MOUTH = new Color('#5a2a33');
const SCALE = new Color('#302e33');
const CLAW = new Color('#09090b');

/**
 * Eyes aim mostly at the camera (+Z). Facing left, the crow is turned half a turn, so each eye
 * swings from its built aim to the other eye's aim mirrored across the head's midplane.
 */
const NEAR_LOOK = new Vector2(0.3, 1);
const FAR_LOOK = new Vector2(0.7, 1);
/**
 * Turn about Y (radians), sweeping forward past the beak, that carries the near eye's aim to the
 * far eye's mirrored to -Z, and the far eye's to the near eye's mirrored: the same for both.
 */
const REAIM = Math.atan2(FAR_LOOK.y, FAR_LOOK.x) + Math.atan2(NEAR_LOOK.y, NEAR_LOOK.x);

/** The body's lathe profile, [x, radius] from tail to chest. */
const BODY: ReadonlyArray<readonly [number, number]> = [
  [-0.33, 0],
  [-0.29, 0.05],
  [-0.2, 0.12],
  [-0.08, 0.168],
  [0.04, 0.178],
  [0.13, 0.155],
  [0.2, 0.095],
  [0.225, 0],
];
const BODY_DEPTH = 0.86;
/** The body's vertical squash: a heavy belly below its axis, a flatter back above. */
function bodySquash(x: number, y: number): number {
  return y < 0 ? 1.1 + 0.08 * sstep(-0.1, 0.1, x) : 0.94;
}

const bodyRadii = (() => {
  const pts = new SplineCurve(BODY.map(([x, r]) => new Vector2(x, r))).getPoints(120);
  return (x: number): number => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (!a || !b) break;
      if (x <= b.x) {
        const t = (x - a.x) / Math.max(1e-6, b.x - a.x);
        return Math.max(0, a.y + (b.y - a.y) * Math.min(1, Math.max(0, t)));
      }
    }
    return 0;
  };
})();

/** How far the body's surface stands out toward +Z at (x, y), in the torso's frame. */
function bodySide(x: number, y: number): number {
  const r = bodyRadii(x);
  const ys = y / bodySquash(x, y);
  return BODY_DEPTH * Math.sqrt(Math.max(0, r * r - ys * ys));
}

/**
 * Adds a second pose to `g` as morph target 0: each point mapped by `fn` (positions only;
 * normals are re-derived), so a mesh can blend between, say, a spread and a folded wing.
 */
function withPose(g: BufferGeometry, fn: (p: Vector3) => void): BufferGeometry {
  const pose = deform(g.clone(), fn);
  g.morphAttributes.position = [pose.getAttribute('position')];
  g.morphAttributes.normal = [pose.getAttribute('normal')];
  return g;
}

/** Edits a geometry's points in place with `fn`, then re-derives its normals. */
function deform(g: BufferGeometry, fn: (p: Vector3) => void): BufferGeometry {
  const pos = g.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    fn(p);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A copy of `g` moved to `at`, turned by `rot` (Euler, radians) and scaled by `s`. */
function placed(g: BufferGeometry, at: Vector3, rot: Euler, s = 1): BufferGeometry {
  const m = new Matrix4().compose(at, new Quaternion().setFromEuler(rot), new Vector3(s, s, s));
  return g.clone().applyMatrix4(m);
}

/** Merges parts that share attributes; throws if three refuses, which is a build-time bug. */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('crow: feather geometries do not share attributes');
  return g;
}

interface CardOptions {
  len: number;
  width: number;
  /** How far the feather droops along its length (share of `len`). */
  curl?: number;
  /** Narrows the outer third: the crow's slotted "finger" primaries. */
  finger?: number;
  /** Shifts the shaft toward one edge (outer vanes are narrower). */
  asym?: number;
  base?: Color;
  tip?: Color;
  /** Brightness jitter, so a fan of feathers isn't one flat value. */
  shade?: number;
}

/**
 * A single feather card lying along +X with its top face up (+Y): a shaft down the middle,
 * vanes that swell from a narrow base and round off at the tip, a gentle V across the shaft so
 * it has some body, and a droop along its length. UVs run u along the shaft, v across it.
 */
function featherCard(o: CardOptions): BufferGeometry {
  const seg = 9;
  const curl = o.curl ?? 0.1;
  const finger = o.finger ?? 0;
  const asym = o.asym ?? 0;
  const base = (o.base ?? QUILL_BASE).clone().multiplyScalar(o.shade ?? 1);
  const tip = (o.tip ?? QUILL_TIP).clone().multiplyScalar(o.shade ?? 1);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const c = new Color();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const x = t * o.len;
    let w = o.width * (0.3 + 0.7 * sstep(0, 0.35, t));
    if (t > 0.62) w *= Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2));
    w *= 1 - finger * sstep(0.4, 0.72, t);
    const y = -curl * o.len * t * t;
    const lead = (w / 2) * (1 - asym);
    const trail = (w / 2) * (1 + asym);
    pos.push(x, y - lead * 0.08, lead, x, y, 0, x, y - trail * 0.08, -trail);
    uv.push(t, 0, t, 0.5, t, 1);
    c.copy(base).lerp(tip, t ** 1.3);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 3;
    const b = a + 3;
    index.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let featherTex: DataTexture | null = null;
/**
 * A feather's value pattern, multiplied over the cards' painted color: a pale shaft fading
 * toward the tip, fine barbs raking out from it toward the tip, darker vane edges, a softer base.
 */
function featherTexture(): DataTexture {
  if (featherTex) return featherTex;
  const W = 128;
  const H = 32;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const v = y / (H - 1);
      const d = Math.abs(v - 0.5) * 2;
      const shaft = (1 - sstep(0.04, 0.12, d)) * (1 - sstep(0.75, 0.98, u));
      const barbs = 0.5 + 0.5 * Math.sin((u * 46 - d * 9) * Math.PI);
      let val = 0.74 + 0.07 * (barbs - 0.5);
      val *= 1 - 0.16 * sstep(0.6, 1, d);
      val += 0.08 * (1 - sstep(0, 0.18, u));
      val = val * (1 - shaft) + 1 * shaft;
      const i = (y * W + x) * 4;
      const b = Math.round(255 * Math.min(1, val));
      data[i] = b;
      data[i + 1] = b;
      data[i + 2] = Math.round(255 * Math.min(1, val * 1.04));
      data[i + 3] = 255;
    }
  }
  featherTex = new DataTexture(data, W, H, RGBAFormat);
  featherTex.colorSpace = SRGBColorSpace;
  featherTex.wrapS = RepeatWrapping;
  featherTex.magFilter = LinearFilter;
  featherTex.minFilter = LinearMipmapLinearFilter;
  featherTex.generateMipmaps = true;
  featherTex.needsUpdate = true;
  return featherTex;
}

/**
 * A tapered plume along a curve that swells a little past its root, then tapers to a point,
 * flattened across Z by `flat` so it reads as a feather in profile; painted `base` to `tip`.
 */
function plume(pts: Vector3[], r: number, base: Color, tip: Color, flat = 1): BufferGeometry {
  const g = taperTube(
    new CatmullRomCurve3(pts),
    (t) => r * (0.55 + 0.45 * sstep(0, 0.35, t)) * (1 - t) ** 1.1 + 0.0008,
    { tubular: 14, radial: 8 },
  );
  const a = pts[0] ?? new Vector3();
  const b = pts[pts.length - 1] ?? new Vector3();
  const ab = b.clone().sub(a);
  const len2 = Math.max(1e-8, ab.lengthSq());
  const d = new Vector3();
  deform(g, (p) => {
    const t = Math.min(1, Math.max(0, d.copy(p).sub(a).dot(ab) / len2));
    const zc = a.z + ab.z * t;
    p.z = zc + (p.z - zc) * flat;
  });
  return paint(g, (p, c) => {
    const t = Math.min(1, Math.max(0, d.copy(p).sub(a).dot(ab) / len2));
    c.copy(base).lerp(tip, sstep(0.2, 1, t));
  });
}

/** Where each wing's shoulder sits on the torso (+Z side), and its hand on the shoulder. */
const SHOULDER = new Vector3(0.05, 0.07, 0.145);
const HAND = new Vector3(-0.008, -0.006, 0.2);

interface CrowGeometry {
  body: BufferGeometry;
  head: BufferGeometry;
  upper: BufferGeometry;
  lower: BufferGeometry;
  brow: BufferGeometry;
  tufts: BufferGeometry;
  /** The wing's arm and hand, spread, each with its folded pose as morph target 0. */
  arm: BufferGeometry;
  hand: BufferGeometry;
  tail: BufferGeometry;
  leg: BufferGeometry;
  ruff: BufferGeometry;
}

/**
 * Builds every crow geometry. Runs once per process: views share the result, so nothing here
 * may be mutated after it returns (the folded wing pose is baked in now, not per view).
 */
function buildCrowGeometry(): CrowGeometry {
  // Body: a plump teardrop, deepest at the chest, tapering into the tail.
  const bodyGeo = paint(
    deform(latheX(BODY, { samples: 60, radial: 40 }), (p) => {
      p.z *= BODY_DEPTH;
      // A round, heavy belly and a flatter back.
      p.y *= bodySquash(p.x, p.y);
    }),
    (p, c) => {
      c.copy(INK);
      // A lighter, glossier breast, a darker back and undertail.
      c.lerp(CHEST, sstep(-0.05, 0.16, p.x) * sstep(0.08, -0.1, p.y) * 0.85);
      c.lerp(DEEP, sstep(0.0, 0.16, p.y) * 0.4 + sstep(-0.15, -0.32, p.x) * 0.4);
    },
  );

  // Head: a big round skull with a low brow that flows into the beak and full cheeks.
  const headGeo = paint(
    sculpt(
      0.138,
      (p) => {
        p.x *= 1.04;
        p.y *= 0.95;
        // The forehead slopes into the beak; the jowls fill out under the eyes.
        const front = sstep(0.02, 0.13, p.x);
        p.y -= 0.018 * front * sstep(0.0, 0.12, p.y);
        p.x += 0.02 * front * sstep(0.08, -0.04, Math.abs(p.y));
        p.z *= 1 + 0.06 * sstep(0.02, -0.08, p.y);
        // A slight brow shelf over the eyes.
        p.y += 0.01 * sstep(0.03, 0.09, p.x) * sstep(0.02, 0.07, p.y);
      },
      { w: 56, h: 40 },
    ),
    (p, c) => {
      c.copy(INK);
      // A soft grey nape and a darker crown and throat.
      c.lerp(NAPE, sstep(-0.02, -0.12, p.x) * sstep(-0.1, 0.02, p.y) * 0.75);
      c.lerp(DEEP, sstep(0.08, 0.14, p.y) * 0.35);
      c.lerp(CHEST, sstep(-0.04, -0.12, p.y) * sstep(-0.02, 0.06, p.x) * 0.45);
    },
  );

  // Beak: a chunky upper mandible with a domed ridge and a hooked tip, flat below; the lower
  // one hinges on the jaw so the caw opens it.
  const upperGeo = paint(
    deform(
      latheX(
        [
          [-0.03, 0],
          [0.0, 0.052],
          [0.06, 0.049],
          [0.13, 0.032],
          [0.19, 0.014],
          [0.215, 0],
        ],
        { samples: 40, radial: 28 },
      ),
      (p) => {
        p.z *= 0.74;
        if (p.y < 0) p.y *= 0.22;
        else p.y *= 1.05 + 0.15 * Math.sin(Math.PI * Math.min(1, Math.max(0, p.x / 0.2)));
        const hook = sstep(0.1, 0.22, p.x);
        p.y -= 0.03 * hook * hook;
      },
    ),
    (p, c) => {
      c.copy(BEAK).lerp(BEAK_RIDGE, sstep(0.02, 0.05, p.y) * sstep(0.18, 0.04, p.x) * 0.5);
      c.lerp(DEEP, sstep(0.14, 0.21, p.x) * 0.6);
      // The mouth lining, kept off the cutting edge so the closed beak shows no seam.
      c.lerp(
        MOUTH,
        sstep(-0.004, -0.009, p.y) * sstep(0.17, 0.12, p.x) * sstep(0.022, 0.01, Math.abs(p.z)),
      );
    },
  );

  const lowerGeo = paint(
    deform(
      latheX(
        [
          [-0.03, 0],
          [0.0, 0.04],
          [0.07, 0.034],
          [0.14, 0.016],
          [0.172, 0],
        ],
        { samples: 32, radial: 24 },
      ),
      (p) => {
        p.z *= 0.7;
        if (p.y > 0) p.y *= 0.2;
        else p.y *= 0.85;
        p.y += 0.008 * (p.x / 0.172) ** 2;
      },
    ),
    (p, c) => {
      c.copy(BEAK).lerp(DEEP, sstep(0.11, 0.17, p.x) * 0.5);
      c.lerp(
        MOUTH,
        sstep(0.002, 0.006, p.y) * sstep(0.15, 0.1, p.x) * sstep(0.016, 0.006, Math.abs(p.z)),
      );
    },
  );

  // Brows: a feathered ridge over each eye that carries the attitude (scowl, raised, droop).
  const browGeo = plume(
    [
      new Vector3(0.05, -0.01, 0.0),
      new Vector3(0.01, 0.004, 0.008),
      new Vector3(-0.05, 0.002, -0.004),
    ],
    0.03,
    INK,
    DEEP,
    0.6,
  );

  // Scruff: a crest of tapered feathers, throat hackles and the bristles over the nostrils.
  const scruff: BufferGeometry[] = [];
  const crest: Array<[number, number, number, number, number]> = [
    // x, z, length, back-sweep, radius
    [0.055, 0.004, 0.08, 0.15, 0.022],
    [0.025, 0.026, 0.105, 0.4, 0.025],
    [0.005, -0.022, 0.12, 0.55, 0.026],
    [-0.03, 0.01, 0.105, 0.9, 0.024],
    [-0.06, -0.014, 0.085, 1.2, 0.021],
  ];
  for (const [cx, cz, len, sweep, r] of crest) {
    const y0 = Math.sqrt(Math.max(0, 0.13 ** 2 - cx * cx)) * 0.93 - 0.01;
    const up = new Vector3(-Math.sin(sweep), Math.cos(sweep), 0);
    const pts = [
      new Vector3(cx, y0, cz),
      new Vector3(cx, y0, cz).addScaledVector(up, len * 0.45).add(new Vector3(0.004, 0, 0)),
      new Vector3(cx, y0, cz)
        .addScaledVector(up, len)
        .add(new Vector3(-len * 0.3, -len * 0.08, cz * 1.6)),
    ];
    scruff.push(plume(pts, r, INK, DEEP, 0.45));
  }
  for (const [hx, hz, len] of [
    [0.03, 0.05, 0.06],
    [0.0, -0.04, 0.07],
    [-0.03, 0.02, 0.065],
    [0.05, -0.02, 0.05],
  ] as const) {
    const pts = [
      new Vector3(hx, -0.1, hz),
      new Vector3(hx - 0.01, -0.1 - len * 0.6, hz * 1.2),
      new Vector3(hx - len * 0.5, -0.1 - len, hz * 1.3),
    ];
    scruff.push(plume(pts, 0.02, CHEST, INK, 0.5));
  }
  for (const side of [-1, 1]) {
    for (const [by, bz, len] of [
      [0.035, 0.024, 0.06],
      [0.012, 0.034, 0.05],
    ] as const) {
      const pts = [
        new Vector3(0.085, by, side * bz),
        new Vector3(0.12, by + 0.008, side * (bz + 0.004)),
        new Vector3(0.085 + len, by + 0.002, side * (bz - 0.004)),
      ];
      scruff.push(plume(pts, 0.012, INK, DEEP));
    }
  }

  // Wings: each side is a shoulder (the arm, with its coverts and secondaries) and a hand (the
  // slotted primaries), modeled spread along +Z and mirrored for the far side.
  const armParts: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    // Secondaries, inner ones on top.
    armParts.push(
      placed(
        featherCard({ len: 0.21 - i * 0.005, width: 0.07, curl: 0.12, shade: 1 - i * 0.03 }),
        new Vector3(-0.012, 0.002 - i * 0.001, 0.012 + i * 0.029),
        new Euler(0.05, Math.PI + 0.04 + i * 0.045, 0, 'YXZ'),
      ),
    );
  }
  for (let i = 0; i < 7; i++) {
    // Greater coverts over the secondaries' roots.
    armParts.push(
      placed(
        featherCard({
          len: 0.1,
          width: 0.058,
          curl: 0.06,
          base: INK,
          tip: QUILL_BASE,
          shade: 1.05,
        }),
        new Vector3(-0.008, 0.0055 - i * 0.0006, 0.008 + i * 0.03),
        new Euler(0.05, Math.PI + 0.08 + i * 0.04, 0, 'YXZ'),
      ),
    );
  }
  for (let i = 0; i < 6; i++) {
    // Lesser coverts: a soft, short row along the leading edge.
    armParts.push(
      placed(
        featherCard({ len: 0.06, width: 0.055, curl: 0.12, base: INK, tip: INK, shade: 1.1 }),
        new Vector3(0.028, 0.009, 0.012 + i * 0.033),
        new Euler(0.05, Math.PI + 0.12, 0, 'YXZ'),
      ),
    );
  }
  const armGeo = merge(armParts);
  const handParts: BufferGeometry[] = [];
  const primaries = [0.22, 0.245, 0.27, 0.29, 0.305, 0.3, 0.27];
  primaries.forEach((len, i) => {
    handParts.push(
      placed(
        featherCard({
          len,
          width: 0.066,
          curl: 0.08,
          finger: i >= 3 ? 0.42 : 0.15,
          asym: 0.25,
          shade: 0.95 + (i % 2) * 0.08,
          tip: DEEP,
        }),
        new Vector3(-i * 0.005, -i * 0.0012, i * 0.007),
        new Euler(0.08, -2.15 + i * 0.11, 0, 'YXZ'),
      ),
    );
  });
  for (let i = 0; i < 5; i++) {
    handParts.push(
      placed(
        featherCard({ len: 0.1, width: 0.056, curl: 0.06, base: INK, tip: QUILL_BASE }),
        new Vector3(-0.005, 0.006, i * 0.007),
        new Euler(0.05, -2.1 + i * 0.16, 0, 'YXZ'),
      ),
    );
  }
  const handGeo = merge(handParts);

  // The folded pose, as a morph target: the spread wing laid flat onto the body's flank. The
  // arm's span runs down the front of the wing with its feathers sweeping back over the side;
  // the hand's fan closes up and runs back along the flank toward the tail.
  const fold2d = new Vector2(0.075, 0.105);
  const armX = new Vector2(0.95, 0.14);
  const armZ = new Vector2(0.12, -0.6);
  const onFlank = (at: Vector2, lift: number, p: Vector3): void => {
    const z = Math.max(0.03, bodySide(at.x, at.y)) + lift;
    p.set(at.x - SHOULDER.x, at.y - SHOULDER.y, z - SHOULDER.z);
  };
  const armAt = (x: number, z: number): Vector2 =>
    fold2d.clone().addScaledVector(armX, x).addScaledVector(armZ, z);
  // Only a little of each card's droop survives, or the feathers would sink into the body.
  withPose(armGeo, (p) => onFlank(armAt(p.x, p.z), 0.016 + p.y * 0.3, p));
  const wrist = armAt(HAND.x, HAND.z);
  const handX = new Vector2(0.3, -0.55);
  const handZ = new Vector2(-1, 0.02);
  withPose(handGeo, (p) => {
    const at = wrist.clone().addScaledVector(handX, p.x).addScaledVector(handZ, p.z);
    onFlank(at, 0.009 + p.y * 0.3, p);
    p.sub(HAND);
  });

  // Tail: a cupped fan, outer feathers lower and rolled, with a few coverts over the root.
  const tailParts: BufferGeometry[] = [];
  for (let k = -3; k <= 3; k++) {
    tailParts.push(
      placed(
        featherCard({
          len: 0.22 - Math.abs(k) * 0.008,
          width: 0.064,
          curl: 0.04,
          shade: 0.6 - Math.abs(k) * 0.03,
          tip: DEEP,
        }),
        new Vector3(0, -k * k * 0.004 + (3 - Math.abs(k)) * 0.003, k * 0.012),
        new Euler(-k * 0.14, Math.PI - k * 0.11, 0, 'YXZ'),
      ),
    );
  }
  for (let k = -1; k <= 1; k++) {
    tailParts.push(
      placed(
        featherCard({ len: 0.11, width: 0.06, curl: 0.12, base: INK, tip: QUILL_BASE }),
        new Vector3(0.02, 0.024, k * 0.02),
        new Euler(-k * 0.2, Math.PI - k * 0.2, 0, 'YXZ'),
      ),
    );
  }

  // Legs: scaly shanks down to four-toed feet whose claws hook over the perch.
  const legParts: BufferGeometry[] = [];
  const foot = new Vector3(0.012, -0.13, 0);
  legParts.push(
    taperTube(
      new CatmullRomCurve3([
        new Vector3(-0.01, 0.03, 0),
        new Vector3(0.0, -0.04, 0),
        new Vector3(0.012, -0.1, 0),
        foot.clone().add(new Vector3(0, -0.003, 0)),
      ]),
      // Thick at the thigh, a knobbly ankle, then pinched in where the toes take over.
      (t) =>
        (0.013 - 0.004 * t + 0.003 * Math.exp(-(((t - 0.78) / 0.07) ** 2))) *
        (1 - 0.25 * sstep(0.9, 1, t)),
      { tubular: 20, radial: 9 },
    ),
  );
  const toes: Array<[number, number]> = [
    // yaw from +X, length
    [-0.42, 0.06],
    [0.0, 0.07],
    [0.42, 0.058],
    [Math.PI, 0.05],
  ];
  for (const [yaw, len] of toes) {
    const dir = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    // Toes root inside the ankle so their end caps are buried.
    const at = (s: number, drop: number) =>
      foot
        .clone()
        .addScaledVector(dir, s - 0.004)
        .add(new Vector3(0, 0.005 - drop * 1.1, 0));
    legParts.push(
      taperTube(
        new CatmullRomCurve3([
          at(0, 0),
          at(len * 0.45, 0.004),
          at(len * 0.85, 0.006),
          at(len * 1.08, 0.011),
          at(len * 1.2, 0.022),
        ]),
        (t) =>
          0.009 *
          (0.5 + 0.5 * sstep(0, 0.18, t)) *
          (1 - 0.35 * t) *
          (t > 0.72 ? 1 - sstep(0.72, 1, t) * 0.85 : 1),
        { tubular: 16, radial: 7 },
      ),
    );
  }
  const legGeo = paint(merge(legParts), (p, c) => {
    const fromFoot = Math.hypot(p.x - foot.x, (p.y - foot.y) * 0.6, p.z - foot.z);
    // Scutes: dark grooves banding the shank and toes.
    const band = 0.5 + 0.5 * Math.sin((p.y * 1.0 + fromFoot * 1.0) * 320);
    c.copy(SCALE).multiplyScalar(0.8 + 0.3 * band);
    c.lerp(CLAW, sstep(0.052, 0.066, fromFoot));
  });

  // Ruffled contour feathers breaking the silhouette: a scruffy chest, a cowlick on the back.
  const ruffs: BufferGeometry[] = [];
  const top = (x: number) => bodyRadii(x) * bodySquash(x, 1);
  const bottom = (x: number) => -bodyRadii(x) * bodySquash(x, -1);
  for (const [x0, y0, z0, dx, dy, len, r, base] of [
    // Chest and belly, pointing down and back.
    [0.17, -0.04, 0.03, -0.25, -1, 0.06, 0.022, CHEST],
    [0.14, -0.08, -0.03, -0.45, -1, 0.065, 0.024, CHEST],
    [0.09, bottom(0.09) + 0.02, 0.02, -0.7, -0.7, 0.06, 0.022, INK],
    // Back and rump, swept back.
    [-0.06, top(-0.06) - 0.012, 0.015, -1, 0.35, 0.07, 0.022, INK],
    [-0.12, top(-0.12) - 0.012, -0.02, -1, 0.25, 0.065, 0.02, INK],
  ] as const) {
    const a = new Vector3(x0, y0, z0);
    const dir = new Vector3(dx, dy, 0).normalize();
    const pts = [
      a,
      a
        .clone()
        .addScaledVector(dir, len * 0.5)
        .add(new Vector3(0, 0, z0 * 0.4)),
      a
        .clone()
        .addScaledVector(dir, len)
        .add(new Vector3(-len * 0.15, len * 0.1, z0 * 0.8)),
    ];
    ruffs.push(plume(pts, r, base, DEEP, 0.5));
  }

  return {
    body: bodyGeo,
    head: headGeo,
    upper: upperGeo,
    lower: lowerGeo,
    brow: browGeo,
    tufts: merge(scruff),
    arm: armGeo,
    hand: handGeo,
    tail: merge(tailParts),
    leg: legGeo,
    ruff: merge(ruffs),
  };
}

let crowGeo: CrowGeometry | null = null;
/** The shared crow geometry, built on first use. */
function crowGeometry(): CrowGeometry {
  crowGeo ??= buildCrowGeometry();
  return crowGeo;
}

/**
 * A scrappy, cocky crow: a plump teardrop body with an iridescent sheen, a big head with a
 * scruffy crest, a chunky hooked two-part beak, amber eyes under a scowl, layered wings of
 * slotted feathers, a fanned tail and scaly gripping feet. Faces +X.
 */
export class CrowView {
  readonly root = new Group();
  private readonly pivot = new Group();
  private readonly torso = new Group();
  private readonly head = new Group();
  private readonly jaw = new Group();
  private readonly tail = new Group();
  private readonly wings: Array<{
    shoulder: Group;
    hand: Group;
    side: number;
    morphs: Mesh[];
  }> = [];
  private readonly legs: Group[] = [];
  private readonly eyes: ToonEye[] = [];
  private readonly brows: Group[] = [];
  private readonly mats: Array<MeshStandardMaterial | MeshPhysicalMaterial>;
  private time = 0;
  private flap = 0;
  private yaw = 0;
  private pitch = 0;
  private lean = 0.3;
  private fold = 1;
  private tuck = 0;
  private down = 0;
  private flashFrames = 0;
  private koScale = 1;

  constructor(outlines = true) {
    const sheen = {
      roughness: 0.62,
      sheen: 0.75,
      sheenRoughness: 0.4,
      sheenColor: new Color('#4a6ad6'),
      iridescence: 0.25,
      iridescenceIOR: 1.35,
      // With no thickness map the film is this thick throughout: ~400 nm glints blue-green.
      iridescenceThicknessMaximum: 400,
      clearcoat: 0.08,
      clearcoatRoughness: 0.55,
    };
    const plumage = new MeshPhysicalMaterial({ vertexColors: true, ...sheen });
    const quills = new MeshPhysicalMaterial({
      vertexColors: true,
      map: featherTexture(),
      side: DoubleSide,
      ...sheen,
      // Thin cards are often seen edge-on, where Fresnel, sheen and thin-film all peak: keep
      // them matte so a grazing card doesn't flare white.
      roughness: 0.62,
      specularIntensity: 0.4,
      clearcoat: 0,
      sheen: 0.6,
      sheenRoughness: 0.5,
      sheenColor: new Color('#3d58b8'),
      iridescence: 0,
    });
    // The tail fan faces the sky; sheen ignores vertex color, so it gets a duller copy.
    const tailMat = quills.clone();
    tailMat.sheen = 0;
    tailMat.specularIntensity = 0.1;
    const lidMat = new MeshPhysicalMaterial({ color: '#272d42', ...sheen });
    const beak = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.4,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    });
    const scaly = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
    this.mats = [plumage, quills, tailMat, lidMat, beak, scaly];

    this.root.add(this.pivot);
    this.pivot.position.y = 0.24;
    this.pivot.add(this.torso);
    const geo = crowGeometry();

    const body = new Mesh(geo.body, plumage);
    this.head.position.set(0.17, 0.125, 0);
    const skull = new Mesh(geo.head, plumage);
    const upper = new Mesh(geo.upper, beak);
    upper.position.set(0.1, -0.005, 0);
    const lower = new Mesh(geo.lower, beak);
    this.jaw.position.set(0.1, -0.024, 0);
    this.jaw.add(lower);

    // Eyes: amber, set high on the cheeks so they bulge past the skull.
    for (const side of [-1, 1] as const) {
      const eye = new ToonEye({
        radius: 0.057,
        iris: '#c7861c',
        irisSize: 0.66,
        pupil: 0.4,
        look:
          side === 1
            ? new Vector3(NEAR_LOOK.x, -0.05, NEAR_LOOK.y)
            : new Vector3(FAR_LOOK.x, -0.05, FAR_LOOK.y),
        lid: lidMat,
        lower: true,
      });
      eye.root.position.set(0.07, 0.035, side * 0.095);
      this.eyes.push(eye);
    }

    // Brows: a feathered ridge over each eye that carries the attitude (scowl, raised, droop).
    for (const side of [-1, 1] as const) {
      const brow = new Group();
      brow.position.set(0.068, 0.097, side * 0.103);
      brow.rotation.y = side * -0.5;
      const m = new Mesh(geo.brow, plumage);
      m.scale.z = side;
      brow.add(m);
      this.brows.push(brow);
    }

    const tufts = new Mesh(geo.tufts, plumage);
    this.head.add(
      skull,
      upper,
      this.jaw,
      tufts,
      ...this.eyes.map((e) => e.root),
      ...this.brows,
    );

    for (const side of [-1, 1] as const) {
      const shoulder = new Group();
      shoulder.position.set(SHOULDER.x, SHOULDER.y, side * SHOULDER.z);
      shoulder.scale.z = side;
      const hand = new Group();
      hand.position.copy(HAND);
      const handMesh = new Mesh(geo.hand, quills);
      const armMesh = new Mesh(geo.arm, quills);
      hand.add(handMesh);
      shoulder.add(armMesh, hand);
      this.wings.push({ shoulder, hand, side, morphs: [armMesh, handMesh] });
    }

    this.tail.position.set(-0.25, 0.02, 0);
    this.tail.add(new Mesh(geo.tail, tailMat));

    for (const side of [-1, 1] as const) {
      const hip = new Group();
      hip.position.set(0.0, -0.1, side * 0.055);
      hip.rotation.y = side * 0.08;
      hip.add(new Mesh(geo.leg, scaly));
      this.legs.push(hip);
    }

    const ruff = new Mesh(geo.ruff, plumage);
    this.torso.add(body, ruff, this.head, this.tail, ...this.wings.map((w) => w.shoulder));
    this.pivot.add(...this.legs);
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = true;
    });
    stylizeTree(this.root, { rimStrength: 0.34, rimColor: new Color('#a9bcff'), rimPower: 3 });
    if (outlines) {
      for (const m of [body, skull, upper, lower]) addOutline(m, 0.008);
      for (const e of this.eyes) addOutline(e.ball, 0.006);
    }
  }

  flash(): void {
    this.flashFrames = 3;
  }

  update(c: Crow, x: number, y: number, dt: number): void {
    this.time += dt;
    this.root.position.set(x, y, 0);
    this.yaw = ease(this.yaw, c.facing === 1 ? 0 : Math.PI, 12, dt);
    this.root.rotation.y = this.yaw;

    const flying = c.state === 'swoop' || c.state === 'fly';
    const swoop = c.state === 'swoop';
    const cawing = c.state === 'caw';
    const perched = c.state === 'perch' || cawing;
    const down = c.state === 'grounded' || c.state === 'ko';
    const dazed = c.stunned > 0 || c.confused > 0;

    // Pitch along the flight path. Knocked out of the sky, it slumps on its rump, rocking woozily.
    const v = c.body;
    const pitchTarget = flying
      ? Math.atan2(v.vy, Math.abs(v.vx) + 1e-3) * 0.8
      : down
        ? 0.2 + Math.sin(this.time * 2.6) * 0.12
        : 0;
    this.pitch = ease(this.pitch, pitchTarget, 8, dt);
    this.pivot.rotation.z = this.pitch;
    this.down = ease(this.down, down ? 1 : 0, 8, dt);
    this.pivot.rotation.x = this.down * (-0.25 + Math.sin(this.time * 1.9) * 0.1);
    this.pivot.position.y = 0.24 - this.down * 0.075;

    // Perched it sits tail-down; in flight it levels out.
    this.lean = ease(this.lean, perched ? (cawing ? 0.12 : 0.3) : 0, 6, dt);
    this.torso.rotation.z = this.lean;
    const snap = cawing ? Math.abs(Math.sin(this.time * 10)) : 0;
    const bob = c.state === 'perch' ? Math.sin(this.time * 2.5) * 0.008 : 0;
    this.torso.position.y = 0.03 * (1 - this.tuck) + bob;
    this.torso.scale.set(1, 1 + snap * 0.05, 1 + snap * 0.03);

    // Wings: folded against the body when perched, beating in flight, swept back in the dive.
    // Downed, they half open and droop to the ground.
    const foldTarget = down ? 0.15 : flying || dazed ? 0 : cawing ? 0.8 : 1;
    this.fold = ease(this.fold, foldTarget, 10, dt);
    this.flap += dt * (swoop ? 9 : 14);
    const open = 1 - this.fold;
    const beat =
      Math.sin(this.flap) * (swoop ? 0.45 : 0.9) * (1 - this.down) + 1.15 * this.down;
    const lag =
      Math.sin(this.flap - 0.9) * (swoop ? 0.2 : 0.5) * (1 - this.down) + 0.3 * this.down;
    const sweep = swoop ? 0.75 : 0.12;
    for (const w of this.wings) {
      // Spread, the rig beats the wing; folded, the morph lays it on the flank.
      const roll = (beat - 0.1) * open - (cawing ? snap * 0.3 : 0);
      w.shoulder.rotation.x = w.side * roll;
      w.shoulder.rotation.y = -w.side * sweep * open;
      w.hand.rotation.x = lag * open;
      w.hand.rotation.y = -(swoop ? 0.45 : 0.05) * open;
      for (const m of w.morphs) {
        const inf = m.morphTargetInfluences;
        if (inf) inf[0] = this.fold;
      }
    }

    // Tail: a cocky flick on each caw, fanned flat in flight.
    const tailTarget = cawing ? 0.15 + snap * 0.35 : flying ? 0.05 : -0.08;
    this.tail.rotation.z = ease(this.tail.rotation.z, tailTarget, 12, dt);
    this.tail.rotation.x = c.state === 'perch' ? Math.sin(this.time * 1.3) * 0.05 : 0;

    // Head: held level against the lean, thrown up on the caw, a cocky tilt at rest.
    const headTarget =
      -this.lean * 0.7 + (cawing ? 0.42 : 0) + (swoop ? -0.15 : 0) - this.down * 0.3;
    this.head.rotation.z = ease(this.head.rotation.z, headTarget, 10, dt);
    this.head.rotation.x =
      c.state === 'perch'
        ? Math.sin(this.time * 0.8) * 0.12
        : dazed || down
          ? Math.sin(this.time * 5) * 0.25
          : 0;
    this.jaw.rotation.z = cawing ? -snap * 0.55 : swoop ? -0.12 : 0;

    // Legs: planted on the perch, tucked back in flight.
    this.tuck = ease(this.tuck, flying || dazed ? 1 : 0, 8, dt);
    // Downed, the feet kick out in front.
    for (const l of this.legs)
      l.rotation.z = -1.35 * this.tuck * (1 - this.down) + 1.2 * this.down;

    // Expression: a mean squint at rest, wide on the caw, narrowed into the dive, dazed when hit.
    const blink = this.time % 3.4 < 0.12;
    const woozy = dazed || down;
    const lidOpen = blink
      ? 0.05
      : c.state === 'ko'
        ? 0.15
        : woozy
          ? 0.55
          : cawing
            ? 0.98
            : swoop
              ? 0.62
              : 0.8;
    const slant = woozy ? -0.3 : cawing ? 0.12 : swoop ? 0.42 : 0.36;
    const lowerOpen = woozy ? 0.85 : swoop ? 0.82 : cawing ? 1 : 0.88;
    for (const e of this.eyes) e.setLids(lidOpen, slant, lowerOpen);
    // Turned around, the far eye becomes the one we see: swing each eye's aim to match.
    const turned = this.yaw / Math.PI;
    for (const e of this.eyes) e.root.rotation.y = turned * REAIM;
    // The brow follows the lid: low and slanted to scowl, high on the caw, sagging when dazed.
    const browTilt = woozy ? 0.25 : cawing ? -0.1 : swoop ? -0.45 : -0.32;
    const browLift = woozy ? -0.004 : cawing ? 0.016 : swoop ? -0.006 : 0;
    for (const b of this.brows) {
      b.rotation.z = ease(b.rotation.z, browTilt, 12, dt);
      b.position.y = ease(b.position.y, 0.097 + browLift, 12, dt);
    }

    if (c.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of this.mats) setFlash(m, flashing);
  }
}
