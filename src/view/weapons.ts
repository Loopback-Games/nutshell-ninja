import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  DoubleSide,
  Object3D,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Bone,
} from 'three';
import type { Weapon } from '../sim/moves';
import { taperTube } from './enemies/toon';
import { FX_LAYER } from './post';

/**
 * Hazel's melee weapons, built in code and held in her right hand. Each model's origin is the
 * middle of the grip, and the business end points along +Y.
 */

const bark = new MeshStandardMaterial({ color: '#8c5a33', roughness: 0.75 });
const heartwood = new MeshStandardMaterial({ color: '#e7c48d', roughness: 0.55 });
const binding = new MeshStandardMaterial({ color: '#3f6b3a', roughness: 0.8 });
const cap = new MeshStandardMaterial({ color: '#7a4b26', roughness: 0.85 });
const shell = new MeshStandardMaterial({ color: '#b97a3e', roughness: 0.45 });
const chain = new MeshStandardMaterial({ color: '#c9c3b4', roughness: 0.3, metalness: 0.8 });

/** The twig katana: a gently curved, whittled twig with a grass-bound grip and an acorn-cap guard. */
export function makeKatana(): Group {
  const g = new Group();
  g.name = 'katana';
  const bladeCurve = new CatmullRomCurve3([
    new Vector3(0, 0.06, 0),
    new Vector3(0, 0.24, 0.006),
    new Vector3(0, 0.42, 0.022),
    new Vector3(0, 0.58, 0.05),
  ]);
  // Bark at the base, whittled pale toward the point.
  const blade = new Mesh(
    taperTube(bladeCurve, (t) => 0.021 * (1 - Math.pow(t, 3)) + 0.002, {
      tubular: 20,
      radial: 8,
    }),
    heartwood,
  );
  const sheath = new Mesh(
    taperTube(
      new CatmullRomCurve3([new Vector3(0, 0.055, 0), new Vector3(0, 0.2, 0.004)]),
      (t) => 0.025 - 0.006 * t,
      { tubular: 6, radial: 8 },
    ),
    bark,
  );
  const guard = new Mesh(new CylinderGeometry(0.05, 0.042, 0.022, 14), cap);
  guard.position.y = 0.055;
  const grip = new Mesh(new CylinderGeometry(0.019, 0.021, 0.13, 10), bark);
  grip.position.y = -0.005;
  g.add(blade, sheath, guard, grip);
  for (const y of [-0.05, -0.015, 0.02]) {
    const wrap = new Mesh(new TorusGeometry(0.021, 0.006, 6, 12), binding);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = y;
    g.add(wrap);
  }
  const pommel = new Mesh(new SphereGeometry(0.024, 10, 8), cap);
  pommel.position.y = -0.075;
  pommel.scale.y = 0.7;
  g.add(pommel);
  return g;
}

const STICK = 0.19;
const LINKS = 3;
const LINK_GAP = 0.03;

function nunchakuStick(): Group {
  const g = new Group();
  const stick = new Mesh(new CylinderGeometry(0.022, 0.025, STICK, 10), shell);
  g.add(stick);
  for (const end of [-1, 1]) {
    const nut = new Mesh(new SphereGeometry(0.027, 10, 8), cap);
    nut.scale.y = 0.6;
    nut.position.y = (end * STICK) / 2;
    g.add(nut);
  }
  return g;
}

/**
 * The hazelnut nunchaku. The held stick runs along the grip; the free stick hangs from a pivot
 * at the end of the chain, and `swing` aims it.
 */
export function makeNunchaku(): { root: Group; swing: Object3D } {
  const root = new Group();
  root.name = 'nunchaku';
  const held = nunchakuStick();
  root.add(held);
  const top = STICK / 2 + 0.01;
  for (let i = 0; i < LINKS; i++) {
    const link = new Mesh(new TorusGeometry(0.013, 0.004, 6, 10), chain);
    link.position.y = top + i * LINK_GAP * 0.7;
    link.rotation.y = (i % 2) * (Math.PI / 2);
    root.add(link);
  }
  const swing = new Object3D();
  swing.position.y = top + LINKS * LINK_GAP * 0.7;
  const free = nunchakuStick();
  free.position.y = -STICK / 2 - 0.01;
  swing.add(free);
  root.add(swing);
  // A touch larger than life, so it reads at gameplay zoom.
  root.scale.setScalar(1.3);
  return { root, swing };
}

/** Where the grip sits in the hand bone's frame (metres, before the rig's scale). */
export interface Grip {
  position: Vector3;
  quaternion: Quaternion;
}

/**
 * The blade leaves the thumb side of the fist, so it stands up when her fist is forward. Found
 * with tools/pose (`gr=0,0,-90&gp=0,0.08,0.02`).
 */
export const RIGHT_HAND_GRIP: Grip = {
  position: new Vector3(0, 0.08, 0.02),
  quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2),
};

/**
 * The swing trail runs between two points along each weapon's Y axis: the katana's blade in the
 * socket's frame, the free nunchaku stick in its pivot's frame.
 */
const TRAIL_SPAN: Record<Weapon, readonly [number, number]> = {
  katana: [0.12, 0.58],
  nunchaku: [-0.03, -STICK - 0.03],
};
const TRAIL_SAMPLES = 9;

const DOWN = new Vector3(0, -1, 0);
const BLADE = new Vector3(0, 1, 0);

/**
 * The weapon in Hazel's right hand. It follows the bone, so every clip swings it. `thrust`
 * turns the blade to run along her forearm, for the thrust that ends the combo. The free nunchaku stick
 * hangs under gravity and is dragged behind fast motion. While `swinging`, a fading ribbon
 * follows the business end.
 */
export class HeldWeapons {
  private readonly socket = new Object3D();
  private readonly katana = makeKatana();
  private readonly nunchaku = makeNunchaku();
  private shown: Weapon = 'katana';
  private readonly gripQ: Quaternion;
  /** 0 = the grip as held, 1 = blade along the forearm. */
  thrust = 0;
  private thrustNow = 0;
  /** Draw the swing trail. */
  swinging = false;
  /** The ribbon; add it to the scene (world space). */
  readonly trail: Mesh;
  private readonly trailPos: Float32Array;
  private readonly trailCol: Float32Array;
  private samples = 0;
  private readonly hang = new Vector3(0, -1, 0);
  private readonly lastTip = new Vector3();
  private hasLastTip = false;
  private readonly tmp = new Vector3();
  private readonly want = new Vector3();
  private readonly qa = new Quaternion();
  private readonly qb = new Quaternion();

  constructor(
    private readonly hand: Bone,
    private readonly forearm: Object3D | null,
    grip: Grip = RIGHT_HAND_GRIP,
  ) {
    hand.add(this.socket);
    // The rig is authored in centimetres under a scaled armature; hold the weapons at world size.
    hand.updateWorldMatrix(true, false);
    const s = hand.getWorldScale(new Vector3());
    this.socket.scale.set(1 / s.x, 1 / s.y, 1 / s.z);
    this.socket.position.copy(grip.position).divide(s);
    this.gripQ = grip.quaternion.clone();
    this.socket.quaternion.copy(this.gripQ);
    this.nunchaku.root.visible = false;
    this.socket.add(this.katana, this.nunchaku.root);

    this.trailPos = new Float32Array(TRAIL_SAMPLES * 2 * 3);
    this.trailCol = new Float32Array(TRAIL_SAMPLES * 2 * 3);
    const index: number[] = [];
    for (let i = 0; i < TRAIL_SAMPLES - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.trailPos, 3));
    geo.setAttribute('color', new BufferAttribute(this.trailCol, 3));
    geo.setIndex(index);
    this.trail = new Mesh(
      geo,
      new MeshBasicMaterial({
        vertexColors: true,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    );
    this.trail.frustumCulled = false;
    // Ambient occlusion would read the ribbon as a surface and shade the scene behind it.
    this.trail.layers.set(FX_LAYER);
    this.trail.visible = false;
  }

  /** The socket the weapons hang from, for grip tuning. */
  get grip(): Object3D {
    return this.socket;
  }

  get weapon(): Weapon {
    return this.shown;
  }

  show(weapon: Weapon): void {
    if (weapon === this.shown) return;
    this.shown = weapon;
    this.katana.visible = weapon === 'katana';
    this.nunchaku.root.visible = weapon === 'nunchaku';
    this.hasLastTip = false;
    this.samples = 0;
  }

  /** World direction the blade points, after this frame's update. */
  bladeDirection(out: Vector3): Vector3 {
    return out.copy(BLADE).applyQuaternion(this.socket.getWorldQuaternion(this.qa)).normalize();
  }

  /** Call after the character's pose is final for the frame (matrices up to date). */
  update(dt: number): void {
    this.aim(dt);
    if (this.shown === 'nunchaku') this.swingFree(dt);
    this.updateTrail(dt);
  }

  private aim(dt: number): void {
    const k = dt > 0 ? 1 - Math.exp(-30 * dt) : 0;
    this.thrustNow += (this.thrust - this.thrustNow) * k;
    this.socket.quaternion.copy(this.gripQ);
    if (this.thrustNow < 0.001 || !this.forearm) {
      this.socket.updateMatrixWorld(true);
      return;
    }
    // Swing the held blade onto the forearm's line, from elbow through wrist.
    const wrist = this.hand.getWorldPosition(this.tmp);
    const along = this.forearm.getWorldPosition(this.want).negate().add(wrist).normalize();
    this.socket.updateMatrixWorld(true);
    const handQ = this.hand.getWorldQuaternion(this.qb);
    const held = this.socket.getWorldQuaternion(this.qa);
    const blade = this.tmp.copy(BLADE).applyQuaternion(held);
    const turn = new Quaternion().setFromUnitVectors(blade, along);
    const aimed = turn.multiply(held);
    held.slerp(aimed, this.thrustNow);
    this.socket.quaternion.copy(handQ.invert().multiply(held));
    this.socket.updateMatrixWorld(true);
  }

  private swingFree(dt: number): void {
    const swing = this.nunchaku.swing;
    const tip = swing.getWorldPosition(this.tmp);
    this.want.copy(DOWN);
    if (dt > 0 && this.hasLastTip) {
      // The free stick lags the chain end: velocity pulls it the other way.
      this.want.x -= ((tip.x - this.lastTip.x) / dt) * 0.35;
      this.want.y -= ((tip.y - this.lastTip.y) / dt) * 0.35;
      this.want.z -= ((tip.z - this.lastTip.z) / dt) * 0.35;
    }
    this.want.normalize();
    this.lastTip.copy(tip);
    this.hasLastTip = true;
    const k = dt > 0 ? 1 - Math.exp(-18 * dt) : 0;
    this.hang.lerp(this.want, k).normalize();
    // Aim the free stick's -Y along the hang direction, in the parent's frame.
    const parent = swing.parent;
    if (!parent) return;
    parent.getWorldQuaternion(this.qa).invert();
    this.qb.setFromUnitVectors(DOWN, this.hang);
    swing.quaternion.copy(this.qa.multiply(this.qb));
    swing.updateMatrixWorld(true);
  }

  private updateTrail(dt: number): void {
    if (!this.swinging) {
      this.samples = 0;
      this.trail.visible = false;
      return;
    }
    // Impact freezes (dt 0) hold the ribbon where it is.
    if (dt <= 0 && this.samples > 0) return;
    const pos = this.trailPos;
    pos.copyWithin(6, 0, (TRAIL_SAMPLES - 1) * 6);
    const [near, far] = TRAIL_SPAN[this.shown];
    const holder = this.shown === 'nunchaku' ? this.nunchaku.swing : this.socket;
    for (const [slot, y] of [
      [0, near],
      [3, far],
    ] as const) {
      holder.localToWorld(this.tmp.set(0, y, 0));
      pos[slot] = this.tmp.x;
      pos[slot + 1] = this.tmp.y;
      pos[slot + 2] = this.tmp.z;
    }
    this.samples = Math.min(TRAIL_SAMPLES, this.samples + 1);
    // Fill the unwritten tail with the newest sample so the ribbon has no stray triangles.
    for (let i = this.samples; i < TRAIL_SAMPLES; i++) pos.copyWithin(i * 6, 0, 6);
    for (let i = 0; i < TRAIL_SAMPLES; i++) {
      const fade = i >= this.samples ? 0 : Math.pow(1 - i / TRAIL_SAMPLES, 1.6);
      // Inner edge dimmer than the tip edge: the tip moves fastest.
      for (const [v, g] of [
        [0, 0.35],
        [1, 1],
      ] as const) {
        const c = (i * 2 + v) * 3;
        this.trailCol[c] = 0.6 * fade * g;
        this.trailCol[c + 1] = 0.56 * fade * g;
        this.trailCol[c + 2] = 0.43 * fade * g;
      }
    }
    const geo = this.trail.geometry;
    const p = geo.getAttribute('position');
    const c = geo.getAttribute('color');
    p.needsUpdate = true;
    c.needsUpdate = true;
    this.trail.visible = this.samples > 1;
  }
}
