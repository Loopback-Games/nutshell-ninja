import { CollisionWorld } from './collision';
import { ACTION_BIT, nextFrame, type Action } from './input';
import type { LevelDef, Vec2 } from './level';
import { Player } from './player';

/** Every script gives up after this many ticks (3 s). */
export const REACH_TICKS = 360;
/** Arrival: grounded within this of the target, on both axes. */
export const REACH_TOLERANCE = 0.5;
const JUMP_DELAYS = [0, 6, 12, 18] as const;
/** A tap jump is held this long: past the apex, so it isn't cut short. */
const FULL_JUMP_HOLD = 40;

export type Script =
  'jump' | 'glide' | 'double' | 'doubleGlide' | 'wallFlip' | 'wallKeep' | 'slide';
const SCRIPTS: readonly Script[] = [
  'jump',
  'glide',
  'double',
  'doubleGlide',
  'wallFlip',
  'wallKeep',
  'slide',
];

export interface ScriptState {
  dir: 1 | -1;
  jumpedAt: number;
  doubled: boolean;
  /** Whether jump was held on the previous tick, so wall presses get a fresh edge. */
  prevJump: boolean;
  /** Whether the player has reached the target's x once; from then on it steers onto it. */
  passed: boolean;
}

/** The buttons a script holds on tick t, given the player's state after the previous tick. */
export function held(
  script: Script,
  k: number,
  t: number,
  p: Player,
  s: ScriptState,
  to: Vec2,
): Action[] {
  const b = p.body;
  // Like a player, stop pushing once over the target and steer back onto it, so a long jump or
  // glide doesn't overshoot.
  if (!script.startsWith('wall') && (b.x - to.x) * s.dir > -0.1) s.passed = true;
  const past = s.passed;
  const dx = to.x - b.x;
  const steer: Action[] = Math.abs(dx) <= 0.1 ? [] : [dx > 0 ? 'right' : 'left'];
  const out: Action[] = past ? steer : [s.dir === 1 ? 'right' : 'left'];
  if (script === 'slide') {
    if (t === k) out.push('down', 'dodge');
    return out;
  }
  if (t === k) {
    out.push('jump');
    s.jumpedAt = t;
    return out;
  }
  if (t < k) return out;
  const since = t - s.jumpedAt;
  switch (script) {
    case 'jump':
      if (since < FULL_JUMP_HOLD) out.push('jump');
      break;
    case 'glide':
      // Glide until over the target, then drop onto it.
      if (!past) out.push('jump');
      break;
    case 'double':
    case 'doubleGlide': {
      const glide = script === 'doubleGlide';
      if (!s.doubled && !b.grounded && b.vy <= 0 && since > 1) {
        // Release for one tick, then press again at the apex.
        if (s.jumpedAt !== -2) {
          s.jumpedAt = -2;
          break;
        }
        s.doubled = true;
        s.jumpedAt = t;
        out.push('jump');
        break;
      }
      if (s.jumpedAt === -2) break;
      if ((glide && !past) || since < FULL_JUMP_HOLD) out.push('jump');
      break;
    }
    case 'wallFlip':
    case 'wallKeep': {
      // On a wall: release for a tick if needed, then press to kick off. In the air: hold
      // jump while rising for full height.
      if (!b.grounded && b.wall !== 0) {
        if (s.prevJump) break;
        if (script === 'wallFlip') s.dir = b.wall === 1 ? -1 : 1;
        out.splice(0, out.length, s.dir === 1 ? 'right' : 'left');
        out.push('jump');
        break;
      }
      if (b.vy > 0) out.push('jump');
      break;
    }
  }
  return out;
}

function runScript(
  world: CollisionWorld,
  from: Vec2,
  to: Vec2,
  script: Script,
  k: number,
  dir: 1 | -1,
): boolean {
  const p = new Player(from.x, from.y);
  p.facing = dir;
  const s: ScriptState = { dir, jumpedAt: -1, doubled: false, prevJump: false, passed: false };
  let prev = 0;
  // Settle onto the ground first so the jump starts grounded.
  p.updateMovement(nextFrame(0, 0, 0), world);
  for (let t = 0; t < REACH_TICKS; t++) {
    const mask = held(script, k, t, p, s, to).reduce((m, a) => m | ACTION_BIT[a], 0);
    s.prevJump = (mask & ACTION_BIT.jump) !== 0;
    const axis = (mask & ACTION_BIT.right ? 1 : 0) - (mask & ACTION_BIT.left ? 1 : 0);
    p.updateMovement(nextFrame(prev, mask, axis), world);
    prev = mask;
    const b = p.body;
    if (b.hazard !== null) return false;
    if (
      b.grounded &&
      Math.abs(b.x - to.x) <= REACH_TOLERANCE &&
      Math.abs(b.y - to.y) <= REACH_TOLERANCE
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the real Player can get from `from` to `to` (both standing spots) on the level's
 * colliders with one of a fixed set of input scripts: run plus a jump on tick 0, 6, 12 or 18,
 * held for a full jump, held to glide, with a double jump at the apex (optionally gliding), a
 * wall-jump chain (flipping or keeping direction), or a slide; in both directions. Water and
 * thorns count as failure.
 */
export function canReach(
  l: LevelDef,
  from: Vec2,
  to: Vec2,
  world = new CollisionWorld(l.colliders),
): boolean {
  return findScript(l, from, to, world) !== null;
}

/** The first input script that gets from `from` to `to`, as canReach searches them. */
export function findScript(
  l: LevelDef,
  from: Vec2,
  to: Vec2,
  world = new CollisionWorld(l.colliders),
): { script: Script; k: number; dir: 1 | -1 } | null {
  for (const dir of [1, -1] as const) {
    for (const script of SCRIPTS) {
      for (const k of JUMP_DELAYS) {
        if (runScript(world, from, to, script, k, dir)) return { script, k, dir };
      }
    }
  }
  return null;
}
