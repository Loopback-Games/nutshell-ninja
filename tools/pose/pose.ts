/**
 * Dev-only contact sheet of Hazel's clips with the held weapon: `vite` then open
 * /tools/pose/?clip=slash&from=0&to=6.6&n=24&weapon=katana. `?key=light1` samples a trimmed
 * clip from the game's clip map instead. Grip overrides for tuning: `gp=x,y,z` (metres in the
 * hand frame) and `gr=x,y,z` (degrees). `cols`, `cell` and `face=-1` set the layout and facing.
 * Never part of the build.
 */
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  MathUtils,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type Bone,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Weapon } from '../../src/sim/moves';
import { CharacterView } from '../../src/view/character';
import { HAZEL_CLIPS, type AnimKey } from '../../src/view/clip-map';
import { HeldWeapons, RIGHT_HAND_GRIP } from '../../src/view/weapons';

const params = new URLSearchParams(location.search);
const key = params.get('key') as AnimKey | null;
const range = key ? HAZEL_CLIPS[key] : null;
const clip = range?.clip ?? params.get('clip') ?? 'slash';
const from = range ? 0 : Number(params.get('from') ?? 0);
const to = range ? 1 : Number(params.get('to') ?? 1);
const n = Number(params.get('n') ?? 12);
const cols = Number(params.get('cols') ?? 6);
const cell = Number(params.get('cell') ?? 260);
const weapon = (params.get('weapon') ?? 'katana') as Weapon;
const face = params.get('face') === '-1' ? -1 : 1;
const nums = (s: string | null) => (s ? s.split(',').map(Number) : null);

const sheet = document.querySelector<HTMLCanvasElement>('#c');
const ctx = sheet?.getContext('2d');
if (!sheet || !ctx) throw new Error('no canvas');
const rows = Math.ceil(n / cols);
sheet.width = cols * cell;
sheet.height = rows * cell * 1.2;

const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(cell, cell * 1.2);
const scene = new Scene();
scene.background = new Color('#9fbf9a');
scene.add(new AmbientLight('#ffffff', 1.4));
const sun = new DirectionalLight('#ffffff', 2.2);
sun.position.set(2, 4, 5);
scene.add(sun);
const camera = new PerspectiveCamera(30, 1 / 1.2, 0.1, 50);
camera.position.set(0, 0.55, 3.1);
camera.lookAt(0, 0.5, 0);

const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
const clips = { pose: { clip, from: range?.from ?? from, to: range?.to ?? to, loop: false } };
const hazel = new CharacterView<'pose'>(gltf, clips, { towardCamera: 0.22 });
scene.add(hazel.root);
const hand = gltf.scene.getObjectByName('mixamorigRightHand') as Bone | undefined;
if (!hand) throw new Error('no right hand');
const gp = nums(params.get('gp'));
const gr = nums(params.get('gr'));
const grip = {
  position: gp
    ? RIGHT_HAND_GRIP.position.clone().set(gp[0] ?? 0, gp[1] ?? 0, gp[2] ?? 0)
    : RIGHT_HAND_GRIP.position,
  quaternion: gr
    ? RIGHT_HAND_GRIP.quaternion
        .clone()
        .setFromEuler(
          new Euler(...(gr.map((d) => MathUtils.degToRad(d)) as [number, number, number])),
        )
    : RIGHT_HAND_GRIP.quaternion,
};
const weapons = new HeldWeapons(
  hand,
  gltf.scene.getObjectByName('mixamorigRightForeArm') ?? null,
  grip,
);
weapons.thrust = Number(params.get('thrust') ?? 0);
weapons.swinging = params.has('trail');
scene.add(weapons.trail);
weapons.show(weapon);

hazel.setPose(0, 0, face);
for (let i = 0; i < 60; i++) hazel.update(1 / 60); // settle the facing yaw
ctx.font = '16px sans-serif';
for (let i = 0; i < n; i++) {
  const phase = n === 1 ? 0 : i / (n - 1);
  hazel.play('pose', { phase, fade: 0 });
  hazel.update(1 / 60);
  weapons.update(1 / 60);
  renderer.render(scene, camera);
  const x = (i % cols) * cell;
  const y = Math.floor(i / cols) * cell * 1.2;
  ctx.drawImage(renderer.domElement, x, y);
  const t = range ? phase : from + (to - from) * phase;
  ctx.fillStyle = '#000';
  ctx.fillText(range ? `${key} ${t.toFixed(2)}` : `${clip} ${t.toFixed(2)}s`, x + 6, y + 18);
}
document.body.dataset.ready = '1';
