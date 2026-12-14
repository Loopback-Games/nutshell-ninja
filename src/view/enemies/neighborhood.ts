import {
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { AlleyCat, Pigeon, Raccoon } from '../../sim/enemies/neighborhood';
import { contactShadow } from '../kit/shade';
import { mergeParts, paint } from '../kit/shared';
import { applyStylized } from '../materials';
import { addOutline } from '../outline';
import { ease, setFlash } from './common';
import { paint as tint, shared, taperTube, ToonEye } from './toon';

type Neighbor = AlleyCat | Pigeon | Raccoon;
const sides = [-1, 1] as const;
const ink = '#241c30';
const cream = '#fff2cd';
const ginger = '#ed7325';
const stripe = '#994322';
const silver = '#928999';

function oval(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: string,
  angle = 0,
) {
  return paint(
    new SphereGeometry(1, 20, 14).scale(w, h, d).rotateZ(angle).translate(x, y, z),
    c,
  );
}

function head(kind: Neighbor['kind']) {
  if (kind === 'pigeon')
    return mergeParts([
      oval(0, 0, 0, 0.2, 0.19, 0.18, '#556184'),
      oval(0.18, -0.04, 0, 0.14, 0.054, 0.066, '#ed7741', -0.16),
      oval(0.17, 0.005, 0, 0.056, 0.037, 0.07, cream),
      oval(-0.08, 0.17, 0, 0.115, 0.035, 0.05, '#48507d', -0.45),
    ]);
  const cat = kind === 'cat';
  const coat = cat ? ginger : silver;
  const parts = [
    oval(0, 0, 0, 0.31, 0.285, 0.31, coat),
    oval(0.08, -0.11, 0, 0.24, 0.15, 0.3, cream),
    oval(0.32, -0.045, 0, cat ? 0.048 : 0.078, 0.047, 0.065, cat ? '#9e423e' : ink),
  ];
  for (const s of sides) {
    if (cat) {
      for (const inner of [false, true]) {
        const r = inner ? 0.09 : 0.15;
        parts.push(
          paint(
            new ConeGeometry(r, inner ? 0.21 : 0.32, 12)
              .scale(0.68, 1, 1)
              .rotateX(s * 0.35)
              .translate(inner ? 0.018 : -0.06, 0.29, s * 0.215),
            inner ? '#ff9782' : ginger,
          ),
        );
      }
      for (let i = 0; i < 3; i++)
        parts.push(oval(-0.09 + i * 0.075, 0.23, s * 0.106, 0.025, 0.062, 0.045, stripe, 0.2));
    } else {
      parts.push(
        oval(-0.105, 0.204, s * 0.224, 0.125, 0.148, 0.107, cream),
        oval(-0.056, 0.21, s * 0.24, 0.101, 0.121, 0.095, ink),
        oval(0.103, 0.02, s * 0.211, 0.224, 0.136, 0.13, ink, -0.12),
        oval(0.126, 0.136, s * 0.214, 0.162, 0.049, 0.081, cream, -0.33),
      );
    }
    parts.push(oval(0.24, -0.1, s * 0.078, 0.104, 0.079, 0.125, cream));
    for (const sign of [-1, 1])
      parts.push(oval(0.275, -0.086 + sign * 0.032, s * 0.28, 0.007, 0.008, 0.16, ink));
  }
  return mergeParts(parts);
}

function body(kind: Neighbor['kind']) {
  if (kind === 'pigeon')
    return mergeParts([
      oval(-0.08, 0.27, 0, 0.32, 0.23, 0.208, '#a4b7d2', 0.21),
      oval(0.094, 0.38, 0, 0.19, 0.205, 0.185, '#19898d'),
      oval(0.1, 0.433, 0, 0.171, 0.164, 0.181, '#654a95'),
      oval(-0.389, 0.236, 0, 0.214, 0.052, 0.119, '#333755', -0.13),
      ...sides.map((s) => oval(0.034, 0.05, s * 0.086, 0.124, 0.045, 0.04, '#e56849')),
    ]);
  const cat = kind === 'cat';
  const h = cat ? 0.25 : 0.38;
  const parts = [
    oval(-0.08, h + 0.1, 0, cat ? 0.448 : 0.31, h, 0.244, cat ? ginger : silver),
    oval(0.055, h + 0.045, 0, cat ? 0.3 : 0.226, h * 0.85, 0.232, cream),
    oval(cat ? 0.23 : 0.11, h + 0.1, 0, 0.14, 0.081, 0.259, cat ? '#00949c' : '#c12c40', -0.43),
    oval(cat ? 0.365 : 0.259, h + 0.035, 0, 0.065, 0.064, 0.065, '#ffb122'),
  ];
  for (const s of sides) {
    for (const x of cat ? [-0.31, 0.212] : [-0.13]) {
      parts.push(
        oval(x, 0.172, s * 0.144, 0.095, 0.164, 0.087, cat ? ginger : ink),
        oval(x + 0.025, 0.072, s * 0.144, 0.127, 0.073, 0.092, cat ? cream : ink),
      );
    }
    if (cat)
      for (let i = 0; i < 3; i++)
        parts.push(oval(-0.33 + i * 0.132, 0.46, s * 0.148, 0.044, 0.113, 0.068, stripe, 0.25));
  }
  return mergeParts(parts);
}

function tail(cat: boolean) {
  const path = new CatmullRomCurve3(
    cat
      ? [
          new Vector3(),
          new Vector3(-0.25, 0.13, 0),
          new Vector3(-0.31, 0.51, 0),
          new Vector3(-0.17, 0.59, 0),
          new Vector3(-0.11, 0.52, 0),
        ]
      : [
          new Vector3(),
          new Vector3(-0.31, -0.08, 0),
          new Vector3(-0.63, 0.01, 0),
          new Vector3(-0.83, 0.28, 0),
        ],
  );
  const tube = taperTube(
    path,
    (t) => (cat ? 0.07 : 0.161) * Math.min(1, Math.sqrt(12 * (1 - t))),
    { tubular: 42, radial: 14 },
  );
  return tint(tube, (p, c) => {
    if (cat) c.set(p.y > 0.44 ? cream : Math.sin(p.y * 31) > 0.3 ? stripe : ginger);
    else c.set(Math.cos(22 * p.x) > 0 ? ink : silver);
  });
}

function wing() {
  const parts = [oval(-0.1, 0, 0, 0.22, 0.075, 0.138, '#828eb6')];
  for (let i = 0; i < 6; i++)
    parts.push(
      oval(
        -0.235 + i * 0.045,
        0,
        0.15,
        0.065,
        0.04,
        0.26 - i * 0.017,
        i < 2 ? '#343758' : '#65739b',
      ),
    );
  return mergeParts(parts);
}

const fruit = new MeshStandardMaterial({
  color: '#ff5116',
  emissive: '#ad2904',
  emissiveIntensity: 0.35,
  roughness: 0.42,
});
const calyx = new MeshStandardMaterial({ color: '#6a9729' });
export function persimmon() {
  const root = new Mesh(
    shared('persimmon', () => new SphereGeometry(0.155, 16, 12).scale(1, 0.9, 1)),
    fruit,
  );
  root.add(
    new Mesh(
      shared('calyx', () => new ConeGeometry(0.084, 0.087, 5).translate(0, 0.15, 0)),
      calyx,
    ),
  );
  return root;
}

/** The eyes track Hazel while the silhouette signals the next move. */
export class NeighborView {
  readonly root = new Group();
  private readonly rig = new Group();
  private readonly face: Mesh;
  private readonly eyes: ToonEye[] = [];
  private readonly shadow = contactShadow();
  private readonly appendages: Mesh[] = [];
  private readonly tail: Mesh | null;
  private readonly snack: Mesh | null;
  private readonly coat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  private flashLeft = 0;
  private time = 0;

  constructor(kind: Neighbor['kind'], outlines: boolean) {
    const bird = kind === 'pigeon';
    const cat = kind === 'cat';
    this.root.add(this.rig, this.shadow);
    this.shadow.scale.set(bird ? 0.72 : 1.3, 1, 0.64);
    this.shadow.position.y = 0.036;
    applyStylized(this.coat, { rimStrength: 0.24, rimColor: new Color('#ffddaf') });
    const part = (name: string, generate: () => BufferGeometry) => {
      const obj = new Mesh(shared(kind + name, generate), this.coat);
      obj.castShadow = true;
      this.rig.add(obj);
      return obj;
    };
    const torso = part('body', () => body(kind));
    this.face = part('head', () => head(kind));
    this.face.position.set(bird ? 0.15 : cat ? 0.32 : 0.18, bird ? 0.56 : cat ? 0.61 : 0.8, 0);
    this.tail = bird ? null : part('tail', () => tail(cat));
    this.tail?.position.set(cat ? -0.416 : -0.24, 0.36, 0);
    this.snack = kind === 'raccoon' ? persimmon() : null;
    if (this.snack) this.rig.add(this.snack);
    for (const side of sides) {
      const eye = new ToonEye({
        radius: bird ? 0.086 : 0.121,
        iris: cat ? '#39ac86' : '#cf6c1f',
        irisSize: 0.8,
        pupil: 0.6,
        lid: new MeshStandardMaterial({ color: cat ? stripe : ink }),
      });
      eye.root.position.set(
        bird ? 0.09 : 0.192,
        bird ? 0.032 : 0.04,
        side * (bird ? 0.133 : cat ? 0.207 : 0.249),
      );
      this.eyes.push(eye);
      this.face.add(eye.root);
      if (bird) {
        const fin = part('wing', wing);
        fin.position.set(0, 0.31, side * 0.15);
        fin.scale.z = side;
        this.appendages.push(fin);
      } else if (!cat) {
        const arm = part('arm', () => oval(0.118, -0.06, 0, 0.18, 0.083, 0.085, ink, -0.47));
        arm.position.set(0.1, 0.505, side * 0.189);
        this.appendages.push(arm);
      }
    }
    if (outlines) for (const m of [torso, this.face, this.tail]) if (m) addOutline(m, 0.012);
  }

  flash() {
    this.flashLeft = 0.1;
  }

  update(a: Neighbor, x: number, y: number, dt: number) {
    this.time += dt;
    this.flashLeft = Math.max(0, this.flashLeft - dt);
    setFlash(this.coat, this.flashLeft > 0);
    const t = this.time;
    const low = a.state === 'crouch' || a.state === 'rummage';
    const down = a.state === 'ko' || a.stunned > 0;
    const dive = a.state === 'dive' || a.state === 'pounce';
    // Keep Hazel visible when a pounce or dive crosses her silhouette.
    this.root.position.set(x, y, -0.44);
    this.shadow.visible = a.body.grounded || a.state === 'perch';
    this.rig.rotation.y = a.facing === 1 ? -0.26 : Math.PI + 0.26;
    this.rig.scale.y = ease(
      this.rig.scale.y,
      down ? 0.38 : low ? 0.78 : 1 + 0.034 * Math.sin(5 * t),
      19,
      dt,
    );
    this.rig.rotation.z = ease(
      this.rig.rotation.z,
      dive ? Math.atan2(a.body.vy, Math.abs(a.body.vx)) * 0.42 : 0,
      19,
      dt,
    );
    this.face.scale.y = 1 / Math.sqrt(this.rig.scale.y);
    this.face.rotation.z = down ? -0.5 : low ? 0.12 : 0.06 * Math.sin(6 * t);
    if (this.tail)
      this.tail.rotation.z = dive
        ? 0.82
        : low
          ? 0.35 * Math.sin(30 * t)
          : 0.16 * Math.sin(4 * t);
    for (const eye of this.eyes) {
      eye.track(a.facing);
      eye.setLids(down || t % 3.1 > 3.01 ? 0 : low ? 0.55 : 0.79, low ? 0.46 : 0.24);
    }
    const raise = a.state === 'aim' ? Math.min(1, a.stateTicks / 26) : 0;
    this.snack?.position.set(0.37, 0.425 + 0.64 * raise, 0.02);
    if (this.snack) this.snack.visible = a.state === 'aim' || a.state === 'watch';
    this.appendages.forEach((limb, i) => {
      if (a.kind === 'pigeon') {
        const flap = a.state === 'flutter' || a.state === 'return';
        limb.rotation.x = (i ? 1 : -1) * (flap ? 1.15 * Math.sin(t * 39) : dive ? -0.38 : 1.28);
      } else limb.rotation.z = raise * 1.65;
    });
  }
}
