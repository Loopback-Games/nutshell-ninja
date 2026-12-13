import type { Box, Collider } from '../collision';
import type { Attack } from '../combat';
import type { DifficultyParams } from '../difficulty';
import { Beetle } from '../enemies/beetle';
import { Enemy } from '../enemies/enemy';
import { DT } from '../loop';
import type { Sim } from '../sim';

export type BadgerPhase = 1 | 2 | 3;
export type BadgerAttack = 'charge' | 'slam' | 'claw';
export type BadgerState =
  | 'intro'
  | 'roar'
  | 'idle'
  | 'chargeWindup'
  | 'charge'
  | 'skid'
  | 'wallStun'
  | 'slamWindup'
  | 'slamAir'
  | 'clawTell'
  | 'claw'
  | 'stagger'
  | 'recover'
  | 'ko';

export const BADGER = {
  halfW: 0.85,
  height: 1.5,
  introTicks: 90,
  roarTicks: 72,
  idleTicks: 70,
  walkSpeed: 2.2,
  recoverTicks: 50,
  chargeWindupTicks: 84,
  chargeSpeed: 9,
  chargeDamage: 3,
  /** A charge aims this far past where Hazel stood, then skids: only a baited charge hits a wall. */
  chargeOvershoot: 3,
  skidTicks: 36,
  /** From phase 2 a skid turns straight into a quicker charge back the other way. */
  rechargeWindupTicks: 48,
  wallStunTicks: 144,
  slamWindupTicks: 108,
  slamJumpVy: 11,
  waveSpeed: 8,
  waveHalfW: 0.3,
  waveHeight: 0.6,
  waveDamage: 2,
  vineEveryTicks: 480,
  vineTellTicks: 96,
  vineUpTicks: 120,
  vineHalfW: 0.6,
  vineHeight: 3,
  vineSpacing: 2.5,
  vineCount: 3,
  clawTellTicks: 42,
  clawActiveTicks: 8,
  clawRecoverTicks: 10,
  clawReach: 1.5,
  clawDamage: 2,
  clawStrikes: 3,
  staggerTicks: 360,
  /** Ninja: phase 3 shrugs off most damage unless staggered by a triple parry. */
  ninjaP3Mul: 0.25,
} as const;

/** Health when a phase begins: thresholds at 66% and 33% of the difficulty's boss health. */
export function phaseStartHealth(max: number, phase: BadgerPhase): number {
  return phase === 1 ? max : Math.floor(max * (phase === 2 ? 0.66 : 0.33));
}

export function phaseFor(health: number, max: number): BadgerPhase {
  return health > max * 0.66 ? 1 : health > max * 0.33 ? 2 : 3;
}

/** A shockwave rolling along the ground away from a slam. */
export interface Shockwave {
  id: number;
  x: number;
  y: number;
  dir: 1 | -1;
}

/** A thorn vine: it glows at its spot (`tell`), then stands as a thorns hazard (`up`). */
export interface Vine {
  x: number;
  y: number;
  state: 'tell' | 'up';
  ticks: number;
  collider: Collider | null;
}

const PATTERNS: Record<BadgerPhase, readonly BadgerAttack[]> = {
  1: ['charge', 'slam'],
  2: ['slam', 'charge', 'charge'],
  3: ['claw', 'charge', 'claw', 'slam'],
};

/**
 * The Bramble Badger. Phase 1 charges (past Hazel, then skids; a wall it reaches dazes it) and
 * slams; phase 2 adds thorn vines and summons beetles;
 * phase 3 adds a parryable claw combo, and three parries in a row stagger it. It has super armor
 * except while staggered, and a KO'd player sends it back to the start of its current phase.
 */
export class Badger extends Enemy {
  readonly kind = 'badger' as const;
  state: BadgerState = 'intro';
  phase: BadgerPhase = 1;
  staggerTicks = 0;
  readonly waves: Shockwave[] = [];
  readonly vines: Vine[] = [];
  /** Ids of the beetles it summoned this phase, removed if the phase resets. */
  readonly summoned: number[] = [];
  private readonly maxHealth: number;
  private serial = 0;
  private cycle = 0;
  private strikes = 0;
  private parries = 0;
  private vineTimer: number = BADGER.vineEveryTicks / 2;
  private summonedThisPhase = false;
  /** Where the current charge means to stop. */
  private chargeStop = 0;
  /** Wind-up length of the current charge: the opener's, or the quicker turn-back's. */
  windupTicks: number = BADGER.chargeWindupTicks;
  private recharged = false;

  constructor(
    id: number,
    readonly arena: Box,
    private readonly params: DifficultyParams,
  ) {
    super(id, arena.maxX - 3, arena.minY, params.bossHealth, BADGER.halfW, BADGER.height);
    this.maxHealth = params.bossHealth;
  }

  /** Knockback only lands while it is staggered. */
  get superArmor(): boolean {
    return this.state !== 'stagger';
  }

  override update(sim: Sim): void {
    if (this.removed) return;
    this.tickWaves();
    this.tickVines(sim);
    if (this.state !== 'ko' && this.health > 0) {
      const phase = phaseFor(this.health, this.maxHealth);
      if (phase > this.phase) {
        this.phase = phase;
        this.vineTimer = BADGER.vineEveryTicks / 2;
        this.enter('roar');
        sim.emit('bossPhase', this.body.x, this.body.y, { phase });
      }
    }
    this.invulnerable = this.state === 'intro' || this.state === 'roar';
    super.update(sim);
    if (this.state === 'ko') this.clearHazards(sim);
  }

  override attacks(sim: Sim): Attack[] {
    const out = super.attacks(sim);
    for (const w of this.waves) {
      out.push({
        ownerId: this.id,
        team: 'enemy',
        box: {
          minX: w.x - BADGER.waveHalfW,
          maxX: w.x + BADGER.waveHalfW,
          minY: w.y,
          maxY: w.y + BADGER.waveHeight,
        },
        damage: BADGER.waveDamage,
        knockback: { x: w.dir * 5, y: 5 },
        hitstopTicks: 6,
        launches: false,
        hitId: w.id,
        parryable: false,
        activeFromTick: sim.tick,
      });
    }
    return out;
  }

  onHit(_attack: Attack, damage: number): number {
    if (this.state === 'stagger') return damage * 2;
    if (this.phase === 3 && this.params.bossP3NeedsParry) return damage * BADGER.ninjaP3Mul;
    return damage;
  }

  onParried(): void {
    if (this.state !== 'claw') return;
    if (++this.parries >= BADGER.clawStrikes) {
      this.staggerTicks = BADGER.staggerTicks;
      this.enter('stagger');
    }
  }

  /** Smoke doesn't fool it. */
  override confuse(): void {}

  startAttack(kind: BadgerAttack): void {
    if (kind === 'charge') {
      this.recharged = false;
      this.windupTicks = BADGER.chargeWindupTicks;
      this.enter('chargeWindup');
    } else if (kind === 'slam') this.enter('slamWindup');
    else {
      this.strikes = 0;
      this.parries = 0;
      this.enter('clawTell');
    }
  }

  /** After a KO'd player respawns: back to the start of this phase, as if just arrived. */
  resetToPhaseStart(): void {
    this.health = phaseStartHealth(this.maxHealth, this.phase);
    const b = this.body;
    b.x = this.home.x;
    b.y = this.home.y;
    b.vx = 0;
    b.vy = 0;
    this.facing = -1;
    this.hitstun = 0;
    this.juggle = 0;
    this.stunned = 0;
    this.staggerTicks = 0;
    this.waves.length = 0;
    this.summoned.length = 0;
    this.summonedThisPhase = false;
    this.vineTimer = BADGER.vineEveryTicks / 2;
    this.cycle = 0;
    this.enter('intro');
  }

  /** Withdraws every vine from the world and stops the shockwaves. */
  clearHazards(sim: Sim): void {
    for (const v of this.vines) if (v.collider) sim.world.remove(v.collider);
    this.vines.length = 0;
    this.waves.length = 0;
  }

  protected override strike(sim: Sim): Attack[] {
    const b = this.body;
    if (this.state === 'charge') {
      return [this.contact(sim, BADGER.chargeDamage, this.serial, false)];
    }
    if (this.state === 'claw' && this.stateTicks <= BADGER.clawActiveTicks) {
      const near = b.x + this.facing * b.halfW * 0.5;
      const far = b.x + this.facing * (b.halfW + BADGER.clawReach);
      return [
        {
          ownerId: this.id,
          team: 'enemy',
          box: {
            minX: Math.min(near, far),
            maxX: Math.max(near, far),
            minY: b.y + 0.2,
            maxY: b.y + 1.3,
          },
          damage: BADGER.clawDamage,
          knockback: { x: this.facing * 6, y: 4 },
          hitstopTicks: 8,
          launches: false,
          hitId: this.serial,
          parryable: true,
          activeFromTick: sim.tick - this.stateTicks + 1,
        },
      ];
    }
    return [];
  }

  protected think(sim: Sim): void {
    const b = this.body;
    const px = sim.player.body.x;
    const mul = this.params.enemySpeedMul;
    b.vx = 0;
    switch (this.state) {
      case 'intro':
      case 'roar':
        this.face(px);
        if (this.state === 'roar' && this.stateTicks === 1) sim.emit('roar', b.x, b.y);
        if (
          this.stateTicks >= (this.state === 'intro' ? BADGER.introTicks : BADGER.roarTicks)
        ) {
          this.summon(sim);
          this.enter('idle');
        }
        break;
      case 'idle':
        this.face(px);
        if (Math.abs(px - b.x) > 4) b.vx = this.facing * BADGER.walkSpeed * mul;
        if (this.stateTicks >= Math.round(BADGER.idleTicks / this.params.aggression)) {
          this.startAttack(this.pick(px));
        }
        break;
      case 'chargeWindup':
        if (this.stateTicks === 1) {
          this.face(px);
          sim.emit('bossWindup', b.x, b.y, { attack: 'charge' });
        }
        if (this.stateTicks >= this.windupTicks) {
          this.serial++;
          // Aim past her, not at the far wall: she has to lure it into one.
          this.chargeStop = px + this.facing * BADGER.chargeOvershoot;
          this.enter('charge');
        }
        break;
      case 'charge':
        b.vx = this.facing * BADGER.chargeSpeed * mul;
        if ((b.x - this.chargeStop) * this.facing >= 0) this.enter('skid');
        break;
      case 'skid': {
        const left = 1 - this.stateTicks / BADGER.skidTicks;
        b.vx = this.facing * BADGER.chargeSpeed * mul * Math.max(0, left) ** 2;
        if (this.stateTicks >= BADGER.skidTicks) {
          if (this.phase >= 2 && !this.recharged) {
            this.recharged = true;
            this.windupTicks = BADGER.rechargeWindupTicks;
            this.enter('chargeWindup');
          } else this.enter('recover');
        }
        break;
      }
      case 'wallStun':
        if (this.stateTicks >= BADGER.wallStunTicks) this.enter('recover');
        break;
      case 'slamWindup':
        if (this.stateTicks === 1) {
          this.face(px);
          sim.emit('bossWindup', b.x, b.y, { attack: 'slam' });
        }
        if (this.stateTicks >= BADGER.slamWindupTicks) {
          b.vy = BADGER.slamJumpVy;
          b.grounded = false;
          this.enter('slamAir');
        }
        break;
      case 'slamAir':
        if (b.grounded && this.stateTicks > 2) {
          for (const dir of [-1, 1] as const) {
            this.waves.push({ id: ++this.serial, x: b.x + dir * b.halfW, y: b.y, dir });
          }
          sim.emit('slam', b.x, b.y);
          this.enter('recover');
        }
        break;
      case 'clawTell':
        this.face(px);
        if (this.stateTicks === 1) sim.emit('clawTell', b.x, b.y, { strike: this.strikes + 1 });
        if (Math.abs(px - b.x) > b.halfW + BADGER.clawReach * 0.6) {
          b.vx = this.facing * BADGER.walkSpeed * 1.4 * mul;
        }
        if (this.stateTicks >= BADGER.clawTellTicks) {
          this.serial++;
          this.enter('claw');
        }
        break;
      case 'claw':
        if (this.stateTicks >= BADGER.clawActiveTicks + BADGER.clawRecoverTicks) {
          if (++this.strikes < BADGER.clawStrikes) this.enter('clawTell');
          else this.enter('recover');
        }
        break;
      case 'stagger':
        if (this.stateTicks === 1) sim.emit('stagger', b.x, b.y);
        if (--this.staggerTicks <= 0) {
          this.staggerTicks = 0;
          this.enter('recover');
        }
        break;
      case 'recover':
        if (this.stateTicks >= BADGER.recoverTicks) this.enter('idle');
        break;
      case 'ko':
        break;
    }
    this.fall(sim);
    this.keepInArena(sim);
  }

  private face(x: number): void {
    this.facing = x >= this.body.x ? 1 : -1;
  }

  private pick(px: number): BadgerAttack {
    const pattern = PATTERNS[this.phase];
    let kind = pattern[this.cycle++ % pattern.length] ?? 'charge';
    if (kind === 'claw' && Math.abs(px - this.body.x) > 6) kind = 'charge';
    return kind;
  }

  /** The arena's edges are its walls: a charge (or its skid) that reaches one ends in a daze. */
  private keepInArena(sim: Sim): void {
    const b = this.body;
    const lo = this.arena.minX + b.halfW;
    const hi = this.arena.maxX - b.halfW;
    const hitWall = b.x <= lo || b.x >= hi || b.wall !== 0;
    b.x = Math.min(hi, Math.max(lo, b.x));
    if ((this.state === 'charge' || this.state === 'skid') && hitWall) {
      b.vx = 0;
      this.enter('wallStun');
      sim.emit('wallStun', b.x, b.y);
    }
  }

  private summon(sim: Sim): void {
    if (this.phase !== 2 || this.summonedThisPhase) return;
    this.summonedThisPhase = true;
    for (const x of [this.arena.minX + 1.5, this.arena.maxX - 1.5]) {
      const beetle = new Beetle(sim.allocId(), x, this.arena.minY);
      sim.addActor(beetle);
      this.summoned.push(beetle.id);
      sim.emit('summon', x, this.arena.minY);
    }
  }

  private tickWaves(): void {
    const step = BADGER.waveSpeed * this.params.enemySpeedMul * DT;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      if (!w) continue;
      w.x += w.dir * step;
      if (w.x < this.arena.minX || w.x > this.arena.maxX) this.waves.splice(i, 1);
    }
  }

  private tickVines(sim: Sim): void {
    for (let i = this.vines.length - 1; i >= 0; i--) {
      const v = this.vines[i];
      if (!v || --v.ticks > 0) continue;
      if (v.state === 'tell') {
        v.state = 'up';
        v.ticks = BADGER.vineUpTicks;
        v.collider = {
          kind: 'hazard',
          effect: 'thorns',
          box: {
            minX: v.x - BADGER.vineHalfW,
            maxX: v.x + BADGER.vineHalfW,
            minY: v.y,
            maxY: v.y + BADGER.vineHeight,
          },
        };
        sim.world.add(v.collider);
        sim.emit('vineErupt', v.x, v.y);
      } else {
        if (v.collider) sim.world.remove(v.collider);
        this.vines.splice(i, 1);
      }
    }
    if (this.phase < 2 || this.state === 'intro' || this.state === 'ko') return;
    if (--this.vineTimer > 0) return;
    this.vineTimer = BADGER.vineEveryTicks;
    const lo = this.arena.minX + 1.5;
    const hi = this.arena.maxX - 1.5;
    const spots = [Math.min(hi, Math.max(lo, sim.player.body.x))];
    for (let tries = 0; spots.length < BADGER.vineCount && tries < 12; tries++) {
      const x = sim.rng.range(lo, hi);
      if (spots.every((s) => Math.abs(s - x) >= BADGER.vineSpacing)) spots.push(x);
    }
    for (const x of spots) {
      this.vines.push({
        x,
        y: this.arena.minY,
        state: 'tell',
        ticks: BADGER.vineTellTicks,
        collider: null,
      });
      sim.emit('vineTell', x, this.arena.minY);
    }
  }
}
