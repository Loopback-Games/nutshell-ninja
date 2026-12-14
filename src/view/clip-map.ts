/** Game animation keys, mapped onto sub-ranges of the character's clips. */
export type AnimKey =
  | 'idle'
  | 'idleLook'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'flip'
  | 'wallCling'
  | 'glide'
  | 'dodge'
  | 'slide'
  | 'light1'
  | 'light2'
  | 'light3'
  | 'kick'
  | 'roundhouse'
  | 'heavy'
  | 'launcher'
  | 'air1'
  | 'air2'
  | 'airKick'
  | 'slam'
  | 'dash'
  | 'throw'
  | 'block'
  | 'parry'
  | 'hurt'
  | 'ko'
  | 'victory'
  | 'taunt';

/**
 * A slice of a clip, in seconds. `pin` says which hips translation axes are held at the rest
 * pose: 'xz' strips root motion (physics owns horizontal movement), 'xyz' also removes the
 * clip's own vertical travel for poses played in the air.
 */
export interface ClipRange {
  clip: string;
  from: number;
  to: number;
  loop: boolean;
  pin?: 'xz' | 'xyz';
  /** Play the slice backwards: an overhead down-cut becomes a rising cut. */
  reverse?: boolean;
}

// One stride, cut at matching shoulder and leg rotations (frames 11 and 26 at 24 fps).
export const RUN_STRIDE: ClipRange = { clip: 'run', from: 0.45, to: 1.1, loop: true };

/** Hazel's clip ranges. Contact phases in anim-select.ts are measured against these cuts. */
export const HAZEL_CLIPS: Record<AnimKey, ClipRange> = {
  idle: { clip: 'idle', from: 0, to: 15.3, loop: true },
  idleLook: { clip: 'look_around', from: 0, to: 15.5, loop: true },
  run: RUN_STRIDE,
  jump: { clip: 'jump', from: 0.45, to: 0.75, loop: false, pin: 'xyz' },
  fall: { clip: 'jump_down', from: 1.55, to: 1.95, loop: false, pin: 'xyz' },
  land: { clip: 'jump_down', from: 2.2, to: 2.8, loop: false },
  flip: { clip: 'dive', from: 1.16, to: 2.42, loop: false, pin: 'xyz' },
  wallCling: { clip: 'climb', from: 2.15, to: 2.65, loop: true, pin: 'xyz' },
  glide: { clip: 'dive', from: 1.2, to: 1.35, loop: false, pin: 'xyz' },
  // The lateral cartwheel keeps the tail clear of the floor. Save the forward roll for airtime.
  dodge: { clip: 'flip', from: 1.3, to: 3.21, loop: false },
  slide: { clip: 'dive', from: 2.08, to: 2.17, loop: false },
  // X is the weapon string. The slash clip has the only right-handed sword cut, so the second
  // cut is the same stroke played backwards, and the finisher is a right straight turned into a
  // thrust (HeldWeapons lines the blade up with the forearm for it).
  light1: { clip: 'slash', from: 1.8, to: 2.5, loop: false },
  light2: { clip: 'slash', from: 1.95, to: 2.5, loop: false, reverse: true },
  light3: { clip: 'box_02', from: 1.9, to: 2.75, loop: false },
  kick: { clip: 'front_kick_01', from: 0.35, to: 1.25, loop: false },
  // The view turns her a full circle over this, so the second kick reads as a spin.
  roundhouse: { clip: 'front_kick_02', from: 0.6, to: 1.3, loop: false },
  heavy: { clip: 'slash', from: 1.55, to: 2.75, loop: false },
  launcher: { clip: 'front_kick_02', from: 0.6, to: 1.3, loop: false },
  air1: { clip: 'slash', from: 1.8, to: 2.5, loop: false, pin: 'xyz' },
  air2: { clip: 'slash', from: 1.95, to: 2.5, loop: false, pin: 'xyz', reverse: true },
  airKick: { clip: 'front_kick_01', from: 0.35, to: 1.25, loop: false, pin: 'xyz' },
  slam: { clip: 'chop', from: 1.7, to: 2.7, loop: false },
  dash: { clip: 'slash', from: 1.8, to: 2.6, loop: false },
  throw: { clip: 'box_03', from: 0.4, to: 1.05, loop: false },
  block: { clip: 'hit_to_body_01', from: 0.15, to: 0.35, loop: false },
  parry: { clip: 'box_03', from: 0.45, to: 0.95, loop: false },
  hurt: { clip: 'hit_to_body_02', from: 0, to: 1.0, loop: false },
  ko: { clip: 'defeat_03', from: 1.6, to: 4.2, loop: false },
  victory: { clip: 'swagger', from: 0, to: 3.6, loop: true },
  taunt: { clip: 'laugh_01', from: 0, to: 5.5, loop: false },
};
