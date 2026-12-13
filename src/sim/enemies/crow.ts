import { approach, moveBody } from '../body';
import type { Attack } from '../combat';
import type { Vec2 } from '../level';
import { DT } from '../loop';
import type { Sim } from '../sim';
import { TUNING } from '../tuning';
import { Enemy } from './enemy';

export type CrowState = 'perch' | 'caw' | 'swoop' | 'fly' | 'grounded' | 'ko';

export const CROW = {
  health: 5,
  sight: 9,
  cawTicks: 72,
  swoopSpeed: 12,
  flySpeed: 6,
  swoopDamage: 2,
  groundedTicks: 180,
  halfW: 0.3,
  height: 0.45,
} as const;

function bezier(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function bezierSpeed(p0: Vec2, p1: Vec2, p2: Vec2, t: number): number {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return Math.hypot(dx, dy);
}

/**
 * A perching ambusher: caws when the player comes near, then dives through where she stood
 * and climbs out the far side to its next perch. Hit mid-dive, it tumbles to the ground.
 */
export class Crow extends Enemy {
  readonly kind = 'crow' as const;
  state: CrowState = 'perch';
  protected override readonly flies = true;
  /** The point the current swoop passes through (the player's center when the caw ended). */
  target: Vec2 = { x: 0, y: 0 };
  private readonly perches: Vec2[];
  private perchIndex = 0;
  private swoopFrom: Vec2 = { x: 0, y: 0 };
  private swoopVia: Vec2 = { x: 0, y: 0 };
  private swoopTo: Vec2 = { x: 0, y: 0 };
  private swoopT = 0;
  private swoopSerial = 0;

  constructor(id: number, x: number, y: number, perches: readonly Vec2[] = []) {
    super(id, x, y, CROW.health, CROW.halfW, CROW.height);
    this.perches = perches.length > 0 ? [...perches] : [{ x, y }];
    let best = 0;
    this.perches.forEach((p, i) => {
      const q = this.perches[best];
      if (q && Math.hypot(p.x - x, p.y - y) < Math.hypot(q.x - x, q.y - y)) best = i;
    });
    this.perchIndex = best;
  }

  get perch(): Vec2 {
    return this.perches[this.perchIndex] ?? this.home;
  }

  onHit(_attack: Attack, damage: number): number {
    if (this.state === 'swoop' || this.state === 'fly') this.enter('grounded');
    return damage;
  }

  protected override strike(sim: Sim): Attack[] {
    if (this.state !== 'swoop') return [];
    return [this.contact(sim, CROW.swoopDamage, this.swoopSerial, true)];
  }

  protected override calm(): void {
    if (this.state === 'caw' || this.state === 'swoop') this.enter('fly');
  }

  /** Only a downed crow feels gravity; otherwise stunned or confused, it hangs on its wings. */
  protected override fall(sim: Sim): void {
    const b = this.body;
    if (this.state === 'grounded' || this.state === 'ko') {
      if (!b.grounded) b.vy = Math.max(b.vy - TUNING.gravity * DT, -TUNING.maxFall);
    } else {
      b.vy = approach(b.vy, 0, 20 * DT);
    }
    moveBody(b, sim.world, DT);
  }

  protected think(sim: Sim): void {
    const b = this.body;
    const p = sim.player.body;
    const mul = sim.params.enemySpeedMul;
    switch (this.state) {
      case 'perch': {
        b.vx = 0;
        b.vy = 0;
        b.x = this.perch.x;
        b.y = this.perch.y;
        const pc = { x: p.x, y: p.y + p.height / 2 };
        this.facing = pc.x >= b.x ? 1 : -1;
        const near = Math.hypot(pc.x - b.x, pc.y - b.y - b.height / 2) <= CROW.sight;
        if (near && sim.player.state !== 'ko') this.enter('caw');
        break;
      }
      case 'caw':
        this.facing = p.x >= b.x ? 1 : -1;
        if (this.stateTicks >= CROW.cawTicks) this.startSwoop(sim);
        break;
      case 'swoop': {
        const speed = CROW.swoopSpeed * mul;
        const v = bezierSpeed(this.swoopFrom, this.swoopVia, this.swoopTo, this.swoopT);
        this.swoopT = Math.min(1, this.swoopT + (speed * DT) / Math.max(1e-3, v));
        const c = bezier(this.swoopFrom, this.swoopVia, this.swoopTo, this.swoopT);
        b.vx = (c.x - b.x) / DT;
        b.vy = (c.y - b.height / 2 - b.y) / DT;
        b.x = c.x;
        b.y = c.y - b.height / 2;
        if (this.swoopT >= 1) {
          this.perchIndex = (this.perchIndex + 1) % this.perches.length;
          this.enter('fly');
        }
        break;
      }
      case 'fly': {
        const dx = this.perch.x - b.x;
        const dy = this.perch.y - b.y;
        const d = Math.hypot(dx, dy);
        const step = CROW.flySpeed * mul * DT;
        if (d <= step) {
          b.x = this.perch.x;
          b.y = this.perch.y;
          this.enter('perch');
          break;
        }
        this.facing = dx >= 0 ? 1 : -1;
        b.vx = (dx / d) * CROW.flySpeed * mul;
        b.vy = (dy / d) * CROW.flySpeed * mul;
        b.x += b.vx * DT;
        b.y += b.vy * DT;
        break;
      }
      case 'grounded':
        b.vx = approach(b.vx, 0, 20 * DT);
        this.fall(sim);
        if (this.stateTicks >= CROW.groundedTicks) {
          this.perchIndex = (this.perchIndex + 1) % this.perches.length;
          this.enter('fly');
        }
        break;
      case 'ko':
        break;
    }
  }

  private startSwoop(sim: Sim): void {
    const b = this.body;
    const p = sim.player.body;
    const from = { x: b.x, y: b.y + b.height / 2 };
    const target = { x: p.x, y: p.y + p.height / 2 };
    const to = { x: 2 * target.x - from.x, y: from.y };
    // The control point that puts the curve's midpoint on the target.
    const via = {
      x: 2 * target.x - 0.5 * (from.x + to.x),
      y: 2 * target.y - 0.5 * (from.y + to.y),
    };
    this.swoopFrom = from;
    this.swoopVia = via;
    this.swoopTo = to;
    this.target = target;
    this.swoopT = 0;
    this.swoopSerial++;
    this.facing = target.x >= from.x ? 1 : -1;
    this.enter('swoop');
    sim.emit('swoop', from.x, from.y, { id: this.id });
  }
}
