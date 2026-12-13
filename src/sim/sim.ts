import { CollisionWorld } from './collision';
import { applyKnockback, resolveHits, type Actor, type Attack } from './combat';
import { spawnEnemy } from './enemies';
import { DIFFICULTY, type Difficulty, type DifficultyParams } from './difficulty';
import type { InputFrame } from './input';
import type { LevelDef } from './level';
import { Player } from './player';
import { Rng } from './rng';
import { StyleMeter } from './style';

export interface SimEvent {
  type: string;
  x: number;
  y: number;
  data?: Record<string, number | string>;
}

const PARRY_STUN_TICKS = 60;
const PARRY_SLOWMO_TICKS = 60;
const BLOCK_HITSTOP_TICKS = 4;
const SHIELD_HITSTOP_TICKS = 3;
/** A shell bounces the attacker back by this, away from the shell. */
const SHELL_RECOIL = { x: 4, y: 3 };

/**
 * The whole game state, advanced one fixed tick at a time from input frames. Nothing here reads
 * a clock, the DOM, or an unseeded random source, so the same inputs replay the same game.
 */
export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly player: Player;
  readonly params: DifficultyParams;
  readonly style = new StyleMeter();
  readonly actors: Actor[] = [];
  rng: Rng;
  /** Ticks left in which nothing moves (impact freeze). */
  hitstop = 0;
  /** Ticks left of parry slow motion: actors update on even ticks only. */
  slowmoTicks = 0;
  private events: SimEvent[] = [];
  private landed = new Set<string>();
  /** Presses that arrived during frozen ticks, delivered on the next live tick. */
  private pendingPressed = 0;
  private nextId = 1;

  constructor(
    readonly level: LevelDef,
    readonly difficulty: Difficulty,
    readonly seed: number,
  ) {
    this.params = DIFFICULTY[difficulty];
    this.world = new CollisionWorld(level.colliders);
    this.player = new Player(level.spawn.x, level.spawn.y, this.params.playerHealth);
    this.rng = new Rng(seed);
    for (const e of level.enemies) {
      const a = spawnEnemy(e.kind, this.nextId, e.x, e.y);
      if (a) this.addActor(a);
    }
  }

  addActor(a: Actor): void {
    this.nextId = Math.max(this.nextId, a.id + 1);
    this.actors.push(a);
  }

  step(input: InputFrame): void {
    if (this.hitstop > 0) {
      this.hitstop--;
      this.pendingPressed |= input.pressed;
      this.tick++;
      return;
    }
    const frame: InputFrame = { ...input, pressed: input.pressed | this.pendingPressed };
    this.pendingPressed = 0;
    const slow = this.slowmoTicks > 0;
    if (slow) this.slowmoTicks--;
    const actorsRun = !slow || this.tick % 2 === 0;

    this.stepPlayer(frame);
    if (actorsRun) for (const a of this.actors) a.update(this);
    for (let i = this.actors.length - 1; i >= 0; i--) {
      if (this.actors[i]?.removed) this.actors.splice(i, 1);
    }
    this.resolveCombat(actorsRun);
    this.style.update();
    this.tick++;
  }

  emit(type: string, x: number, y: number, data?: SimEvent['data']): void {
    this.events.push(data ? { type, x, y, data } : { type, x, y });
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private stepPlayer(input: InputFrame): void {
    const p = this.player;
    const wasGrounded = p.body.grounded;
    const before = p.state;
    const serial = p.moveSerial;
    p.update(input, this.world, { tick: this.tick, params: this.params });
    if (p.state !== before) {
      if (
        p.state === 'jump' ||
        p.state === 'doubleJump' ||
        p.state === 'dodge' ||
        p.state === 'slide'
      ) {
        this.emit(p.state, p.body.x, p.body.y);
      }
    }
    if (p.moveSerial !== serial && p.move) {
      this.emit('swing', p.body.x, p.body.y, { move: p.move.name });
    }
    for (const cue of p.cues) this.emit(cue, p.body.x, p.body.y);
    p.cues.length = 0;
    if (!wasGrounded && p.body.grounded) this.emit('land', p.body.x, p.body.y);
  }

  private resolveCombat(actorsRun: boolean): void {
    const p = this.player;
    const mine = p.activeAttacks();
    const theirs: Attack[] = [];
    if (actorsRun) {
      const mul = this.params.enemyDamageMul;
      for (const a of this.actors) {
        for (const at of a.attacks(this)) {
          theirs.push({ ...at, damage: Math.max(1, Math.round(at.damage * mul)) });
        }
      }
      // Attack windows are contiguous, so with nothing active no recorded hit can recur.
      if (mine.length === 0 && theirs.length === 0) this.landed.clear();
    }

    const moveName = p.move?.name ?? '';
    for (const h of resolveHits(mine, this.actors, this.landed)) {
      const target = this.actors.find((a) => a.id === h.targetId);
      const atk = mine.find((a) => a.hitId === h.hitId);
      if (!target || !atk) continue;
      const { x, y } = target.body;
      if (h.shielded) {
        const dir = x >= p.body.x ? 1 : -1;
        p.recoil(-dir * SHELL_RECOIL.x, SHELL_RECOIL.y);
        this.hitstop = Math.max(this.hitstop, SHIELD_HITSTOP_TICKS);
        this.emit('shellBlock', x, y + target.body.height / 2, { target: target.id });
        continue;
      }
      const dealt = target.onHit?.(atk, h.damage) ?? h.damage;
      target.health -= dealt;
      applyKnockback(target, atk);
      this.hitstop = Math.max(this.hitstop, atk.hitstopTicks);
      this.style.onHit(moveName, dealt);
      this.emit('hit', x, y + target.body.height / 2, {
        target: target.id,
        damage: dealt,
        move: moveName,
        hitstop: atk.hitstopTicks,
      });
    }

    for (const h of resolveHits(theirs, [p], this.landed)) {
      const atk = theirs.find((a) => a.ownerId === h.attackerId && a.hitId === h.hitId);
      if (!atk) continue;
      const { x, y } = p.body;
      if (h.parried) {
        const attacker = this.actors.find((a) => a.id === h.attackerId);
        if (attacker) attacker.stunned = PARRY_STUN_TICKS;
        this.slowmoTicks = PARRY_SLOWMO_TICKS;
        this.emit('parry', x, y, { attacker: h.attackerId });
        continue;
      }
      if (h.blocked) {
        p.health = Math.max(0, p.health - h.damage);
        p.body.vx = atk.knockback.x * 0.4;
        this.hitstop = Math.max(this.hitstop, BLOCK_HITSTOP_TICKS);
        this.emit('block', x, y, { damage: h.damage });
        if (p.health <= 0 && p.takeHit(0, atk.knockback) === 'ko') this.emit('playerKo', x, y);
        continue;
      }
      const result = p.takeHit(h.damage, atk.knockback);
      this.style.onHurt();
      this.hitstop = Math.max(this.hitstop, atk.hitstopTicks);
      this.emit(result === 'ko' ? 'playerKo' : 'playerHurt', x, y, { damage: h.damage });
    }
  }
}
