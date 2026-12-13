import { approach } from '../body';
import type { Attack } from '../combat';
import { DT } from '../loop';
import type { Sim } from '../sim';
import { STINGER } from '../throwables';
import { Enemy } from './enemy';

export type HornetState = 'hover' | 'windup' | 'tired' | 'ko';

export const HORNET = {
  health: 3,
  /** Height above the ground it holds, plus a sine bob: inside a jump's reach. */
  hoverHeight: 2.3,
  /** Never closer than this to the ground below it. */
  minClearance: 1.5,
  bob: 0.2,
  bobTicks: 150,
  /** Horizontal distance it keeps from the player. */
  minRange: 5,
  maxRange: 7,
  idealRange: 6,
  speed: 3,
  accel: 12,
  fireEveryTicks: 264,
  windupTicks: 60,
  contactDamage: 1,
  /** After a shot it sinks to just above the ground, winded, where a standing attack lands. */
  tiredTicks: 180,
  tiredHeight: 0.15,
  tiredSpeed: 1,
  tiredSink: 6,
  /** A touch bigger than the drawn body, so a jumping slash or shuriken connects. */
  halfW: 0.4,
  height: 0.65,
  /**
   * What it moves through the world with: big enough to hold the drawn hornet, wings and all,
   * so it never pokes into a roof or wall. Hits still use the smaller body.
   */
  hull: { halfW: 0.85, below: 0.05, height: 0.93 },
} as const;

/**
 * A hovering sniper: keeps its distance and fires a stinger that a parry can send back. Each shot
 * winds it: it drops low and drifts for a moment, the opening to close in.
 */
export class Hornet extends Enemy {
  readonly kind = 'hornet' as const;
  state: HornetState = 'hover';
  protected override readonly flies = true;
  protected override readonly hull = HORNET.hull;
  /** Ticks since the last shot (or since it arrived). */
  private reload = 0;

  constructor(id: number, x: number, y: number) {
    super(id, x, y, HORNET.health, HORNET.halfW, HORNET.height);
  }

  /** 0..1 through the wind-up, for the glowing abdomen. */
  get charge(): number {
    return this.state === 'windup' ? this.stateTicks / HORNET.windupTicks : 0;
  }

  protected override strike(sim: Sim): Attack[] {
    if (this.state === 'tired') return [];
    return [this.contact(sim, HORNET.contactDamage, Math.floor(sim.tick / 120), false)];
  }

  protected override calm(): void {
    if (this.state === 'windup') this.enter('hover');
    this.reload = 0;
  }

  /** Flyers hang in the air when stunned instead of dropping. */
  protected override fall(sim: Sim): void {
    const b = this.body;
    b.vy = approach(b.vy, 0, HORNET.accel * DT);
    this.move(sim);
  }

  protected think(sim: Sim): void {
    const b = this.body;
    const p = sim.player.body;
    const mul = sim.params.enemySpeedMul;
    const side = b.x >= p.x ? 1 : -1;
    this.facing = side === 1 ? -1 : 1;

    const tired = this.state === 'tired';
    const ground = sim.world.groundHeightAt(b.x, b.y, 30) ?? this.home.y - HORNET.hoverHeight;
    const bob = Math.sin((sim.tick / HORNET.bobTicks) * Math.PI * 2) * HORNET.bob;
    let tx = b.x;
    let ty: number;
    let maxX = HORNET.speed * mul;
    let maxY = maxX;
    if (tired) {
      // Winded: no retreat, just a slow drift low over the ground.
      ty = ground + HORNET.tiredHeight + bob * 0.5;
      maxX = HORNET.tiredSpeed * mul;
      maxY = HORNET.tiredSink;
    } else {
      // Keep 5–7 units to the side of the player, holding at 6.
      const dx = Math.abs(b.x - p.x);
      if (dx < HORNET.minRange || dx > HORNET.maxRange) tx = p.x + side * HORNET.idealRange;
      // Over a drop it holds height relative to the player, so it stays in her frame.
      ty = Math.max(ground + HORNET.minClearance, p.y + HORNET.hoverHeight) + bob;
    }
    const wantVx = Math.max(-maxX, Math.min(maxX, (tx - b.x) * 2));
    const wantVy = Math.max(-maxY, Math.min(maxY, (ty - b.y) * (tired ? 6 : 3)));
    b.vx = approach(b.vx, wantVx, HORNET.accel * DT);
    b.vy = approach(b.vy, wantVy, HORNET.accel * (tired ? 2 : 1) * DT);
    this.move(sim);

    if (this.state === 'hover') {
      this.reload++;
      if (this.reload >= Math.round(HORNET.fireEveryTicks / sim.params.aggression)) {
        this.enter('windup');
      }
    } else if (this.state === 'windup' && this.stateTicks >= HORNET.windupTicks) {
      this.fire(sim);
      this.reload = 0;
      this.enter('tired');
    } else if (tired && this.stateTicks >= HORNET.tiredTicks) {
      this.enter('hover');
    }
  }

  private fire(sim: Sim): void {
    const b = this.body;
    const p = sim.player.body;
    const from = { x: b.x + this.facing * 0.2, y: b.y + 0.1 };
    const dx = p.x - from.x;
    const dy = p.y + p.height / 2 - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const r = 0.1;
    sim.addProjectile(
      'stinger',
      'enemy',
      this.id,
      from.x,
      from.y - r,
      (dx / len) * STINGER.speed,
      (dy / len) * STINGER.speed,
    );
    sim.emit('sting', from.x, from.y, { id: this.id });
  }
}
