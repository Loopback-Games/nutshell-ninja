import { approach, bodyBox, moveBody, type Body } from './body';
import { overlaps, type Box, type CollisionWorld } from './collision';
import type { Vec2 } from './level';
import { DT } from './loop';
import type { Sim } from './sim';
import { TUNING } from './tuning';

/** From this many air hits on, hits stop lifting a juggled target. */
export const JUGGLE_LIMIT = 6;
const JUGGLE_GRAVITY = TUNING.gravity * 0.6;
/** A grounded target only gets real lift from a launching move. */
const MAX_POP_WITHOUT_LAUNCH = 3.5;
const HITSTUN_FRICTION = 30;

export type Defense = 'parry' | 'block' | null;

export interface Hurtable {
  id: number;
  body: Body;
  facing: 1 | -1;
  health: number;
  invulnerable: boolean;
  juggle: number;
  hitstun: number;
  /** True when a shell or guard on that side (+1: attack from the right) absorbs the hit. */
  shield?: (fromDir: 1 | -1, attack: Attack) => boolean;
  /** The player's parry and block. */
  defend?: (attack: Attack, fromDir: 1 | -1) => Defense;
  /** Takes damage without being knocked back or stunned (a boss between staggers). */
  readonly superArmor?: boolean;
}

/** Anything the sim updates besides the player: enemies and the boss. */
export interface Actor extends Hurtable {
  readonly team: 'enemy';
  /** Ticks left in a parry stun; an actor attacks nothing while stunned. */
  stunned: number;
  /** Set once the actor should leave the sim (after its KO plays out). */
  removed?: boolean;
  /** Ticks left of puffball confusion: no attacks, aimless wandering. */
  confused?: number;
  /** Puffball smoke reached the actor; keep it confused at least this long. */
  confuse?(ticks: number): void;
  update(sim: Sim): void;
  attacks(sim: Sim): Attack[];
  /** Reacts to a landed hit and returns the damage it actually takes. */
  onHit?(attack: Attack, damage: number): number;
  /** Handles its own parry reaction; without it a parried actor is stunned. */
  onParried?(): void;
}

export interface Attack {
  ownerId: number;
  team: 'player' | 'enemy';
  box: Box;
  damage: number;
  /** World space. */
  knockback: Vec2;
  hitstopTicks: number;
  launches: boolean;
  hitId: number;
  parryable: boolean;
  /** Sim tick the attack became active; the parry window counts back from it. */
  activeFromTick: number;
  /** Ignores a held block (boss attacks). A parry still works if `parryable`. */
  unblockable?: boolean;
  /** A bomb blast: flips shelled enemies whatever side it comes from. */
  explosive?: boolean;
  /** A low slide: gets under a shell and trips (flips) shelled enemies. */
  trips?: boolean;
  /** Overrides the damage-based hitstun (a shuriken's short flinch). */
  hitstun?: number;
  /** Knocks the target away from this x, whichever side it is on (a spin kick). */
  pushFromX?: number;
}

export interface HitEvent {
  attackerId: number;
  targetId: number;
  hitId: number;
  damage: number;
  parried: boolean;
  blocked: boolean;
  shielded: boolean;
}

/** Each (attacker, hitId, target) lands at most once; `already` carries that across ticks. */
export function resolveHits(
  attacks: readonly Attack[],
  targets: readonly Hurtable[],
  already: Set<string>,
): HitEvent[] {
  const out: HitEvent[] = [];
  for (const a of attacks) {
    for (const t of targets) {
      if (t.id === a.ownerId || t.health <= 0) continue;
      const key = `${a.ownerId}:${a.hitId}:${t.id}`;
      if (already.has(key) || t.invulnerable) continue;
      if (!overlaps(a.box, bodyBox(t.body))) continue;
      already.add(key);
      const fromDir: 1 | -1 = (a.box.minX + a.box.maxX) / 2 >= t.body.x ? 1 : -1;
      const defense = t.defend?.(a, fromDir) ?? null;
      const parried = defense === 'parry';
      const blocked = defense === 'block';
      const shielded = !parried && !blocked && (t.shield?.(fromDir, a) ?? false);
      const damage = parried || shielded ? 0 : blocked ? Math.ceil(a.damage / 2) : a.damage;
      out.push({
        attackerId: a.ownerId,
        targetId: t.id,
        hitId: a.hitId,
        damage,
        parried,
        blocked,
        shielded,
      });
    }
  }
  return out;
}

export function hitstunFor(damage: number): number {
  return 12 + damage * 8;
}

/** Knockback, hitstun and juggle bookkeeping for a hit that landed. */
export function applyKnockback(t: Hurtable, a: Attack): void {
  if (t.superArmor) return;
  const airborne = !t.body.grounded;
  if (airborne) t.juggle++;
  let ky = a.knockback.y;
  if (!airborne && !a.launches) ky = Math.min(ky, MAX_POP_WITHOUT_LAUNCH);
  if (t.juggle >= JUGGLE_LIMIT) ky = Math.min(ky, 0);
  t.body.vx =
    a.pushFromX === undefined
      ? a.knockback.x
      : Math.abs(a.knockback.x) * (t.body.x < a.pushFromX ? -1 : 1);
  t.body.vy = ky;
  if (ky > 0) t.body.grounded = false;
  t.hitstun = Math.max(t.hitstun, a.hitstun ?? hitstunFor(a.damage));
}

/** One tick of a target in hitstun: floaty juggle gravity aloft, friction on the ground. */
export function hitPhysics(
  t: Hurtable,
  world: CollisionWorld,
  move: () => void = () => moveBody(t.body, world, DT),
): void {
  const b = t.body;
  if (!b.grounded) {
    b.vy = Math.max(b.vy - JUGGLE_GRAVITY * DT, -TUNING.maxFall);
    t.hitstun = Math.max(t.hitstun, 1);
  } else {
    b.vx = approach(b.vx, 0, HITSTUN_FRICTION * DT);
    t.hitstun--;
    if (t.hitstun <= 0) {
      t.hitstun = 0;
      t.juggle = 0;
    }
  }
  move();
}
