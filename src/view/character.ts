import {
  AnimationClip,
  AnimationMixer,
  AnimationUtils,
  LoopOnce,
  LoopRepeat,
  MathUtils,
  Object3D,
  Vector3,
  type AnimationAction,
  type Bone,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AnimKey, ClipRange } from './clip-map';
import { TailSpring } from './tail';

const HIPS = 'mixamorigHips';

/**
 * A copy of `clip` whose hips translation is pinned to the rest pose on the given axes: 'xz'
 * removes root motion (the sim owns where the character is), 'xyz' also removes the clip's own
 * vertical travel for poses played in the air.
 */
export function stripRootMotion(
  clip: AnimationClip,
  rest: Vector3,
  axes: 'xz' | 'xyz' = 'xz',
  hips = HIPS,
): AnimationClip {
  const out = clip.clone();
  const track = out.tracks.find((t) => t.name === `${hips}.position`);
  if (!track) return out;
  const v = track.values;
  for (let i = 0; i < v.length; i += 3) {
    v[i] = rest.x;
    if (axes === 'xyz') v[i + 1] = rest.y;
    v[i + 2] = rest.z;
  }
  return out;
}

/** A copy of `clip` that plays backwards: key times mirrored, keys in reverse order. */
export function reverseClip(clip: AnimationClip): AnimationClip {
  const out = clip.clone();
  const d = out.duration;
  for (const track of out.tracks) {
    const n = track.times.length;
    const size = track.getValueSize();
    const times = new Float32Array(n);
    const values = new Float32Array(track.values.length);
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i;
      times[i] = d - (track.times[j] ?? 0);
      values.set(track.values.subarray(j * size, (j + 1) * size), i * size);
    }
    track.times = times;
    track.values = values;
  }
  return out;
}

const SUBCLIP_FPS = 1000;
const TURN_RATE = 14; // rad/s-ish damping toward the facing yaw (≈6 frames)

/** Hazel (or any Mixamo-rigged character) on screen: clip slices, facing, squash, tail. */
export class CharacterView<K extends string = AnimKey> {
  readonly root = new Object3D();
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<K, AnimationAction>();
  private current: K | null = null;
  private readonly fadeFrom = new Map<AnimationAction, number>();
  private fadeDuration = 0;
  private fadeAge = 0;
  private positioned = false;
  /** Radians the facing yaw turns toward the camera; 0 is a clean profile. */
  private readonly towardCamera: number;
  private yaw = Math.PI / 2;
  private targetYaw = Math.PI / 2;
  private spin = 0;
  private squashY = 1;
  private readonly tail: TailSpring | null;
  private readonly lastPos = new Vector3();
  private readonly vel = new Vector3();

  constructor(gltf: GLTF, clips: Record<K, ClipRange>, opts: { towardCamera?: number } = {}) {
    this.towardCamera = opts.towardCamera ?? 0;
    this.root.add(gltf.scene);
    gltf.scene.traverse((o) => {
      o.castShadow = true;
      o.frustumCulled = false; // skinned bounds don't follow the pose
    });
    this.mixer = new AnimationMixer(gltf.scene);
    const hips = gltf.scene.getObjectByName(HIPS);
    const rest = hips ? hips.position.clone() : new Vector3();
    const byName = new Map(gltf.animations.map((a) => [a.name, a]));
    for (const [key, r] of Object.entries(clips) as Array<[K, ClipRange]>) {
      const src = byName.get(r.clip);
      if (!src) continue;
      const sub = AnimationUtils.subclip(
        src,
        key,
        Math.round(r.from * SUBCLIP_FPS),
        Math.round(r.to * SUBCLIP_FPS),
        SUBCLIP_FPS,
      );
      const clip = stripRootMotion(r.reverse ? reverseClip(sub) : sub, rest, r.pin ?? 'xz');
      // The procedural tail owns rotation, including during crossfades.
      clip.tracks = clip.tracks.filter((t) => !/^tail_0[1-5]\.quaternion$/.test(t.name));
      const action = this.mixer.clipAction(clip);
      action.setLoop(r.loop ? LoopRepeat : LoopOnce, Infinity);
      action.clampWhenFinished = !r.loop;
      this.actions.set(key, action);
    }
    const tailBones = ['tail_01', 'tail_02', 'tail_03', 'tail_04', 'tail_05']
      .map((n) => gltf.scene.getObjectByName(n) as Bone | undefined)
      .filter((b): b is Bone => !!b);
    this.tail = tailBones.length ? new TailSpring(tailBones) : null;
    this.root.rotation.y = this.yaw;
  }

  get playing(): K | null {
    return this.current;
  }

  /** A supplied phase samples the clip directly, so impact freezes hold the actual contact pose. */
  play(key: K, opts: { fade?: number; durationSec?: number; phase?: number } = {}): void {
    const next = this.actions.get(key);
    if (!next) return;
    if (key !== this.current) {
      // A cancel may arrive halfway through a blend. Start from the weights on screen.
      this.fadeFrom.clear();
      this.fadeDuration = this.current ? (opts.fade ?? 0.12) : 0;
      this.fadeAge = 0;
      for (const action of this.actions.values()) {
        if (action.isScheduled()) this.fadeFrom.set(action, action.weight);
      }
      next.reset().play();
      next.weight = this.fadeFrom.get(next) ?? 0;
      next.timeScale = opts.durationSec ? next.getClip().duration / opts.durationSec : 1;
      this.current = key;
    }
    if (opts.phase !== undefined) {
      next.paused = true;
      next.time = MathUtils.clamp(opts.phase, 0, 1) * next.getClip().duration;
    }
  }

  private blend(dt: number): void {
    const next = this.current && this.actions.get(this.current);
    if (!next || (next.weight === 1 && this.fadeFrom.size === 0)) return;
    this.fadeAge += dt;
    const t =
      this.fadeDuration > 0 ? MathUtils.smoothstep(this.fadeAge, 0, this.fadeDuration) : 1;
    for (const [action, weight] of this.fadeFrom) {
      action.weight = weight * (1 - t);
      if (t === 1 && action !== next) action.stop();
    }
    next.weight = MathUtils.lerp(this.fadeFrom.get(next) ?? 0, 1, t);
    if (t === 1) this.fadeFrom.clear();
  }

  setPlaybackRate(rate: number): void {
    const action = this.current && this.actions.get(this.current);
    if (action) action.timeScale = rate;
  }

  /** `spin` is extra yaw on top of the facing, applied as given (not damped), e.g. a roundhouse. */
  setPose(x: number, y: number, facing: 1 | -1, spin = 0): void {
    this.spin = spin;
    this.root.position.set(x, y, 0);
    const side = Math.PI / 2 - this.towardCamera;
    this.targetYaw = facing > 0 ? side : -side;
    if (!this.positioned) {
      this.yaw = this.targetYaw;
      this.lastPos.copy(this.root.position);
      this.positioned = true;
    }
  }

  /** 1 is neutral; < 1 squashes (landing), > 1 stretches (take-off). Eases back over ~0.12 s. */
  squash(amount: number): void {
    this.squashY = amount;
  }

  update(dt: number): void {
    this.blend(dt);
    this.mixer.update(dt);
    this.yaw = MathUtils.damp(this.yaw, this.targetYaw, TURN_RATE, dt);
    this.root.rotation.y = this.yaw + this.spin;
    this.squashY = MathUtils.damp(this.squashY, 1, 25, dt);
    const xz = 1 / Math.sqrt(this.squashY);
    this.root.scale.set(xz, this.squashY, xz);
    if (dt > 0) this.vel.copy(this.root.position).sub(this.lastPos).divideScalar(dt);
    this.lastPos.copy(this.root.position);
    this.root.updateMatrixWorld(true);
    this.tail?.update(dt, this.vel);
  }
}
