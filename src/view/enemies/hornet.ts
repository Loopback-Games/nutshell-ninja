import {
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShapeGeometry,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Hornet } from '../../sim/enemies/hornet';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { FX_LAYER } from '../post';
import { ease, makeEye, setFlash } from './common';

/** Drawn a bit larger than its hitbox so it reads at gameplay distance. */
const DRAW_SCALE = 1.25;
const YELLOW = '#f6c425';
const BLACK = '#2a2119';

function wingShape(len: number, width: number): Shape {
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(len * 0.3, width, len * 0.9, width * 0.9, len, width * 0.15);
  s.bezierCurveTo(len * 0.9, -width * 0.4, len * 0.3, -width * 0.35, 0, 0);
  return s;
}

/** A round, banded cartoon hornet with big eyes and flickering glassy wings. Faces +X. */
export class HornetView {
  readonly root = new Group();
  private readonly pivot = new Group();
  private readonly abdomen = new Group();
  private readonly wings: Mesh[] = [];
  private readonly legs: Group[] = [];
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
    const yellow = new MeshStandardMaterial({ color: YELLOW, roughness: 0.45 });
    const black = new MeshStandardMaterial({ color: BLACK, roughness: 0.6 });
    // The tail segment glows orange as the shot winds up.
    this.glowMat = new MeshStandardMaterial({ color: YELLOW, roughness: 0.4 });
    this.bodyMats = [yellow, black];
    this.wingMat = new MeshPhysicalMaterial({
      color: '#dff2ff',
      roughness: 0.15,
      transmission: 0,
      transparent: true,
      opacity: 0.38,
      side: DoubleSide,
      depthWrite: false,
      iridescence: 0.6,
    });

    this.root.add(this.pivot);
    this.pivot.position.y = 0.26;

    const thorax = new Mesh(new SphereGeometry(0.12, 24, 16), black);
    thorax.scale.set(1.1, 1, 1);
    const head = new Mesh(new SphereGeometry(0.115, 24, 16), yellow);
    head.position.set(0.17, 0.05, 0);
    const eyes = ([-1, 1] as const).map((side) => {
      const e = makeEye(0.075, side);
      e.position.set(0.24, 0.1, side * 0.065);
      return e;
    });
    const mandible = new Mesh(new SphereGeometry(0.04, 10, 8), black);
    mandible.position.set(0.27, -0.01, 0);

    // Abdomen: banded segments tapering back to the stinger.
    this.abdomen.position.set(-0.08, -0.03, 0);
    this.abdomen.rotation.z = 0.35;
    const segs = [0.13, 0.14, 0.125, 0.095, 0.06];
    const outlined: Mesh[] = [thorax, head, ...eyes];
    segs.forEach((r, i) => {
      const last = i === segs.length - 1;
      const mat = last ? this.glowMat : i % 2 === 0 ? yellow : black;
      const seg = new Mesh(new SphereGeometry(r, 22, 14), mat);
      seg.scale.set(0.8, 1, 1);
      seg.position.x = -0.07 - i * 0.085;
      this.abdomen.add(seg);
      if (i === 1) outlined.push(seg);
    });
    const stinger = new Mesh(new ConeGeometry(0.025, 0.1, 8), black);
    stinger.rotation.z = Math.PI / 2;
    stinger.position.x = -0.5;
    this.abdomen.add(stinger);

    // Antennae.
    const antennae = ([-1, 1] as const).map((side) => {
      const t = new Mesh(
        new TubeGeometry(
          new CatmullRomCurve3([
            new Vector3(0.22, 0.12, side * 0.03),
            new Vector3(0.28, 0.24, side * 0.06),
            new Vector3(0.36, 0.27, side * 0.08),
          ]),
          10,
          0.01,
          5,
        ),
        black,
      );
      return t;
    });

    // Wings: two pairs on the thorax, glassy and flickering.
    for (const side of [-1, 1] as const) {
      for (const [len, w, tilt] of [
        [0.34, 0.12, 0.25],
        [0.24, 0.09, -0.15],
      ] as const) {
        const wing = new Mesh(new ShapeGeometry(wingShape(len, w), 12), this.wingMat);
        wing.rotation.order = 'YXZ';
        wing.rotation.y = Math.PI / 2 + side * 0.35;
        wing.rotation.z = tilt;
        wing.position.set(-0.02, 0.1, side * 0.04);
        wing.userData.side = side;
        wing.layers.set(FX_LAYER);
        this.wings.push(wing);
      }
    }

    // Six dangling legs.
    const legGeo = new CylinderGeometry(0.012, 0.009, 0.14, 5);
    legGeo.translate(0, -0.07, 0);
    for (const side of [-1, 1] as const) {
      for (const lx of [0.06, 0, -0.06]) {
        const hip = new Group();
        hip.position.set(lx, -0.08, side * 0.06);
        hip.rotation.x = side * 0.4;
        hip.rotation.z = 0.3;
        hip.add(new Mesh(legGeo, black));
        this.legs.push(hip);
      }
    }

    this.pivot.add(
      thorax,
      head,
      ...eyes,
      mandible,
      this.abdomen,
      ...antennae,
      ...this.wings,
      ...this.legs,
    );
    this.root.traverse((o) => {
      if (o instanceof Mesh && o.material !== this.wingMat) o.castShadow = true;
    });
    stylizeTree(this.root, { rimStrength: 0.3, rimColor: new Color('#fff1c8') });
    if (outlines) for (const m of outlined) addOutline(m, 0.01);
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
    // Lean into horizontal motion; curl the abdomen forward while aiming.
    const tilt = -h.body.vx * h.facing * 0.06 - 0.3 * this.droop;
    this.pivot.rotation.z = ease(this.pivot.rotation.z, tilt, 8, dt);
    const curl = h.state === 'windup' ? 0.35 + 0.9 * h.charge : 0.35;
    this.abdomen.rotation.z = ease(this.abdomen.rotation.z, curl, 10, dt);
    this.abdomen.rotation.x = Math.sin(this.time * 9) * 0.06;
    // Winded after a shot: nose drooping, a tired sway, the wings laboring.
    const tired = h.state === 'tired';
    this.droop = ease(this.droop, tired ? 1 : 0, 6, dt);
    this.pivot.rotation.x = dazed
      ? Math.sin(this.time * 6) * 0.35
      : Math.sin(this.time * 3.2) * 0.12 * this.droop;

    // Wings beat fast enough to blur: alternate between two sweeps and flicker the alpha.
    this.wingPhase += dt * (95 - 55 * this.droop);
    const beat = Math.sin(this.wingPhase);
    for (const w of this.wings) {
      const side = Number(w.userData.side);
      w.rotation.x = side * (0.25 + beat * 0.55);
    }
    this.wingMat.opacity = 0.28 + 0.14 * Math.abs(beat);
    this.legs.forEach((l, i) => (l.rotation.z = 0.3 + Math.sin(this.time * 4 + i) * 0.1));

    if (h.state === 'ko') this.koScale = Math.max(0, this.koScale - dt * 2.2);
    this.root.scale.setScalar(this.koScale * DRAW_SCALE);

    const flashing = this.flashFrames > 0;
    if (flashing) this.flashFrames--;
    for (const m of this.bodyMats) setFlash(m, flashing);
    setFlash(this.glowMat, flashing, '#ff7a18', h.charge * 2.2);
  }
}
