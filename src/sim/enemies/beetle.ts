import { approach } from '../body';
import type { Attack } from '../combat';
import { DT } from '../loop';
import type { Sim } from '../sim';
import { Enemy } from './enemy';

export type BeetleState = 'patrol' | 'rear' | 'charge' | 'recover' | 'flipped' | 'ko';

export const BEETLE = {
  health: 8,
  patrolSpeed: 1.6,
  patrolRange: 4,
  sight: 6,
  sightHeight: 1.5,
  rearTicks: 60,
  chargeSpeed: 5,
  chargeTicks: 120,
  recoverTicks: 60,
  contactDamage: 2,
  flipTicks: 360,
  halfW: 0.35,
  height: 0.55,
} as const;

/** Armored walker: a front shell blocks hits, so launch it, bomb it or go around. */
export class Beetle extends Enemy {
  readonly kind = 'beetle' as const;
  state: BeetleState = 'patrol';
  private chargeSerial = 0;

  constructor(id: number, x: number, y: number) {
    super(id, x, y, BEETLE.health, BEETLE.halfW, BEETLE.height);
  }

  /** Turned on its back by a launcher or a bomb: harmless and soft for a while. */
  flip(): void {
    if (this.state === 'ko') return;
    this.enter('flipped');
    this.stateTicks = 0;
  }

  shield(fromDir: 1 | -1, attack: Attack): boolean {
    return (
      this.state !== 'flipped' &&
      this.state !== 'ko' &&
      fromDir === this.facing &&
      !attack.launches &&
      !attack.trips
    );
  }

  onHit(attack: Attack, damage: number): number {
    const dealt = this.state === 'flipped' ? damage * 2 : damage;
    if (attack.launches || attack.explosive || attack.trips) this.flip();
    return dealt;
  }

  protected override calm(): void {
    if (this.state === 'rear' || this.state === 'charge') this.enter('recover');
  }

  protected override strike(sim: Sim): Attack[] {
    if (this.state === 'charge') {
      return [this.contact(sim, BEETLE.contactDamage, this.chargeSerial * 2, true)];
    }
    if (this.state === 'patrol') {
      return [
        this.contact(sim, BEETLE.contactDamage, Math.floor(sim.tick / 120) * 2 + 1, false),
      ];
    }
    return [];
  }

  protected think(sim: Sim): void {
    const b = this.body;
    const p = sim.player.body;
    const mul = sim.params.enemySpeedMul;
    const dx = p.x - b.x;
    switch (this.state) {
      case 'patrol': {
        const sees =
          Math.abs(dx) <= BEETLE.sight &&
          Math.abs(p.y - b.y) < BEETLE.sightHeight &&
          sim.player.state !== 'ko';
        if (sees) {
          this.facing = dx >= 0 ? 1 : -1;
          b.vx = 0;
          this.enter('rear');
          break;
        }
        const out = (b.x - this.home.x) * this.facing > BEETLE.patrolRange;
        if (b.grounded && (b.wall === this.facing || out || !this.groundAhead(sim))) {
          this.facing = this.facing === 1 ? -1 : 1;
        }
        b.vx = this.facing * BEETLE.patrolSpeed * mul;
        break;
      }
      case 'rear':
        b.vx = 0;
        if (this.stateTicks >= BEETLE.rearTicks) {
          this.chargeSerial++;
          this.enter('charge');
        }
        break;
      case 'charge':
        b.vx = this.facing * BEETLE.chargeSpeed * mul;
        if (this.stateTicks >= BEETLE.chargeTicks || b.wall === this.facing)
          this.enter('recover');
        break;
      case 'recover':
        b.vx = 0;
        if (this.stateTicks >= Math.round(BEETLE.recoverTicks / sim.params.aggression)) {
          this.enter('patrol');
        }
        break;
      case 'flipped':
        b.vx = approach(b.vx, 0, 20 * DT);
        if (this.stateTicks >= BEETLE.flipTicks) this.enter('recover');
        break;
      case 'ko':
        break;
    }
    this.fall(sim);
  }
}
