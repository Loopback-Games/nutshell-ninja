import { MathUtils } from 'three';
import { SIM_HZ } from '../sim/loop';
import type { MoveName } from '../sim/moves';
import { HURT_TICKS, THROW_ANIM_TICKS, type Player } from '../sim/player';
import { KO_LIE_TICKS } from '../sim/sim';
import { TUNING } from '../sim/tuning';
import type { AnimKey } from './clip-map';

export interface PlayerCue {
  key: 'land' | 'parry' | 'flip';
  ticks: number;
}

interface Pose {
  key: AnimKey;
  fade: number;
  phase?: number;
}

// Peak reach of the striking hand, foot or blade, as a fraction of each trimmed clip.
const CONTACT: Record<MoveName, number> = {
  light1: 0.5,
  light2: 0.64,
  light3: 0.49,
  kick: 9 / 24,
  roundhouse: 13 / 24,
  heavy: 11 / 24,
  launcher: 13 / 24,
  air1: 0.5,
  air2: 0.64,
  airKick: 9 / 24,
  slam: 10 / 24,
  dash: 8 / 24,
};

const FLIP_TICKS = Math.round((TUNING.doubleJumpVel / TUNING.gravity) * SIM_HZ);

/** One-shots follow simulation ticks. Loops and held poses use the mixer clock. */
export function animForPlayer(p: Player, cue?: PlayerCue, won = false): Pose {
  const freeHands =
    p.state === 'idle' ||
    p.state === 'run' ||
    p.state === 'jump' ||
    p.state === 'fall' ||
    p.state === 'glide';
  if (freeHands && (p.throwAnim > 0 || p.bombCharge >= 0)) {
    const release = p.bombCharge >= 0 ? 0 : 1 - p.throwAnim / THROW_ANIM_TICKS;
    return { key: 'throw', fade: 0.04, phase: 0.2 + 0.8 * release };
  }
  const moving = p.state === 'idle' || p.state === 'run';
  if (cue?.key === 'parry' && cue.ticks < 20 && (moving || p.state === 'block')) {
    return { key: 'parry', fade: 0.025, phase: 0.25 + 0.75 * (cue.ticks / 20) };
  }
  if (cue?.key === 'land' && p.state === 'idle' && cue.ticks < 18) {
    return { key: 'land', fade: 0.035, phase: cue.ticks / 18 };
  }
  // A short tap can start the fall before the somersault has finished.
  if (cue?.key === 'flip' && cue.ticks < FLIP_TICKS && p.state === 'fall') {
    return { key: 'flip', fade: 0.045, phase: cue.ticks / FLIP_TICKS };
  }

  const age = p.stateTicks;
  switch (p.state) {
    case 'idle':
      if (won) return { key: 'taunt', fade: 0.18 };
      return { key: age % (24 * SIM_HZ) >= 9 * SIM_HZ ? 'idleLook' : 'idle', fade: 0.14 };
    case 'run':
      return { key: 'run', fade: 0.075 };
    case 'jump':
      return { key: p.body.vy > 0 ? 'jump' : 'fall', fade: 0.06 };
    case 'doubleJump':
      return { key: 'flip', fade: 0.045, phase: age / FLIP_TICKS };
    case 'dodge':
      return { key: 'dodge', fade: 0.04, phase: age / TUNING.dodgeTicks };
    case 'slide':
      return { key: 'slide', fade: 0.055, phase: age / TUNING.slideTicks };
    case 'hurt':
      return { key: 'hurt', fade: 0.035, phase: age / HURT_TICKS };
    case 'ko':
      return { key: 'ko', fade: 0.06, phase: age / (KO_LIE_TICKS * 0.85) };
    case 'attack': {
      const move = p.move;
      const hit = move?.hits[0];
      if (!move || !hit) return { key: 'light1', fade: 0.035 };
      // Meet the first active tick with full extension, then use the rest for follow-through.
      const contact = CONTACT[move.name];
      const phase =
        p.moveTick < hit.from
          ? contact * (p.moveTick / hit.from)
          : contact + (1 - contact) * ((p.moveTick - hit.from) / (move.totalTicks - hit.from));
      return { key: move.anim, fade: 0.03, phase };
    }
    case 'block':
    case 'throw':
      return { key: p.state, fade: 0.04 };
    case 'wallCling':
    case 'glide':
    case 'fall':
      return { key: p.state, fade: 0.09 };
  }
}

// The roundhouse turns her once around, so the second kick comes out of a spin.
const SPIN_START = 8;
const SPIN_END = 32;

/** Extra yaw for the current move, in radians: a full turn through the roundhouse, else 0. */
export function spinFor(p: Player): number {
  if (p.state !== 'attack' || p.move?.name !== 'roundhouse') return 0;
  const t = MathUtils.clamp((p.stateTicks - SPIN_START) / (SPIN_END - SPIN_START), 0, 1);
  return p.facing * 2 * Math.PI * MathUtils.smoothstep(t, 0, 1);
}

/** Moves that swing the weapon (not kicks), and the one that stabs with it. */
const WEAPON_MOVES: ReadonlySet<MoveName> = new Set([
  'light1',
  'light2',
  'light3',
  'air1',
  'air2',
  'heavy',
  'slam',
  'dash',
]);
const THRUSTS: ReadonlySet<MoveName> = new Set(['light3']);

/** How the held weapon should look this frame: a swing trail, and the blade along the arm. */
export function weaponCueFor(p: Player): { swinging: boolean; thrust: number } {
  const name = p.state === 'attack' ? p.move?.name : undefined;
  return {
    swinging: name !== undefined && WEAPON_MOVES.has(name),
    thrust: name !== undefined && THRUSTS.has(name) ? 1 : 0,
  };
}
