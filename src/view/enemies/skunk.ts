import {
  BufferAttribute,
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Skunk } from '../../sim/boss/skunk';
import { contactShadow } from '../kit/shade';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { FX_LAYER } from '../post';
import { ease, setFlash } from './common';
import { taperTube, ToonEye } from './toon';

/** Temporary side-on rig, feet at the origin. Keep the spray separate from the model. */
export class SkunkView {
  readonly root = new Group();
  private readonly rig = new Group();
  private readonly tail = new Group();
  private readonly mist = new Group();
  private readonly paws: Mesh[] = [];
  private readonly eyes: ToonEye[] = [];
  private readonly shadow = contactShadow(0.85);
  private readonly fur = new MeshStandardMaterial({ color: '#262338' });
  private readonly stripe = new MeshStandardMaterial({ color: '#fff8df' });
  private flashTime = 0;

  constructor(outlines: boolean) {
    this.root.add(this.rig, this.mist, this.shadow);
    this.shadow.scale.set(2.63, 1, 1.22);
    this.shadow.position.y = 0.02;
    const cream = new MeshStandardMaterial({ color: '#fff8df' });
    const pink = new MeshStandardMaterial({ color: '#f48b91' });
    const scarf = new MeshStandardMaterial({ color: '#df233f' });
    const nose = new MeshStandardMaterial({ color: '#271428', roughness: 0.23 });
    const gold = new MeshStandardMaterial({ color: '#ffa42d', roughness: 0.36 });
    const sphere = new SphereGeometry(1, 24, 16);
    const oval = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      material = this.fur,
    ) => {
      const mesh = new Mesh(sphere, material);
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
    oval(1.1, 1.07, 0, 0.12, 0.09, 0.15, nose);
    oval(0.36, 1.55, 0, 0.27, 0.08, 0.127, cream).rotation.z = -0.31;
    for (const side of [-1, 1] as const) {
      oval(0.26, 1.46, side * 0.31, 0.18, 0.22, 0.13);
      oval(0.29, 1.47, side * 0.39, 0.105, 0.14, 0.06, pink);
      oval(0.31, 0.83, side * 0.464, 0.093, 0.095, 0.046, gold);
      oval(0.78, 1, side * 0.266, 0.24, 0.134, 0.122, cream).rotation.z = -0.29;
      const eye = new ToonEye({
        radius: 0.153,
        iris: '#3bbba4',
        irisSize: 0.88,
        pupil: 0.62,
        lid: this.fur,
      });
      eye.root.position.set(0.78, 1.205, side * 0.32);
      this.eyes.push(eye);
      this.rig.add(eye.root);
      oval(0.7, 1.37, side * 0.347, 0.18, 0.044, 0.06, cream).rotation.z = -0.38;
      for (const x of [-0.57, 0.39]) {
        oval(x - 0.04, 0.34, side * 0.29, 0.174, 0.243, 0.17);
        this.paws.push(oval(x, 0.133, side * 0.29, 0.231, 0.135, 0.181, nose));
      }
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
    stylizeTree(this.rig, { rimStrength: 0.2 });
    if (outlines) for (const part of [body, head, tail]) addOutline(part, 0.019);
    // Feather the edges so overlapping wisps build up into a continuous plume.
    const puff = new PlaneGeometry(2, 2, 16, 16);
    const pos = puff.getAttribute('position');
    const colors = new BufferAttribute(new Float32Array(pos.count * 4), 4);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i);
      const r2 = x * x + y * y;
      const density = Math.max(0, 1 - r2);
      const light = 0.5 + 0.5 * y;
      colors.setXYZW(
        i,
        0.12 + 0.84 * light,
        0.46 + 0.78 * light,
        0.04 + 0.09 * density,
        density ** 1.4,
      );
    }
    puff.setAttribute('color', colors);
    const gas = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    for (let i = 0; i < 23; i++) {
      const cloud = new Mesh(puff, gas);
      cloud.layers.set(FX_LAYER);
      this.mist.add(cloud);
    }
  }

  flash(): void {
    this.flashTime = 0.1;
  }

  update(a: Skunk, x: number, y: number, dt: number): void {
    // Leave the play plane in front of the wide plume during a crossover.
    this.root.position.set(x, y, -0.72);
    this.shadow.visible = a.body.grounded;
    this.rig.rotation.y = a.facing === 1 ? -0.2 : Math.PI + 0.2;
    const t = a.stateTicks;
    const tell = a.state === 'tailUp';
    const ko = a.state === 'ko';
    const crouch = a.state === 'crouch' || a.state === 'stagger';
    this.rig.scale.y = ease(
      this.rig.scale.y,
      ko ? 0.36 : crouch ? 0.68 : 1 + 0.025 * Math.sin(t * 0.09),
      22,
      dt,
    );
    for (const eye of this.eyes) {
      eye.track(a.facing);
      eye.setLids(
        ko || a.state === 'stagger' ? 0 : crouch ? 0.56 : tell ? 0.95 : 0.79,
        tell ? 0.22 : 0.41,
      );
    }
    this.tail.rotation.z = tell
      ? 0.14 * Math.sin(t * 0.5)
      : a.state === 'spray'
        ? -0.28
        : 0.66 + 0.1 * Math.sin(t * 0.08);
    this.paws.forEach((paw, i) => {
      const stride =
        a.state === 'approach' ? Math.sin(t * 0.24) * (i === 0 || i === 3 ? 1 : -1) : 0;
      paw.position.y = 0.133 + Math.max(0, stride) * 0.14;
      paw.position.x = (i % 2 ? 0.39 : -0.57) + 0.13 * stride;
      paw.rotation.z = a.state === 'pounce' ? 0.8 : stride * 0.45;
    });
    this.mist.visible = a.sprayLength > 0;
    if (this.mist.visible) {
      this.mist.children.forEach((puff, i) => {
        const u = (i + 0.5) / this.mist.children.length;
        const phase = i * 1.78 - t * 0.26;
        puff.position.set(
          -a.facing * u * a.sprayLength,
          0.62 + 0.16 * Math.sin(phase),
          0.08 + 0.04 * Math.cos(phase),
        );
        puff.scale.set(
          Math.min(0.73, a.sprayLength / 5),
          0.39 + 0.33 * u + 0.13 * Math.cos(phase * 0.7),
          1,
        );
      });
    }
    this.flashTime = Math.max(0, this.flashTime - dt);
    setFlash(this.fur, this.flashTime > 0);
    this.stripe.color.set(tell ? '#abff31' : '#fff8df');
    setFlash(this.stripe, this.flashTime > 0, '#aaff28', tell ? 0.7 : 0);
  }
}
