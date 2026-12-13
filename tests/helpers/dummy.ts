import { moveBody, type Body } from '../../src/sim/body';
import { hitPhysics, type Actor, type Attack } from '../../src/sim/combat';
import { DT } from '../../src/sim/loop';
import type { Sim } from '../../src/sim/sim';

/** A test target: stands or walks, and optionally swings at a scheduled tick. */
export class Dummy implements Actor {
  readonly team = 'enemy' as const;
  facing: 1 | -1 = -1;
  health = 100;
  invulnerable = false;
  juggle = 0;
  hitstun = 0;
  stunned = 0;
  body: Body;
  walk = 0;
  /** Sim tick at which its 6-tick swing becomes active, or null. */
  swingAt: number | null = null;
  swingDamage = 2;

  constructor(
    readonly id: number,
    x: number,
    y = 0,
  ) {
    this.body = {
      x,
      y,
      vx: 0,
      vy: 0,
      halfW: 0.3,
      height: 0.8,
      grounded: false,
      wall: 0,
      onOneWay: false,
      hazard: null,
    };
  }

  update(sim: Sim): void {
    if (this.hitstun > 0) {
      hitPhysics(this, sim.world);
      return;
    }
    if (this.stunned > 0) this.stunned--;
    this.body.vx = this.walk;
    if (!this.body.grounded) this.body.vy -= 38 * DT;
    moveBody(this.body, sim.world, DT);
  }

  attacks(sim: Sim): Attack[] {
    if (this.swingAt === null || this.stunned > 0) return [];
    if (sim.tick < this.swingAt || sim.tick >= this.swingAt + 6) return [];
    const b = this.body;
    return [
      {
        ownerId: this.id,
        team: 'enemy',
        box: { minX: b.x - 1.2, maxX: b.x, minY: b.y, maxY: b.y + 0.9 },
        damage: this.swingDamage,
        knockback: { x: -3, y: 3 },
        hitstopTicks: 4,
        launches: false,
        hitId: this.id * 1000 + this.swingAt,
        parryable: true,
        activeFromTick: this.swingAt,
      },
    ];
  }
}
