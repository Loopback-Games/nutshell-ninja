import { bodyBox } from './body';
import type { PickupKind, Vec2 } from './level';
import type { Sim } from './sim';
import { addAmmo, type AmmoKind } from './throwables';

export const PICKUP_RADIUS = 0.6;
export const BERRY_SCORE = 10;
/** One acorn of health: two half-points. */
export const ACORN_HEAL = 2;
/** How close (horizontally) the player must come to a checkpoint post to light it. */
export const CHECKPOINT_REACH = 0.6;

export interface PickupState {
  /** Index into the level's pickup list; scrolls are reported by it. */
  readonly index: number;
  readonly kind: PickupKind;
  readonly x: number;
  readonly y: number;
  collected: boolean;
}

export interface Checkpoint {
  id: string;
  x: number;
  y: number;
}

const AMMO: Partial<Record<PickupKind, AmmoKind>> = {
  bombChestnut: 'chestnut',
  bombPinecone: 'pinecone',
  bombPuffball: 'puffball',
  shurikens: 'shurikens',
};

/** Distance from a point to the player's body box (0 inside it). */
export function distanceToPlayer(sim: Sim, at: Vec2): number {
  const b = bodyBox(sim.player.body);
  const nx = Math.min(Math.max(at.x, b.minX), b.maxX);
  const ny = Math.min(Math.max(at.y, b.minY), b.maxY);
  return Math.hypot(nx - at.x, ny - at.y);
}

/** Applies a pickup to the player. False when it can't be taken (that ammo is full). */
export function applyPickup(sim: Sim, p: PickupState): boolean {
  const player = sim.player;
  switch (p.kind) {
    case 'berry':
      sim.score += BERRY_SCORE;
      return true;
    case 'scroll':
      sim.scrolls.push(p.index);
      sim.scrolls.sort((a, b) => a - b);
      return true;
    case 'acorn':
      player.health = Math.min(player.maxHealth, player.health + ACORN_HEAL);
      return true;
    case 'nunchaku':
      player.hasNunchaku = true;
      return true;
    default: {
      const ammo = AMMO[p.kind];
      return ammo !== undefined && addAmmo(player.inventory, ammo);
    }
  }
}

/** Collects every pickup within reach this tick. */
export function collectPickups(sim: Sim): void {
  for (const p of sim.pickups) {
    if (p.collected || distanceToPlayer(sim, p) > PICKUP_RADIUS) continue;
    if (!applyPickup(sim, p)) continue;
    p.collected = true;
    sim.emit('pickup', p.x, p.y, { kind: p.kind, index: p.index });
  }
}

/** Lights the checkpoint the player is touching, if it isn't the active one already. */
export function touchCheckpoints(sim: Sim): void {
  const b = sim.player.body;
  for (const c of sim.level.checkpoints) {
    if (c.id === sim.checkpoint.id) continue;
    if (Math.abs(b.x - c.x) > CHECKPOINT_REACH || b.y < c.y - 0.5 || b.y > c.y + 2.5) continue;
    sim.checkpoint = { id: c.id, x: c.x, y: c.y };
    sim.emit('checkpoint', c.x, c.y, { id: c.id });
  }
}
