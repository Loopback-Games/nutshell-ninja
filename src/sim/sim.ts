import { CollisionWorld } from './collision';
import type { Difficulty } from './difficulty';
import type { InputFrame } from './input';
import type { LevelDef } from './level';
import { Player } from './player';
import { Rng } from './rng';

export interface SimEvent {
  type: string;
  x: number;
  y: number;
  data?: Record<string, number | string>;
}

/**
 * The whole game state, advanced one fixed tick at a time from input frames. Nothing here reads
 * a clock, the DOM, or an unseeded random source, so the same inputs replay the same game.
 */
export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly player: Player;
  rng: Rng;
  private events: SimEvent[] = [];

  constructor(
    readonly level: LevelDef,
    readonly difficulty: Difficulty,
    readonly seed: number,
  ) {
    this.world = new CollisionWorld(level.colliders);
    this.player = new Player(level.spawn.x, level.spawn.y);
    this.rng = new Rng(seed);
  }

  step(input: InputFrame): void {
    const p = this.player;
    const wasGrounded = p.body.grounded;
    const before = p.state;
    p.updateMovement(input, this.world);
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
    if (!wasGrounded && p.body.grounded) this.emit('land', p.body.x, p.body.y);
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
}
