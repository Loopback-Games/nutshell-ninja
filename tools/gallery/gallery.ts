/**
 * Dev-only enemy lineup under the game's lighting and post stack: `vite` then open
 * /tools/gallery/?enemy=hornet&state=hover&angle=0&zoom=1. Never part of the build.
 * `?pickup=<kind>` shows a level pickup and `?bomb=<kind>` a thrown bomb instead.
 */
import {
  Box3,
  Color,
  Mesh,
  Vector3,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { Beetle } from '../../src/sim/enemies/beetle';
import { Crow } from '../../src/sim/enemies/crow';
import { Hornet } from '../../src/sim/enemies/hornet';
import { BeetleView } from '../../src/view/enemies/beetle';
import { CrowView } from '../../src/view/enemies/crow';
import { HornetView } from '../../src/view/enemies/hornet';
import { ToonEye } from '../../src/view/enemies/toon';
import { createLighting } from '../../src/view/lighting';
import { PostStack } from '../../src/view/post';
import { QUALITY } from '../../src/view/quality';
import { createRenderer } from '../../src/view/renderer';
import { PickupModels } from '../../src/view/pickups';
import { Models } from '../../src/view/throwables';
import { PROJECTILE_KINDS } from '../../src/sim/throwables';
import type { PickupKind } from '../../src/sim/level';

const params = new URLSearchParams(location.search);
const pickup = params.get('pickup');
const bomb = params.get('bomb');
const kind = params.get('enemy') ?? (pickup || bomb ? 'none' : 'all');
const state = params.get('state');
const angle = Number(params.get('angle') ?? 0);
const zoom = Number(params.get('zoom') ?? 1);
const time = Number(params.get('t') ?? 1.3);
const face = params.get('face') === '-1' ? -1 : 1;

const canvas = document.querySelector<HTMLCanvasElement>('#c');
if (!canvas) throw new Error('no canvas');
const renderer = createRenderer(canvas);
const scene = new Scene();
const q = QUALITY.high;
const lights = createLighting(scene, q);
lights.follow(0, 0);
scene.fog = null;
scene.background = new Color('#9fbf9a');
const ground = new Mesh(
  new PlaneGeometry(40, 40),
  new MeshStandardMaterial({ color: '#6d7d45', roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

type Draw = (dt: number) => void;
const draws: Draw[] = [];
const spots: Record<string, number> = { beetle: -1.6, hornet: 0, crow: 1.6 };
const show = (k: string) => kind === 'all' || kind === k;
const x = (k: string) => (kind === 'all' ? (spots[k] ?? 0) : 0);

if (show('beetle')) {
  const b = new Beetle(1, 0, 0);
  if (state) b.state = state as Beetle['state'];
  b.facing = face;
  const v = new BeetleView(7919, true);
  scene.add(v.root);
  draws.push((dt) => v.update(b, x('beetle'), 0, dt));
}
if (show('hornet')) {
  const h = new Hornet(2, 0, 0);
  if (state) h.state = state as Hornet['state'];
  h.facing = face;
  const v = new HornetView(true);
  scene.add(v.root);
  draws.push((dt) => v.update(h, x('hornet'), 0.6, dt));
}
if (show('crow')) {
  const c = new Crow(3, 0, 0);
  if (state) c.state = state as Crow['state'];
  c.facing = face;
  c.body.grounded = true;
  const v = new CrowView(true);
  scene.add(v.root);
  draws.push((dt) => v.update(c, x('crow'), 0, dt));
}

if (kind === 'eye') {
  const lid = new MeshStandardMaterial({ color: '#d9a21b', roughness: 0.6 });
  const opens = [0.2, 0.5, 0.75, 1];
  opens.forEach((open, i) => {
    for (const slant of [-0.4, 0, 0.4]) {
      const lx = Number(params.get('lx') ?? 0.6);
      const e = new ToonEye({
        radius: 0.12,
        iris: '#c77a12',
        look: new Vector3(lx, 0, 1),
        ...(params.get('nolid') ? {} : { lid, lower: true }),
      });
      e.setLids(open, slant, 0.8);
      e.root.position.set((i - 1.5) * 0.32, 0.45 + slant * 0.75, 0);
      e.root.traverse((o) => (o.castShadow = true));
      scene.add(e.root);
    }
  });
}

const PICKUPS: readonly PickupKind[] = [
  'berry',
  'scroll',
  'acorn',
  'bombChestnut',
  'bombPinecone',
  'bombPuffball',
  'shurikens',
  'nunchaku',
];
const pickupKind = PICKUPS.find((k) => k === pickup);
if (pickupKind) {
  const o = new PickupModels().make(pickupKind);
  o.position.y = 0.3;
  scene.add(o);
}
const bombKind = PROJECTILE_KINDS.find((k) => k === bomb);
if (bombKind) {
  const o = new Models().forProjectile(bombKind);
  o.position.y = 0.3;
  o.traverse((c) => (c.castShadow = true));
  scene.add(o);
}

// Step the views to a fixed moment so captures are repeatable, then frame what they drew.
const dt = 1 / 60;
for (let t = 0; t < time; t += dt) for (const d of draws) d(dt);
scene.updateMatrixWorld(true);
const box = new Box3();
scene.traverse((o) => {
  if (o instanceof Mesh && o !== ground) box.expandByObject(o);
});
const center = box.getCenter(new Vector3());
const size = box.getSize(new Vector3());
const cam = new PerspectiveCamera(30, 1, 0.1, 100);
const dist = (Math.max(size.x, size.y * 1.4) * 2.4 + 0.4) / zoom;
const a = (angle * Math.PI) / 180;
const lookY = center.y + Number(params.get('dy') ?? 0);
center.x += Number(params.get('dx') ?? 0);
cam.position.set(center.x + Math.sin(a) * dist, lookY + dist * 0.12, Math.cos(a) * dist);
cam.lookAt(center.x, lookY, 0);
const post = new PostStack(renderer, scene, cam, q);
const w = window.innerWidth;
const h = window.innerHeight;
cam.aspect = w / h;
cam.updateProjectionMatrix();
post.setSize(w, h, window.devicePixelRatio);

post.render();
document.body.dataset.ready = '1';
