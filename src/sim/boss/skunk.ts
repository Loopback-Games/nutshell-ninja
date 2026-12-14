import type { Box } from '../collision';
import type { Attack } from '../combat';
import type { DifficultyParams } from '../difficulty';
import { Enemy } from '../enemies/enemy';
import type { Sim } from '../sim';
import { phaseFor, phaseStartHealth, type BadgerPhase } from './badger';

type SkunkState =
  | 'intro'
  | 'approach'
  | 'tailUp'
  | 'spray'
  | 'crouch'
  | 'pounce'
  | 'recover'
  | 'stagger'
  | 'ko';

/** Sable commits to a direction when the tail goes up. Jump the low spray or
 * cross behind her. From phase two she turns for a second burst. */
export class Skunk extends Enemy {
  readonly kind = 'skunk';
  readonly superArmor = true;
  state: SkunkState = 'intro';
  phase: BadgerPhase = 1;
  private serial = 0;
  private followUp = false;
  private leapNext = false;

  constructor(
    id: number,
    arena: Box,
    private readonly params: DifficultyParams,
  ) {
    super(id, arena.maxX - 4, arena.minY, params.bossHealth, 0.83, 1.35);
  }

  get tellTicks(): number {
    return this.followUp ? 54 : this.phase === 3 ? 66 : 96;
  }

  /** The same growing plume drives the hitbox and the visible effect. */
  get sprayLength(): number {
    return this.state === 'spray'
      ? Math.min(1, (this.stateTicks + 1) / 22) * (this.phase === 3 ? 8 : 6)
      : 0;
  }

  override confuse(): void {}

  onParried(): void {
    if (this.state === 'pounce') this.enter('stagger');
  }

  onHit(_attack: Attack, damage: number): number {
    if (this.state === 'stagger') return damage * 2;
    return this.params.bossP3NeedsParry && this.phase === 3 ? damage * 0.25 : damage;
  }

  resetToPhaseStart(): void {
    this.health = phaseStartHealth(this.params.bossHealth, this.phase);
    Object.assign(this.body, this.home, { vx: 0, vy: 0, grounded: true, wall: 0 });
    this.facing = -1;
    this.followUp = this.leapNext = false;
    this.enter('intro');
    this.stateTicks = 0;
  }

  protected override strike(sim: Sim): Attack[] {
    if (this.state === 'pounce') return [this.contact(sim, 3, this.serial, true)];
    if (this.state !== 'spray') return [];
    const { x, y } = this.body;
    const end = x - this.facing * this.sprayLength;
    return [
      {
        ...this.contact(sim, 2, this.serial, false),
        box: { minX: Math.min(x, end), maxX: Math.max(x, end), minY: y, maxY: y + 1.25 },
        unblockable: true,
      },
    ];
  }

  protected think(sim: Sim): void {
    const b = this.body;
    const dx = sim.player.body.x - b.x;
    const toward = dx >= 0 ? 1 : -1;
    const phase = phaseFor(this.health, this.params.bossHealth);
    if (phase > this.phase) {
      this.phase = phase;
      sim.emit('bossPhase', b.x, b.y, { phase });
    }
    this.invulnerable = this.state === 'intro';
    b.vx = 0;
    switch (this.state) {
      case 'intro':
        this.facing = toward;
        if (this.stateTicks >= 84) this.enter('approach');
        break;
      case 'approach':
        this.facing = toward;
        if (Math.abs(dx) > (this.leapNext ? 6 : 4)) {
          b.vx = toward * 4.5 * this.params.enemySpeedMul;
        } else if (this.leapNext) {
          this.enter('crouch');
        } else {
          this.facing = toward === 1 ? -1 : 1;
          this.enter('tailUp');
        }
        break;
      case 'tailUp':
        if (this.stateTicks === 1) sim.emit('bossWindup', b.x, b.y, { attack: 'spray' });
        if (this.stateTicks >= this.tellTicks) {
          this.serial++;
          this.enter('spray');
          sim.emit('spray', b.x, b.y);
        }
        break;
      case 'spray':
        if (this.stateTicks >= 50) {
          if (this.phase >= 2 && !this.followUp) {
            this.followUp = true;
            this.facing = this.facing === 1 ? -1 : 1;
            this.enter('tailUp');
          } else {
            this.followUp = false;
            this.leapNext = true;
            this.enter('recover');
          }
        }
        break;
      case 'crouch':
        if (this.stateTicks === 1) sim.emit('clawTell', b.x, b.y);
        if (this.stateTicks >= (this.phase === 3 ? 42 : 66)) {
          this.leapNext = false;
          this.serial++;
          b.vy = 9;
          b.grounded = false;
          this.enter('pounce');
        }
        break;
      case 'pounce':
        b.vx = this.facing * 12 * this.params.enemySpeedMul;
        if (b.grounded) this.enter('recover');
        break;
      case 'stagger':
        if (this.stateTicks === 1) sim.emit('stagger', b.x, b.y);
        if (this.stateTicks >= 180) this.enter('recover');
        break;
      case 'recover':
        if (this.stateTicks >= 70 / this.params.aggression) this.enter('approach');
        break;
    }
    this.fall(sim);
  }
}
