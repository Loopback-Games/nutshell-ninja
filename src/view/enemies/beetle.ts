import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import type { Beetle } from '../../sim/enemies/beetle';
import { Rng } from '../../sim/rng';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';

const LEG_SIDES = [-1, 1] as const;
const LEG_X = [0.2, 0, -0.2] as const;

/** Parts the view animates. */
interface BeetleRig {
  root: Group;
  /** Tilts for the rear-up and flips for the on-its-back state. */
  pivot: Group;
  legs: Group[];
  antennae: Group[];
  materials: Array<MeshStandardMaterial | MeshPhysicalMaterial>;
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

/** A round, glossy cartoon beetle built from primitives, facing +X with its feet at y=0. */
export function makeBeetleMesh(rng: Rng): Object3D {
  const root = new Group();
  root.name = 'beetle';
  const pivot = new Group();
  pivot.position.y = 0.16;
  root.add(pivot);

  const shell = new MeshPhysicalMaterial({
    color: shade('#5b2f14', rng, 0.15),
    roughness: 0.38,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    iridescence: 0.3,
    iridescenceIOR: 1.4,
  });
  const belly = new MeshStandardMaterial({ color: shade('#8a5a34', rng, 0.1), roughness: 0.7 });
  const dark = new MeshStandardMaterial({ color: '#24170f', roughness: 0.55 });
  const white = new MeshStandardMaterial({ color: '#fbfaf3', roughness: 0.25 });
  const pupil = new MeshStandardMaterial({ color: '#0b0a0a', roughness: 0.2 });
  const glint = new MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.6,
  });

  // Carapace: upper dome, slightly squashed and long.
  const dome = new Mesh(new SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), shell);
  dome.scale.set(0.4, 0.3, 0.33);
  dome.position.y = 0.02;
  // Underside: shallower lower half.
  const under = new Mesh(
    new SphereGeometry(1, 28, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    belly,
  );
  under.scale.set(0.38, 0.12, 0.31);
  under.position.y = 0.02;
  // The seam between the wing covers.
  const seamArc = new Mesh(
    new TubeGeometry(
      new CatmullRomCurve3([
        new Vector3(0.24, 0.25, 0),
        new Vector3(0.05, 0.31, 0),
        new Vector3(-0.2, 0.272, 0),
        new Vector3(-0.38, 0.105, 0),
      ]),
      20,
      0.009,
      6,
    ),
    dark,
  );

  // Head and big eyes, at the front (+X).
  const head = new Mesh(new SphereGeometry(0.16, 24, 16), dark);
  head.scale.set(0.9, 0.85, 1);
  head.position.set(0.38, 0.06, 0);
  const eyes: Mesh[] = [];
  for (const side of LEG_SIDES) {
    const eye = new Mesh(new SphereGeometry(0.085, 20, 14), white);
    eye.position.set(0.47, 0.13, side * 0.075);
    const p = new Mesh(new SphereGeometry(0.045, 14, 10), pupil);
    p.position.set(0.07, -0.005, side * 0.012);
    const g = new Mesh(new SphereGeometry(0.014, 8, 6), glint);
    g.position.set(0.105, 0.02, side * 0.005 - 0.01);
    eye.add(p, g);
    eyes.push(eye);
  }

  // Antennae: curved tubes with ball tips, on pivots so they can bob.
  const antennae: Group[] = [];
  for (const side of LEG_SIDES) {
    const a = new Group();
    a.position.set(0.46, 0.17, side * 0.05);
    const tube = new Mesh(
      new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(0, 0, 0),
          new Vector3(0.06, 0.12, side * 0.04),
          new Vector3(0.16, 0.19, side * 0.09),
        ]),
        12,
        0.012,
        6,
      ),
      dark,
    );
    const tip = new Mesh(new SphereGeometry(0.03, 10, 8), dark);
    tip.position.set(0.16, 0.19, side * 0.09);
    a.add(tube, tip);
    antennae.push(a);
  }

  // Six legs on hip pivots; the walk cycle swings them.
  const legs: Group[] = [];
  const legGeo = new CylinderGeometry(0.022, 0.016, 0.2, 6);
  legGeo.translate(0, -0.1, 0);
  for (const side of LEG_SIDES) {
    for (const lx of LEG_X) {
      const hip = new Group();
      hip.position.set(lx, -0.01, side * 0.24);
      hip.rotation.x = side * 0.75;
      const leg = new Mesh(legGeo, dark);
      hip.add(leg);
      legs.push(hip);
    }
  }

  pivot.add(dome, under, seamArc, head, ...eyes, ...antennae, ...legs);
  root.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });
  rigs.set(root, {
    root,
    pivot,
    legs,
    antennae,
    materials: [shell, belly, dark],
    outlined: [dome, under, head, ...eyes],
  });
  return root;
}

/** Drives one beetle mesh from its sim state. */
export class BeetleView {
  readonly root: Object3D;
  private readonly rig: BeetleRig;
  private walk = 0;
  private time = 0;
  private flashFrames = 0;
  private tilt = 0;
  private roll = 0;
  private yaw = 0;
  private koScale = 1;

  constructor(seed: number, outlines = true) {
    this.root = makeBeetleMesh(new Rng(seed));
    const rig = rigs.get(this.root);
    if (!rig) throw new Error('beetle rig missing');
    this.rig = rig;
    stylizeTree(this.root, { rimStrength: 0.2, rimColor: new Color('#ffd9a8') });
    if (outlines) for (const m of rig.outlined) addOutline(m, 0.012);
  }

  /** White for three rendered frames. */
  flash(): void {
    this.flashFrames = 3;
  }

  update(b: Beetle, x: number, y: number, dt: number): void {
    this.time += dt;
    const r = this.rig;
    this.root.position.set(x, y, 0);
    const targetYaw = b.facing === 1 ? 0 : Math.PI;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 14);
    this.root.rotation.y = this.yaw;

    const speed = Math.abs(b.body.vx);
    this.walk += dt * (4 + speed * 9);
    const flipped = b.state === 'flipped';
    const rearing = b.state === 'rear';
    const tiltTarget = rearing
      ? 0.55 + Math.sin(this.time * 30) * 0.03
      : b.state === 'charge'
        ? -0.12
        : 0;
    this.tilt += (tiltTarget - this.tilt) * Math.min(1, dt * 10);
    this.roll += ((flipped ? Math.PI : 0) - this.roll) * Math.min(1, dt * 12);
    r.pivot.rotation.z = this.tilt;
    r.pivot.rotation.x = this.roll;
    r.pivot.position.y = 0.16 + (flipped ? 0.12 : 0) + (rearing ? 0.08 : 0);

    r.legs.forEach((leg, i) => {
      const phase = this.walk + (i % 2 === 0 ? 0 : Math.PI) + (i >= 3 ? Math.PI : 0);
      const amp = flipped ? 0.7 : speed > 0.1 ? 0.45 : rearing ? 0.25 : 0.06;
      const rate = flipped ? 3 : 1;
      leg.rotation.z = Math.sin(phase * rate) * amp;
    });
    r.antennae.forEach((a, i) => {
      a.rotation.z = Math.sin(this.time * 5 + i) * 0.12 + (rearing ? 0.3 : 0);
    });

    if (b.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of r.materials) setFlash(m, flashing);
  }
}

function setFlash(m: Material & { emissive: Color; emissiveIntensity: number }, on: boolean) {
  m.emissive.set(on ? '#ffffff' : '#000000');
  m.emissiveIntensity = on ? 1.2 : 0;
}
