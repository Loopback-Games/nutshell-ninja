import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import type { Crow } from '../../sim/enemies/crow';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { ease, makeEye, setFlash } from './common';

/** A plump glossy crow with a big beak, a head tuft and flapping wings. Faces +X. */
export class CrowView {
  readonly root = new Group();
  private readonly pivot = new Group();
  private readonly head = new Group();
  private readonly jaw = new Group();
  private readonly wings: Group[] = [];
  private readonly mats: Array<MeshStandardMaterial | MeshPhysicalMaterial>;
  private time = 0;
  private yaw = 0;
  private pitch = 0;
  private fold = 1;
  private flashFrames = 0;
  private koScale = 1;

  constructor(outlines = true) {
    const feather = new MeshPhysicalMaterial({
      color: '#1f2638',
      roughness: 0.42,
      clearcoat: 0.8,
      clearcoatRoughness: 0.25,
      sheen: 0.6,
      sheenColor: new Color('#5a7bd6'),
      iridescence: 0.4,
    });
    const wingMat = new MeshPhysicalMaterial({
      color: '#18202f',
      roughness: 0.5,
      sheen: 0.5,
      sheenColor: new Color('#4b6fcf'),
    });
    const beakMat = new MeshStandardMaterial({ color: '#3f3c3a', roughness: 0.35 });
    const legMat = new MeshStandardMaterial({ color: '#2c2826', roughness: 0.6 });
    this.mats = [feather, wingMat, beakMat];

    this.root.add(this.pivot);
    this.pivot.position.y = 0.24;

    const body = new Mesh(new SphereGeometry(0.2, 28, 18), feather);
    body.scale.set(1.25, 0.95, 0.9);
    const belly = new Mesh(new SphereGeometry(0.16, 20, 14), feather);
    belly.position.set(0.06, -0.05, 0);

    this.head.position.set(0.22, 0.15, 0);
    const skull = new Mesh(new SphereGeometry(0.14, 24, 16), feather);
    const beakTop = new Mesh(new ConeGeometry(0.06, 0.24, 12), beakMat);
    beakTop.rotation.z = -Math.PI / 2;
    beakTop.scale.set(1, 1, 0.8);
    beakTop.position.set(0.21, 0.0, 0);
    this.jaw.position.set(0.1, -0.03, 0);
    const beakBottom = new Mesh(new ConeGeometry(0.04, 0.17, 10), beakMat);
    beakBottom.rotation.z = -Math.PI / 2;
    beakBottom.position.set(0.08, 0, 0);
    this.jaw.add(beakBottom);
    const eyes = ([-1, 1] as const).map((side) => {
      const e = makeEye(0.055, side);
      e.position.set(0.08, 0.05, side * 0.085);
      return e;
    });
    const tuft = [0, 1, 2].map((i) => {
      const t = new Mesh(new ConeGeometry(0.025, 0.12, 6), feather);
      t.position.set(-0.03 - i * 0.03, 0.15, (i - 1) * 0.02);
      t.rotation.z = 0.5 + i * 0.25;
      return t;
    });
    this.head.add(skull, beakTop, this.jaw, ...eyes, ...tuft);

    // Tail fan.
    const tail = [-1, 0, 1].map((i) => {
      const f = new Mesh(new BoxGeometry(0.2, 0.02, 0.07), wingMat);
      f.position.set(-0.32, 0.04, i * 0.05);
      f.rotation.y = i * 0.25;
      f.rotation.z = 0.25;
      return f;
    });

    // Wings: shoulder pivots so they can fold along the body or beat.
    for (const side of [-1, 1] as const) {
      const shoulder = new Group();
      shoulder.position.set(0.03, 0.07, side * 0.15);
      const wing = new Mesh(new SphereGeometry(1, 18, 10), wingMat);
      wing.scale.set(0.24, 0.03, 0.14);
      wing.position.set(-0.05, 0, side * 0.12);
      const tip = new Mesh(new SphereGeometry(1, 14, 8), wingMat);
      tip.scale.set(0.2, 0.022, 0.1);
      tip.position.set(-0.14, 0, side * 0.3);
      shoulder.add(wing, tip);
      shoulder.userData.side = side;
      this.wings.push(shoulder);
    }

    const legs = ([-1, 1] as const).map((side) => {
      const l = new Mesh(new CylinderGeometry(0.012, 0.012, 0.16, 5), legMat);
      l.position.set(0.02, -0.17, side * 0.06);
      return l;
    });

    this.pivot.add(body, belly, this.head, ...tail, ...this.wings, ...legs);
    this.root.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = true;
    });
    stylizeTree(this.root, { rimStrength: 0.45, rimColor: new Color('#bcd2ff') });
    if (outlines) for (const m of [body, skull, beakTop, ...eyes]) addOutline(m, 0.01);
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
    const down = c.state === 'grounded' || c.state === 'ko';
    // Pitch along the flight path; nose-down tumble when knocked out of the sky.
    const v = c.body;
    const pitchTarget = flying
      ? Math.atan2(v.vy, Math.abs(v.vx) + 1e-3) * 0.8
      : down
        ? -0.3 + Math.sin(this.time * 7) * 0.12
        : 0;
    this.pitch = ease(this.pitch, pitchTarget, 8, dt);
    this.pivot.rotation.z = this.pitch;
    this.pivot.rotation.x = down ? 1.1 : 0;

    // Wings: tucked when perched, beating in flight, swept back in the dive.
    this.fold = ease(this.fold, flying || c.stunned > 0 || c.confused > 0 ? 0 : 1, 10, dt);
    const rate = c.state === 'swoop' ? 9 : 14;
    const sweep = c.state === 'swoop' ? 0.6 : 0;
    for (const w of this.wings) {
      const side = Number(w.userData.side);
      const beat = Math.sin(this.time * rate) * 0.9 * (1 - this.fold);
      w.rotation.x = side * (beat + this.fold * 0.15);
      w.rotation.y = side * (sweep + this.fold * 0.5);
    }

    // Caw: head up, beak snapping.
    const cawing = c.state === 'caw';
    this.head.rotation.z = ease(this.head.rotation.z, cawing ? 0.35 : 0, 10, dt);
    this.jaw.rotation.z = cawing ? -Math.abs(Math.sin(this.time * 10)) * 0.5 : 0;
    // A small bob on the perch.
    this.pivot.position.y = 0.24 + (c.state === 'perch' ? Math.sin(this.time * 2.5) * 0.01 : 0);

    if (c.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of this.mats) setFlash(m, flashing);
  }
}
