import {
  CapsuleGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BADGER, type Badger, type BadgerState } from '../../sim/boss/badger';
import { SIM_HZ } from '../../sim/loop';
import { CharacterView } from '../character';
import { RUN_STRIDE, type ClipRange } from '../clip-map';
import { Rng } from '../../sim/rng';
import { stylizeTree } from '../materials';
import { addOutline } from '../outline';
import { ease, makeEye, setFlash } from './common';

export const BADGER_KEYS = [
  'idle',
  'walk',
  'windup',
  'charge',
  'stun',
  'slamWindup',
  'air',
  'tell',
  'claw',
  'stagger',
  'roar',
  'ko',
  'recover',
] as const;
export type BadgerKey = (typeof BADGER_KEYS)[number];

/**
 * Slices of badger.glb's clips for each pose, chosen from side-view frame sheets
 * (tools/blender/render_clips.py). One-shot poses are stretched to the sim state's length, so
 * the strike lands when the hitbox does.
 */
export const BADGER_CLIPS: Record<BadgerKey, ClipRange> = {
  idle: { clip: 'idle', from: 0, to: 15.3, loop: true },
  walk: { clip: 'walk', from: 0.04, to: 2.375, loop: true },
  // Leans in, arms back: the charge tell.
  windup: { clip: 'angry_02', from: 0.3, to: 1.0, loop: false },
  charge: RUN_STRIDE,
  stun: { clip: 'hit_to_head', from: 0.1, to: 1.1, loop: false },
  // Both arms climb overhead for the slam.
  slamWindup: { clip: 'slash', from: 0.6, to: 1.8, loop: false },
  air: { clip: 'slash', from: 1.8, to: 2.36, loop: false },
  recover: { clip: 'slash', from: 2.35, to: 3.6, loop: false },
  tell: { clip: 'box_01', from: 0.15, to: 0.64, loop: false },
  claw: { clip: 'box_01', from: 0.625, to: 0.9, loop: false },
  // A dazed, swaying slump: the opening after a parry.
  stagger: { clip: 'defeat_02', from: 1.5, to: 7.0, loop: true },
  roar: { clip: 'angry_01', from: 1.2, to: 2.4, loop: false },
  ko: { clip: 'defeat_03', from: 0.5, to: 4.2, loop: false },
};

/** How long each one-shot pose plays, in seconds: the sim state it shows. */
const POSE_SECONDS: Partial<Record<BadgerKey, number>> = {
  windup: BADGER.chargeWindupTicks / SIM_HZ,
  stun: BADGER.wallStunTicks / SIM_HZ,
  slamWindup: BADGER.slamWindupTicks / SIM_HZ,
  recover: BADGER.recoverTicks / SIM_HZ,
  tell: BADGER.clawTellTicks / SIM_HZ,
  claw: (BADGER.clawActiveTicks + BADGER.clawRecoverTicks) / SIM_HZ,
  roar: BADGER.roarTicks / SIM_HZ,
  // Flat on the ground well inside the victory pause.
  ko: 2.4,
};

export interface BadgerView {
  root: Object3D;
  play(key: BadgerKey, actor?: Badger): void;
  setPose(x: number, y: number, facing: 1 | -1): void;
  update(dt: number): void;
  flash(): void;
}

/** The pose for a sim state. */
export function badgerKey(state: BadgerState, vx: number): BadgerKey {
  switch (state) {
    case 'idle':
      return Math.abs(vx) > 0.1 ? 'walk' : 'idle';
    case 'chargeWindup':
      return 'windup';
    case 'charge':
    case 'skid':
      return 'charge';
    case 'wallStun':
      return 'stun';
    case 'slamWindup':
      return 'slamWindup';
    case 'slamAir':
      return 'air';
    case 'clawTell':
      return 'tell';
    case 'claw':
      return 'claw';
    case 'stagger':
      return 'stagger';
    case 'roar':
      return 'roar';
    case 'ko':
      return 'ko';
    case 'recover':
      return 'recover';
    default:
      return 'idle';
  }
}

const FUR = '#77706b';
const DARK = '#272321';
const WHITE = '#f1ede4';
const BRAMBLE = '#4c3a2a';
const THORN = '#dcc6a2';
/** A little bigger than the sim body: bosses read better a touch oversized. */
export const BADGER_DRAW_SCALE = 1.1;

interface Pose {
  lean: number;
  drop: number;
  head: number;
  armL: number;
  armR: number;
  spread: number;
  legL: number;
  legR: number;
}

/** A chunky, upright, code-built badger in bramble armor, posed procedurally. */
class PlaceholderBadger implements BadgerView {
  readonly root = new Group();
  private readonly pivot = new Group();
  private readonly head = new Group();
  private readonly arms: [Group, Group];
  private readonly legs: [Group, Group];
  private readonly materials: MeshStandardMaterial[] = [];
  private key: BadgerKey = 'idle';
  private time = 0;
  private keyTime = 0;
  private flashLeft = 0;
  private yaw = 0;
  private targetYaw = 0;
  private tellArm = 0;
  private readonly pose: Pose = {
    lean: 0,
    drop: 0,
    head: 0,
    armL: 0,
    armR: 0,
    spread: 0,
    legL: 0,
    legR: 0,
  };

  constructor(outlines: boolean) {
    const rng = new Rng(77);
    const mat = (color: string, roughness = 0.8) => {
      const m = new MeshStandardMaterial({ color, roughness });
      this.materials.push(m);
      return m;
    };
    const fur = mat(FUR);
    const dark = mat(DARK);
    const white = mat(WHITE, 0.7);
    const bramble = mat(BRAMBLE, 0.6);
    const thorn = mat(THORN, 0.5);
    const big: Mesh[] = [];
    const part = (geo: ConstructorParameters<typeof Mesh>[0], m: MeshStandardMaterial) => {
      const mesh = new Mesh(geo, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    const thorns = (parent: Object3D, n: number, radius: number, y: number) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rng.range(-0.2, 0.2);
        const t = part(new ConeGeometry(0.035, rng.range(0.1, 0.16), 5), thorn);
        t.position.set(Math.cos(a) * radius, y + rng.range(-0.04, 0.04), Math.sin(a) * radius);
        t.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
        parent.add(t);
      }
    };

    this.pivot.position.y = 0.5;
    this.root.add(this.pivot);
    // Torso: a broad barrel with a pale belly.
    const torso = part(new SphereGeometry(0.5, 28, 20), fur);
    torso.scale.set(1.05, 1.15, 0.95);
    torso.position.y = 0.32;
    const belly = part(new SphereGeometry(0.4, 22, 16), white);
    belly.scale.set(0.7, 1, 0.8);
    belly.position.set(0.2, 0.25, 0);
    // A bramble belt.
    const belt = part(new TorusGeometry(0.5, 0.06, 8, 28), bramble);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.0;
    thorns(belt, 14, 0.5, 0);
    for (const t of belt.children) {
      // The belt is rotated; re-seat its thorns in its own plane.
      t.position.set(t.position.x, t.position.z, 0);
    }
    this.pivot.add(torso, belly, belt);
    big.push(torso);

    // Head: white with the badger's two dark stripes over the eyes.
    this.head.position.set(0.12, 0.95, 0);
    const skull = part(new SphereGeometry(0.3, 24, 18), white);
    skull.scale.set(1.15, 0.95, 0.95);
    const snout = part(new SphereGeometry(0.15, 16, 12), white);
    snout.scale.set(1.5, 0.8, 0.8);
    snout.position.set(0.3, -0.07, 0);
    const nose = part(new SphereGeometry(0.06, 12, 8), dark);
    nose.position.set(0.52, -0.04, 0);
    this.head.add(skull, snout, nose);
    for (const side of [-1, 1] as const) {
      const stripe = part(new SphereGeometry(0.3, 18, 12), dark);
      stripe.scale.set(1.2, 0.35, 0.3);
      stripe.position.set(0.02, 0.04, side * 0.17);
      stripe.rotation.z = -0.25;
      const ear = part(new SphereGeometry(0.08, 10, 8), dark);
      ear.scale.set(0.6, 1, 1);
      ear.position.set(-0.12, 0.25, side * 0.2);
      const eye = makeEye(0.055, side);
      eye.position.set(0.24, 0.05, side * 0.13);
      const brow = part(new CapsuleGeometry(0.025, 0.09, 4, 6), dark);
      brow.rotation.set(Math.PI / 2, 0, side * 0.0);
      brow.rotation.y = side * -0.5;
      brow.position.set(0.25, 0.13, side * 0.12);
      this.head.add(stripe, ear, eye, brow);
    }
    // A bramble crown.
    const crown = part(new TorusGeometry(0.22, 0.035, 6, 20), bramble);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.2;
    this.head.add(crown);
    this.pivot.add(this.head);
    big.push(skull);

    // Arms with ivory claws and bramble pauldrons.
    const makeArm = (side: -1 | 1) => {
      const shoulder = new Group();
      shoulder.position.set(0.02, 0.62, side * 0.52);
      const arm = part(new CapsuleGeometry(0.13, 0.42, 6, 12), dark);
      arm.position.y = -0.3;
      shoulder.add(arm);
      for (let i = -1; i <= 1; i++) {
        const claw = part(new ConeGeometry(0.03, 0.16, 6), thorn);
        claw.rotation.z = -Math.PI / 2 - 0.5;
        claw.position.set(0.1, -0.6, i * 0.05);
        shoulder.add(claw);
      }
      const pad = part(
        new SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        bramble,
      );
      pad.scale.set(1.1, 0.7, 1);
      pad.position.y = 0.02;
      thorns(pad, 7, 0.17, 0.08);
      shoulder.add(pad);
      this.pivot.add(shoulder);
      big.push(arm);
      return shoulder;
    };
    this.arms = [makeArm(-1), makeArm(1)];

    // Stubby legs.
    const makeLeg = (side: -1 | 1) => {
      const hip = new Group();
      hip.position.set(0, 0.5, side * 0.27);
      const leg = part(new CapsuleGeometry(0.15, 0.22, 6, 12), dark);
      leg.position.y = -0.27;
      const foot = part(new SphereGeometry(0.15, 12, 8), dark);
      foot.scale.set(1.4, 0.55, 1);
      foot.position.set(0.08, -0.48, 0);
      hip.add(leg, foot);
      this.root.add(hip);
      return hip;
    };
    this.legs = [makeLeg(-1), makeLeg(1)];
    const tail = part(new SphereGeometry(0.12, 10, 8), fur);
    tail.position.set(-0.5, 0.05, 0);
    this.pivot.add(tail);

    this.root.scale.setScalar(BADGER_DRAW_SCALE);
    stylizeTree(this.root, { rimStrength: 0.4 });
    if (outlines) for (const m of big) addOutline(m, 0.012);
  }

  play(key: BadgerKey): void {
    if (key === this.key) return;
    if (key === 'tell') this.tellArm = 1 - this.tellArm;
    this.key = key;
    this.keyTime = 0;
  }

  setPose(x: number, y: number, facing: 1 | -1): void {
    this.root.position.set(x, y, 0);
    // Three-quarters toward the camera, like the other actors.
    this.targetYaw = facing === 1 ? -0.35 : Math.PI + 0.35;
  }

  flash(): void {
    this.flashLeft = 0.08;
  }

  update(dt: number): void {
    this.time += dt;
    this.keyTime += dt;
    const t = this.time;
    const target: Pose = {
      lean: 0,
      drop: 0,
      head: 0,
      armL: 0.15,
      armR: 0.15,
      spread: 0.1,
      legL: 0,
      legR: 0,
    };
    const swing = Math.sin(t * 9);
    switch (this.key) {
      case 'idle':
        target.drop = Math.sin(t * 2.2) * 0.02;
        target.armL = 0.15 + Math.sin(t * 2.2) * 0.05;
        target.armR = 0.15 - Math.sin(t * 2.2) * 0.05;
        break;
      case 'walk':
        target.legL = swing * 0.5;
        target.legR = -swing * 0.5;
        target.armL = -swing * 0.35;
        target.armR = swing * 0.35;
        target.drop = -Math.abs(swing) * 0.03;
        break;
      case 'windup':
        // Head down, arms back, a hind paw scraping.
        target.lean = 0.45;
        target.drop = -0.12;
        target.head = -0.2;
        target.armL = -0.9;
        target.armR = -0.9;
        target.legL = Math.sin(t * 16) * 0.6 - 0.3;
        break;
      case 'charge':
        target.lean = 0.7;
        target.drop = -0.08;
        target.armL = -1.1;
        target.armR = -1.1;
        target.legL = Math.sin(t * 22) * 0.8;
        target.legR = -Math.sin(t * 22) * 0.8;
        break;
      case 'stun':
        target.lean = Math.sin(t * 5) * 0.18;
        target.head = Math.sin(t * 7) * 0.35;
        target.armL = 0.4;
        target.armR = 0.4;
        target.spread = 0.5;
        break;
      case 'slamWindup':
        target.drop = -0.16;
        target.lean = -0.15;
        target.head = 0.25;
        target.armL = 2.9;
        target.armR = 2.9;
        target.spread = 0.2;
        break;
      case 'air':
        target.armL = 2.6;
        target.armR = 2.6;
        target.legL = 0.6;
        target.legR = 0.6;
        break;
      case 'tell': {
        // One arm cocked back, shaking with the effort.
        const shake = Math.sin(t * 40) * 0.05;
        if (this.tellArm === 0) target.armL = -1.6 + shake;
        else target.armR = -1.6 + shake;
        target.lean = -0.1;
        break;
      }
      case 'claw':
        if (this.tellArm === 0) target.armL = 1.7;
        else target.armR = 1.7;
        target.lean = 0.35;
        break;
      case 'stagger':
        target.lean = 0.55;
        target.drop = -0.2;
        target.head = -0.5;
        target.armL = 0.1;
        target.armR = 0.1;
        target.spread = 0.05;
        break;
      case 'roar':
        target.lean = -0.25;
        target.head = 0.5;
        target.armL = 1.2 + Math.sin(t * 30) * 0.05;
        target.armR = 1.2 + Math.sin(t * 30) * 0.05;
        target.spread = 1.2;
        break;
      case 'ko':
        target.lean = -1.45;
        target.drop = -0.4;
        target.head = 0.3;
        target.armL = 1.5;
        target.armR = 1.5;
        target.spread = 0.8;
        target.legL = 0.9;
        target.legR = 0.9;
        break;
    }
    const rate = this.key === 'claw' || this.key === 'charge' ? 28 : 12;
    const p = this.pose;
    for (const k of Object.keys(p) as Array<keyof Pose>) p[k] = ease(p[k], target[k], rate, dt);

    this.pivot.rotation.z = -p.lean;
    this.pivot.position.y = 0.5 + p.drop;
    this.head.rotation.z = p.head;
    const [armL, armR] = this.arms;
    armL.rotation.set(p.spread, 0, p.armL);
    armR.rotation.set(-p.spread, 0, p.armR);
    const [legL, legR] = this.legs;
    legL.rotation.z = p.legL;
    legR.rotation.z = p.legR;
    this.yaw = ease(this.yaw, this.targetYaw, 10, dt);
    this.root.rotation.y = this.yaw;
    this.flashLeft = Math.max(0, this.flashLeft - dt);
    for (const m of this.materials) setFlash(m, this.flashLeft > 0);
  }
}

export function makeBadgerPlaceholder(outlines: boolean): BadgerView {
  return new PlaceholderBadger(outlines);
}

const FLASH_SECONDS = 0.08;
/** Outline width in world units, like the placeholder's. */
const MODEL_OUTLINE = 0.012;

/** badger.glb on screen: clip slices from BADGER_CLIPS, scaled to boss size. */
class ModelBadger implements BadgerView {
  private readonly view: CharacterView<BadgerKey>;
  private readonly materials: MeshStandardMaterial[] = [];
  private flashLeft = 0;

  constructor(gltf: GLTF, outlines: boolean) {
    // The studio model is one unit tall; the root's scale belongs to the squash, so size the scene.
    gltf.scene.scale.setScalar(BADGER.height * BADGER_DRAW_SCALE);
    this.view = new CharacterView(gltf, BADGER_CLIPS, { towardCamera: 0.35 });
    stylizeTree(gltf.scene, { rimStrength: 0.4 });
    gltf.scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      if (o.material instanceof MeshStandardMaterial) this.materials.push(o.material);
      if (outlines) addOutline(o, MODEL_OUTLINE);
    });
  }

  get root(): Object3D {
    return this.view.root;
  }

  play(key: BadgerKey, actor?: Badger): void {
    const previous = this.view.playing;
    // Only a slam ends in the deep crouch. The claw and wall recoil already finish upright.
    if (key === 'recover' && previous !== 'air' && previous !== 'recover') key = 'idle';
    if (previous !== key) {
      if (key === 'air') this.view.squash(1.065);
      if (key === 'recover' || key === 'stun') this.view.squash(0.87);
    }
    const sec = POSE_SECONDS[key];
    if (actor && key === 'air') {
      // Stay overhead on ascent, then bring the paws down with the shockwave.
      const flight = actor.body.grounded ? 1 : (1 - actor.body.vy / BADGER.slamJumpVy) / 2;
      this.view.play(key, { phase: flight ** 2, fade: 0.035 });
    } else if (actor && sec && key !== 'ko') {
      const ticks = key === 'windup' ? actor.windupTicks : sec * SIM_HZ;
      const t = actor.stateTicks / ticks;
      const phase = key === 'tell' ? t ** 2 : key === 'stun' ? 1 - (1 - t) ** 3 : t;
      // The tell ends at full reach, on the same frame the active claw starts.
      const fade = key === 'claw' || key === 'recover' ? 0 : key === 'stun' ? 0.04 : 0.085;
      this.view.play(key, { phase, fade });
    } else {
      // Knockout continues after the sim retires the boss.
      this.view.play(
        key,
        sec ? { durationSec: sec, fade: 0.1 } : { fade: key === 'charge' ? 0.065 : 0.15 },
      );
      if (actor && key === 'charge')
        this.view.setPlaybackRate((1.85 * Math.abs(actor.body.vx)) / BADGER.chargeSpeed);
      if (actor && key === 'walk')
        this.view.setPlaybackRate((1.5 * Math.abs(actor.body.vx)) / BADGER.walkSpeed);
    }
  }

  setPose(x: number, y: number, facing: 1 | -1): void {
    this.view.setPose(x, y, facing);
  }

  update(dt: number): void {
    this.flashLeft = Math.max(0, this.flashLeft - dt);
    for (const m of this.materials) setFlash(m, this.flashLeft > 0);
    this.view.update(dt);
  }

  flash(): void {
    this.flashLeft = FLASH_SECONDS;
  }
}

export function makeModelBadger(gltf: GLTF, outlines = false): BadgerView {
  return new ModelBadger(gltf, outlines);
}

/** public/models/badger.glb, or the code-built placeholder if it cannot be loaded. */
export async function loadBadgerView(outlines = false): Promise<BadgerView> {
  try {
    const gltf = await new GLTFLoader().loadAsync(
      `${import.meta.env.BASE_URL}models/badger.glb`,
    );
    return makeModelBadger(gltf, outlines);
  } catch (err: unknown) {
    console.warn('badger.glb unavailable; using the placeholder', err);
  }
  return makeBadgerPlaceholder(outlines);
}
