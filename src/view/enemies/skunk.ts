import {
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Skunk } from '../../sim/boss/skunk';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { FX_LAYER } from '../post';
import { makeEye, setFlash } from './common';
import { taperTube } from './toon';

/** Temporary side-on rig, feet at the origin. Keep the spray separate from the model. */
export class SkunkView {
  readonly root = new Group();
  private readonly rig = new Group();
  private readonly tail = new Group();
  private readonly mist = new Group();
  private readonly paws: Mesh[] = [];
  private readonly fur = new MeshStandardMaterial({ color: '#262338' });
  private readonly stripe = new MeshStandardMaterial({ color: '#fff8df' });
  private flashTime = 0;

  constructor(outlines: boolean) {
    this.root.add(this.rig, this.mist);
    const cream = new MeshStandardMaterial({ color: '#fff8df' });
    const pink = new MeshStandardMaterial({ color: '#f48b91' });
    const scarf = new MeshStandardMaterial({ color: '#ec442a' });
    const oval = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      material = this.fur,
    ) => {
      const mesh = new Mesh(new SphereGeometry(1, 18, 12), material);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.castShadow = true;
      this.rig.add(mesh);
      return mesh;
    };
    const body = oval(-0.15, 0.62, 0, 0.77, 0.52, 0.5);
    oval(-0.2, 1.03, 0, 0.62, 0.15, 0.3, cream);
    oval(0.36, 0.86, 0, 0.4, 0.17, 0.49, scarf).rotation.z = -0.45;
    const head = oval(0.53, 1.11, 0, 0.5, 0.46, 0.46);
    oval(0.66, 1.43, 0, 0.34, 0.15, 0.14, cream).rotation.z = -0.5;
    oval(0.87, 0.99, 0, 0.29, 0.17, 0.33, cream);
    oval(1.1, 1.07, 0, 0.12, 0.09, 0.15);
    for (const side of [-1, 1] as const) {
      oval(0.26, 1.46, side * 0.31, 0.18, 0.22, 0.13);
      oval(0.29, 1.47, side * 0.39, 0.105, 0.14, 0.06, pink);
      const eye = makeEye(0.15, side);
      eye.position.set(0.78, 1.2, side * 0.3);
      this.rig.add(eye);
      oval(0.76, 1.34, side * 0.36, 0.18, 0.045, 0.06).rotation.z = -0.38;
      for (const x of [-0.57, 0.39])
        this.paws.push(oval(x, 0.19, side * 0.29, 0.2, 0.19, 0.17));
    }
    this.rig.add(this.tail);
    this.tail.position.set(-0.63, 0.66, 0);
    const plume = new CatmullRomCurve3([
      new Vector3(),
      new Vector3(-0.6, 0.3, 0),
      new Vector3(-0.94, 1, 0),
      new Vector3(-0.68, 1.58, 0),
      new Vector3(-0.12, 1.72, 0),
    ]);
    const tail = new Mesh(
      taperTube(plume, (t) => 0.06 + 0.4 * Math.sin(Math.PI * t) ** 0.6),
      this.fur,
    );
    this.tail.add(tail);
    for (const side of [-1, 1]) {
      const stripe = new CatmullRomCurve3(
        plume.points.map(
          (p, i) => new Vector3(p.x, p.y, side * (0.06 + Math.sin((i * Math.PI) / 4) * 0.33)),
        ),
      );
      this.tail.add(
        new Mesh(
          taperTube(stripe, (t) => 0.04 + 0.15 * Math.sin(Math.PI * t)),
          this.stripe,
        ),
      );
    }
    stylizeTree(this.rig);
    if (outlines) for (const part of [body, head, tail]) addOutline(part, 0.019);
    const puff = new SphereGeometry(1, 12, 8);
    const gas = new MeshBasicMaterial({
      color: '#bbef48',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    for (let i = 0; i < 14; i++) {
      const cloud = new Mesh(puff, gas);
      cloud.layers.set(FX_LAYER);
      this.mist.add(cloud);
    }
  }

  flash(): void {
    this.flashTime = 0.1;
  }

  update(a: Skunk, x: number, y: number, dt: number): void {
    this.root.position.set(x, y, 0);
    this.rig.rotation.y = a.facing === 1 ? -0.2 : Math.PI + 0.2;
    const t = a.stateTicks;
    const tell = a.state === 'tailUp';
    const ko = a.state === 'ko';
    const crouch = a.state === 'crouch' || a.state === 'stagger';
    this.rig.scale.y = ko ? 0.36 : crouch ? 0.64 : 1 + 0.025 * Math.sin(t * 0.09);
    this.tail.rotation.z = tell
      ? 0.14 * Math.sin(t * 0.5)
      : a.state === 'spray'
        ? -0.28
        : 0.66 + 0.1 * Math.sin(t * 0.08);
    this.paws.forEach((paw, i) => {
      const stride =
        a.state === 'approach' ? Math.sin(t * 0.24) * (i === 0 || i === 3 ? 1 : -1) : 0;
      paw.position.y = 0.19 + Math.max(0, stride) * 0.14;
      paw.rotation.z = a.state === 'pounce' ? 0.8 : stride * 0.45;
    });
    this.mist.visible = a.sprayLength > 0;
    if (this.mist.visible) {
      this.mist.children.forEach((puff, i) => {
        const u = (i + 0.5) / this.mist.children.length;
        puff.position.set(
          -a.facing * u * a.sprayLength,
          0.62 + 0.16 * Math.sin(i * 2 + t * 0.27),
          -0.48 + 0.12 * Math.cos(i * 3),
        );
        puff.scale.set(Math.min(0.52, a.sprayLength / 5), 0.25 + 0.32 * u, 0.36);
      });
    }
    this.flashTime = Math.max(0, this.flashTime - dt);
    setFlash(this.fur, this.flashTime > 0);
    this.stripe.color.set(tell ? '#abff31' : '#fff8df');
    setFlash(this.stripe, this.flashTime > 0, '#aaff28', tell ? 0.7 : 0);
  }
}
