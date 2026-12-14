import { bodyBox, moveBody, approach, type Body } from './body';
import { overlaps, slopeHeight, type Box, type CollisionWorld } from './collision';
import type { Attack } from './combat';
import type { Vec2 } from './level';
import { DT } from './loop';
import type { Rng } from './rng';
import type { Sim } from './sim';
import type { ThrowKind } from './stats';
import { TUNING } from './tuning';

export type BombKind = 'chestnut' | 'pinecone' | 'puffball';
export type AmmoKind = 'shurikens' | BombKind;
/** What a defeated enemy can leave behind: ammo, or an acorn that heals. */
export type DropKind = AmmoKind | 'acorn';
export const PROJECTILE_KINDS = [
  'shuriken',
  'stinger',
  'persimmon',
  'chestnut',
  'pinecone',
  'puffball',
  'bomblet',
] as const;
export type ProjectileKind = (typeof PROJECTILE_KINDS)[number];

export interface Inventory {
  shurikens: number;
  bombs: Record<BombKind, number>;
}

export const INVENTORY_MAX: Inventory = {
  shurikens: 10,
  bombs: { chestnut: 5, pinecone: 3, puffball: 2 },
};
export const INVENTORY_START: Inventory = {
  shurikens: 10,
  bombs: { chestnut: 3, pinecone: 1, puffball: 1 },
};
export const AMMO_KINDS: readonly AmmoKind[] = [
  'shurikens',
  'chestnut',
  'pinecone',
  'puffball',
];
/** How much one pickup of each kind restores. */
export const AMMO_PICKUP: Readonly<Record<AmmoKind, number>> = {
  shurikens: 5,
  chestnut: 1,
  pinecone: 1,
  puffball: 1,
};
/** One acorn of health (two half-points): what a healing acorn restores. */
export const ACORN_HEAL = 2;
/** Chance a defeated enemy leaves a drop. */
export const DROP_CHANCE = 0.35;
/** When Hazel is missing health, this share of drops are healing acorns instead of ammo. */
export const HEAL_DROP_SHARE = 0.5;

/** What a defeated enemy drops, if anything. `hurt`: Hazel is below full health. */
export function rollDrop(rng: Rng, hurt: boolean): DropKind | null {
  if (rng.next() >= DROP_CHANCE) return null;
  if (hurt && rng.next() < HEAL_DROP_SHARE) return 'acorn';
  return AMMO_KINDS[rng.int(0, AMMO_KINDS.length)] ?? 'shurikens';
}

/** Projectile hit ids start here, so they never collide with melee hit ids. */
export const PROJECTILE_HIT_BASE = 1_000_000;

export const SHURIKEN = { speed: 22, damage: 1, flinchTicks: 12, lifeTicks: 90 } as const;
export const STINGER = { speed: 9, damage: 1, lifeTicks: 180 } as const;
/** A parried stinger flies back at its owner like this. */
export const REFLECTED_STINGER = { speed: 14, damage: 3 } as const;
export const BOMB_GRAVITY = 30;
export const MAX_CHARGE_TICKS = 96;
const LAUNCH_ANGLE = (50 * Math.PI) / 180;
const CHESTNUT = { fuse: 144, radius: 2.2, damage: 4, knockback: 10 } as const;
const BOMBLET = { speed: 7, radius: 1.4, damage: 2, knockback: 6, fuse: 120 } as const;
const PINECONE_FUSE = 240;
const PUFFBALL_FUSE = 60;
export const CLOUD = { radius: 3, ticks: 480 } as const;
/** A confused enemy stays confused this long after leaving a cloud. */
export const CONFUSE_LINGER_TICKS = 30;
const BOUNCE = 0.35;
const ROLL_FRICTION = 8;

const RADIUS: Readonly<Record<ProjectileKind, number>> = {
  shuriken: 0.12,
  stinger: 0.1,
  persimmon: 0.15,
  chestnut: 0.16,
  pinecone: 0.18,
  puffball: 0.2,
  bomblet: 0.1,
};

/** What the player asks the sim to spawn; y is the projectile's bottom. */
export interface ThrowSpec {
  kind: 'shuriken' | BombKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Cloud {
  x: number;
  y: number;
  radius: number;
  ticks: number;
}

/** Adds one pickup's worth of ammo, capped at INVENTORY_MAX. False if already full. */
export function addAmmo(inv: Inventory, kind: AmmoKind, amount = AMMO_PICKUP[kind]): boolean {
  if (kind === 'shurikens') {
    if (inv.shurikens >= INVENTORY_MAX.shurikens) return false;
    inv.shurikens = Math.min(INVENTORY_MAX.shurikens, inv.shurikens + amount);
    return true;
  }
  if (inv.bombs[kind] >= INVENTORY_MAX.bombs[kind]) return false;
  inv.bombs[kind] = Math.min(INVENTORY_MAX.bombs[kind], inv.bombs[kind] + amount);
  return true;
}

/** Throw velocity for a bomb charged for `chargeTicks` (clamped to 0..96): speed 7..15 at 50°. */
export function bombLaunchVelocity(chargeTicks: number, facing: 1 | -1): Vec2 {
  const c = Math.min(MAX_CHARGE_TICKS, Math.max(0, chargeTicks)) / MAX_CHARGE_TICKS;
  const speed = 7 + 8 * c;
  return { x: facing * speed * Math.cos(LAUNCH_ANGLE), y: speed * Math.sin(LAUNCH_ANGLE) };
}

type Contact = 'none' | 'floor' | 'wall' | 'ceiling';

function blocked(
  world: CollisionWorld,
  box: Box,
  prevBottom: number,
  falling: boolean,
): boolean {
  const cx = (box.minX + box.maxX) / 2;
  for (const c of world.query(box)) {
    if (c.kind === 'solid') {
      if (overlaps(c.box, box)) return true;
    } else if (c.kind === 'oneway') {
      if (
        falling &&
        prevBottom >= c.box.maxY - 1e-4 &&
        box.minY < c.box.maxY &&
        c.box.minX < box.maxX &&
        c.box.maxX > box.minX
      )
        return true;
    } else if (c.kind === 'slope') {
      const h = slopeHeight(c, cx);
      if (h !== null && box.minY < h) return true;
    }
  }
  return false;
}

function makeBody(kind: ProjectileKind, x: number, y: number, vx: number, vy: number): Body {
  const r = RADIUS[kind];
  return {
    x,
    y,
    vx,
    vy,
    halfW: r,
    height: 2 * r,
    grounded: false,
    wall: 0,
    onOneWay: false,
    hazard: null,
  };
}

/** One tick of ballistic flight, X then Y. Shared by projectiles and the aiming arc. */
function flyStep(b: Body, gravity: number, world: CollisionWorld): Contact {
  b.vy = Math.max(b.vy - gravity * DT, -TUNING.maxFall);
  let contact: Contact = 'none';
  const nx = b.x + b.vx * DT;
  if (blocked(world, bodyBox(b, nx, b.y), b.y, false)) contact = 'wall';
  else b.x = nx;
  const ny = b.y + b.vy * DT;
  const falling = b.vy <= 0;
  if (blocked(world, bodyBox(b, b.x, ny), b.y, falling)) {
    if (falling) {
      const top = world.surfaceUnder(b.x - b.halfW, b.x + b.halfW, b.x, b.y + 1e-3, ny - 1e-3);
      if (top !== null) b.y = top;
      contact = 'floor';
    } else if (contact === 'none') {
      contact = 'ceiling';
    }
  } else {
    b.y = ny;
  }
  b.grounded = contact === 'floor';
  return contact;
}

/**
 * The flight path of a chestnut bomb thrown with velocity v from `from` (its bottom-center),
 * up to and including its first contact. Points are the bomb's center.
 */
export function predictArc(v: Vec2, from: Vec2, world: CollisionWorld, steps: number): Vec2[] {
  const b = makeBody('chestnut', from.x, from.y, v.x, v.y);
  const r = RADIUS.chestnut;
  const out: Vec2[] = [{ x: b.x, y: b.y + r }];
  for (let i = 0; i < steps; i++) {
    const contact = flyStep(b, BOMB_GRAVITY, world);
    out.push({ x: b.x, y: b.y + r });
    if (contact !== 'none') break;
  }
  return out;
}

function center(b: Body): Vec2 {
  return { x: b.x, y: b.y + b.height / 2 };
}

/** Damages and knocks back every enemy within `radius` of (x, y). */
export function explode(
  sim: Sim,
  source: Projectile,
  spec: { radius: number; damage: number; knockback: number; launches: boolean },
): void {
  const c = center(source.body);
  const r = spec.radius;
  const box: Box = { minX: c.x - r, maxX: c.x + r, minY: c.y - r, maxY: c.y + r };
  for (const a of sim.actors) {
    if (a.health <= 0 || a.invulnerable) continue;
    const ab = bodyBox(a.body);
    const nx = Math.min(Math.max(c.x, ab.minX), ab.maxX);
    const ny = Math.min(Math.max(c.y, ab.minY), ab.maxY);
    if (Math.hypot(nx - c.x, ny - c.y) > r) continue;
    const t = center(a.body);
    let dx = t.x - c.x;
    if (Math.abs(dx) < 1e-3) dx = a.facing === 1 ? -1e-3 : 1e-3;
    const dy = Math.max(0, t.y - c.y) + 0.6;
    const len = Math.hypot(dx, dy);
    const atk: Attack = {
      ownerId: sim.player.id,
      team: 'player',
      box,
      damage: spec.damage,
      knockback: { x: (dx / len) * spec.knockback, y: (dy / len) * spec.knockback },
      hitstopTicks: 8,
      launches: spec.launches,
      hitId: PROJECTILE_HIT_BASE + source.id,
      parryable: false,
      activeFromTick: sim.tick,
      explosive: true,
    };
    sim.landHit(a, atk, spec.damage, 'bomb');
  }
  sim.emit('explode', c.x, c.y, { kind: source.kind, radius: r });
}

/** A thrown object: shurikens and stingers fly straight; bombs arc, bounce and go off. */
export class Projectile {
  readonly body: Body;
  fuse: number;
  age = 0;
  removed = false;
  damage: number;
  /** The run-stats throw this came from (a pinecone's bomblets share it); -1 if not Hazel's. */
  throwId = -1;
  throwKind: ThrowKind | null = null;

  constructor(
    readonly id: number,
    readonly kind: ProjectileKind,
    public team: 'player' | 'enemy',
    readonly ownerId: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
  ) {
    this.body = makeBody(kind, x, y, vx, vy);
    this.damage = kind === 'stinger' ? STINGER.damage : SHURIKEN.damage;
    this.fuse =
      kind === 'chestnut'
        ? CHESTNUT.fuse
        : kind === 'pinecone'
          ? PINECONE_FUSE
          : kind === 'puffball'
            ? PUFFBALL_FUSE
            : kind === 'bomblet'
              ? BOMBLET.fuse
              : kind === 'stinger' || kind === 'persimmon'
                ? STINGER.lifeTicks
                : SHURIKEN.lifeTicks;
  }

  get straight(): boolean {
    return this.kind === 'shuriken' || this.kind === 'stinger';
  }

  /** Sends a parried projectile back at `to` on the player's team. */
  reflect(to: Vec2, speed: number, damage: number): void {
    const c = center(this.body);
    const dx = to.x - c.x;
    const dy = to.y - c.y;
    const len = Math.hypot(dx, dy) || 1;
    this.team = 'player';
    this.damage = damage;
    this.body.vx = (dx / len) * speed;
    this.body.vy = (dy / len) * speed;
    this.fuse = STINGER.lifeTicks;
    this.removed = false;
  }

  /**
   * The hitbox of a direct hit; bombs hurt by exploding instead. It is live
   * from `tick` on, so a parry has to be timed against its arrival, not its launch.
   */
  attack(tick: number): Attack | null {
    if ((!this.straight && this.kind !== 'persimmon') || this.removed) return null;
    const dir = this.body.vx >= 0 ? 1 : -1;
    return {
      ownerId: this.team === 'player' ? 0 : this.ownerId,
      team: this.team,
      box: bodyBox(this.body),
      damage: this.damage,
      knockback: { x: dir * 1.5, y: 0 },
      hitstopTicks: 2,
      launches: false,
      hitId: PROJECTILE_HIT_BASE + this.id,
      parryable: true,
      activeFromTick: tick,
      hitstun: SHURIKEN.flinchTicks,
    };
  }

  update(sim: Sim): void {
    if (this.removed) return;
    this.age++;
    this.fuse--;
    const b = this.body;
    if (this.straight || this.kind === 'persimmon') {
      const gravity = this.kind === 'persimmon' && this.team === 'enemy' ? BOMB_GRAVITY : 0;
      if (flyStep(b, gravity, sim.world) !== 'none') {
        this.removed = true;
        sim.emit('stick', b.x, b.y + b.halfW, { kind: this.kind });
      } else if (this.fuse <= 0) {
        this.removed = true;
      }
      return;
    }

    const vyBefore = b.vy - BOMB_GRAVITY * DT;
    const contact = flyStep(b, BOMB_GRAVITY, sim.world);
    const touchesEnemy =
      this.team === 'player' &&
      sim.actors.some((a) => a.health > 0 && overlaps(bodyBox(a.body), bodyBox(b)));

    switch (this.kind) {
      case 'chestnut':
        this.bounce(contact, vyBefore);
        if (touchesEnemy || this.fuse <= 0) this.detonate(sim, { ...CHESTNUT, launches: true });
        break;
      case 'bomblet':
        if ((contact !== 'none' && this.age > 2) || touchesEnemy || this.fuse <= 0) {
          this.detonate(sim, { ...BOMBLET, launches: false });
        }
        break;
      case 'pinecone':
        if (contact !== 'none' || touchesEnemy || this.fuse <= 0) this.split(sim);
        break;
      case 'puffball':
        if (contact === 'floor' || this.fuse <= 0) {
          this.removed = true;
          const c = center(b);
          sim.clouds.push({ x: c.x, y: c.y, radius: CLOUD.radius, ticks: CLOUD.ticks });
          sim.emit('cloud', c.x, c.y, { radius: CLOUD.radius });
        } else {
          this.bounce(contact, vyBefore);
        }
        break;
      default:
        break;
    }
  }

  private bounce(contact: Contact, vyBefore: number): void {
    const b = this.body;
    if (contact === 'wall') b.vx = -b.vx * 0.4;
    if (contact === 'floor') {
      b.vy = vyBefore < -3 ? -vyBefore * BOUNCE : 0;
      b.vx = approach(b.vx, 0, ROLL_FRICTION * DT);
    }
    if (contact === 'ceiling') b.vy = 0;
  }

  private detonate(
    sim: Sim,
    spec: { radius: number; damage: number; knockback: number; launches: boolean },
  ): void {
    this.removed = true;
    explode(sim, this, spec);
  }

  private split(sim: Sim): void {
    this.removed = true;
    const c = center(this.body);
    for (const deg of [-30, 0, 30]) {
      const a = (deg * Math.PI) / 180;
      const bomblet = sim.addProjectile(
        'bomblet',
        'player',
        sim.player.id,
        c.x,
        c.y,
        Math.sin(a) * BOMBLET.speed,
        Math.cos(a) * BOMBLET.speed,
      );
      bomblet.throwId = this.throwId;
      bomblet.throwKind = this.throwKind;
    }
    sim.emit('split', c.x, c.y);
  }
}

/**
 * Left by a defeated enemy; the player collects it by touching it. Ammo stays put when that ammo
 * is full; a healing acorn is always taken.
 */
export class Drop {
  readonly body: Body;
  removed = false;

  constructor(
    readonly id: number,
    readonly kind: DropKind,
    x: number,
    y: number,
  ) {
    this.body = {
      x,
      y,
      vx: 0,
      vy: 4,
      halfW: 0.25,
      height: 0.4,
      grounded: false,
      wall: 0,
      onOneWay: false,
      hazard: null,
    };
  }

  update(sim: Sim): void {
    const b = this.body;
    if (!b.grounded) b.vy = Math.max(b.vy - TUNING.gravity * DT, -TUNING.maxFall);
    moveBody(b, sim.world, DT);
    const p = sim.player;
    if (p.state === 'ko' || !overlaps(bodyBox(b), bodyBox(p.body))) return;
    if (this.kind === 'acorn') {
      p.health = Math.min(p.maxHealth, p.health + ACORN_HEAL);
    } else if (!addAmmo(p.inventory, this.kind)) {
      return;
    }
    this.removed = true;
    sim.emit('pickup', b.x, b.y, { kind: this.kind });
  }
}
