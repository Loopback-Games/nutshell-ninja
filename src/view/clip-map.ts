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
  | 'heavy'
  | 'launcher'
  | 'air1'
  | 'air2'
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
}

/**
 * Hazel's map. Strike times were measured from the clips (hand or foot furthest forward of
 * the hips) and each range is cut so the strike sits roughly where the move's frame data puts
 * its active window. Sheets: tools/blender/render_clips.py.
 */
export const HAZEL_CLIPS: Record<AnimKey, ClipRange> = {
  idle: { clip: 'idle', from: 0, to: 15.3, loop: true },
  idleLook: { clip: 'look_around', from: 0, to: 15.5, loop: true },
  run: { clip: 'run', from: 0, to: 1.25, loop: true },
  jump: { clip: 'jump', from: 0.45, to: 0.75, loop: false, pin: 'xyz' },
  fall: { clip: 'jump_down', from: 1.55, to: 1.95, loop: false, pin: 'xyz' },
  land: { clip: 'jump_down', from: 2.2, to: 2.8, loop: false },
  flip: { clip: 'flip', from: 1.3, to: 2.55, loop: false, pin: 'xyz' },
  wallCling: { clip: 'climb', from: 2.15, to: 2.65, loop: true, pin: 'xyz' },
  glide: { clip: 'dive', from: 1.2, to: 1.35, loop: false, pin: 'xyz' },
  dodge: { clip: 'dive', from: 1.1, to: 2.45, loop: false },
  slide: { clip: 'dive', from: 1.75, to: 2.1, loop: false },
  light1: { clip: 'box_01', from: 0.3, to: 0.95, loop: false },
  light2: { clip: 'box_03', from: 0.4, to: 1.05, loop: false },
  light3: { clip: 'box_02', from: 2.15, to: 2.75, loop: false },
  heavy: { clip: 'slash', from: 1.55, to: 2.75, loop: false },
  launcher: { clip: 'front_kick_02', from: 0.6, to: 1.3, loop: false },
  air1: { clip: 'box_01', from: 0.35, to: 0.85, loop: false, pin: 'xyz' },
  air2: { clip: 'front_kick_01', from: 0.35, to: 1.25, loop: false, pin: 'xyz' },
  slam: { clip: 'chop', from: 1.7, to: 2.7, loop: false },
  dash: { clip: 'slash', from: 1.8, to: 2.6, loop: false },
  throw: { clip: 'box_03', from: 0.4, to: 1.05, loop: false },
  block: { clip: 'hit_to_body_01', from: 0.15, to: 0.35, loop: false },
  parry: { clip: 'box_03', from: 0.45, to: 0.95, loop: false },
  hurt: { clip: 'hit_to_body_02', from: 0, to: 1.0, loop: false },
  ko: { clip: 'defeat_03', from: 0.9, to: 3.2, loop: false },
  victory: { clip: 'swagger', from: 0, to: 3.6, loop: true },
  taunt: { clip: 'laugh_01', from: 0, to: 5.5, loop: false },
};
