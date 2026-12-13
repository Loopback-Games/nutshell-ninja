import { bodyBox, moveBody, moveHull, type Body, type Hull } from '../body';
import { hitPhysics, type Actor, type Attack } from '../combat';
import type { ActorKind } from '../level';
import { DT } from '../loop';
import type { Sim } from '../sim';
import { TUNING } from '../tuning';

/** How long a defeated enemy stays (tumbling) before it is removed. */
export const KO_TICKS = 45;
const WANDER_SPEED = 0.6;
const WANDER_TURN_TICKS = 90;

/** Shared enemy plumbing: hitstun, parry stun, KO and removal. Subclasses supply `think`. */
export abstract class Enemy implements Actor {
  readonly team = 'enemy' as const;
  abstract readonly kind: ActorKind;
  abstract state: string;
  stateTicks = 0;
  facing: 1 | -1 = -1;
  invulnerable = false;
  juggle = 0;
  hitstun = 0;
  stunned = 0;
  confused = 0;
  /** Flyers ignore ledges when wandering. */
  protected readonly flies: boolean = false;
  /** A larger box to move through the world with, when the drawn enemy outgrows its body. */
  protected readonly hull: Hull | null = null;
  private readonly hullBody: Body = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    halfW: 0,
    height: 0,
    grounded: false,
    wall: 0,
    onOneWay: false,
    hazard: null,
  };
  removed = false;
  readonly body: Body;
  readonly home: { x: number; y: number };

  constructor(
    readonly id: number,
    x: number,
    y: number,
    public health: number,
    halfW: number,
    height: number,
  ) {
    this.body = {
      x,
      y,
      vx: 0,
      vy: 0,
      halfW,
      height,
      grounded: false,
      wall: 0,
      onOneWay: false,
      hazard: null,
    };
    this.home = { x, y };
  }

  update(sim: Sim): void {
    if (this.removed) return;
    this.stateTicks++;
    if (this.health <= 0 && this.state !== 'ko') {
      this.enter('ko');
      sim.emit('enemyKo', this.body.x, this.body.y, { id: this.id, kind: this.kind });
    }
    if (this.state === 'ko') {
      if (this.hitstun > 0 || !this.body.grounded)
        hitPhysics(this, sim.world, () => this.move(sim));
      if (this.stateTicks >= KO_TICKS) this.removed = true;
      return;
    }
    if (this.hitstun > 0) {
      hitPhysics(this, sim.world, () => this.move(sim));
      return;
    }
    if (this.stunned > 0) {
      this.stunned--;
      this.body.vx = 0;
      this.fall(sim);
      return;
    }
    if (this.confused > 0) {
      this.confused--;
      this.wander(sim);
      return;
    }
    this.think(sim);
  }

  /** Nothing lands while the enemy is reeling, stunned, confused or down. */
  attacks(sim: Sim): Attack[] {
    if (this.hitstun > 0 || this.stunned > 0 || this.confused > 0 || this.health <= 0)
      return [];
    return this.strike(sim);
  }

  /** Puffball smoke: the enemy forgets what it was doing and starts wandering. */
  confuse(ticks: number): void {
    if (this.state === 'ko') return;
    if (this.confused === 0) this.calm();
    this.confused = Math.max(this.confused, ticks);
  }

  /** The hitboxes the enemy has out this tick, when it is able to attack at all. */
  protected strike(_sim: Sim): Attack[] {
    return [];
  }

  /** Drops whatever attack was in progress (when confused). */
  protected calm(): void {}

  /** Aimless walking: slow, turning at walls, ledges and every WANDER_TURN_TICKS. */
  protected wander(sim: Sim): void {
    const b = this.body;
    const turn = sim.tick % WANDER_TURN_TICKS === 0;
    const edge = !this.flies && !this.groundAhead(sim);
    if ((b.grounded || this.flies) && (turn || b.wall === this.facing || edge)) {
      this.facing = this.facing === 1 ? -1 : 1;
    }
    b.vx = this.facing * WANDER_SPEED * sim.params.enemySpeedMul;
    this.fall(sim);
  }

  enter(s: this['state']): void {
    if (this.state !== s) this.stateTicks = 0;
    this.state = s;
  }

  protected abstract think(sim: Sim): void;

  /** Gravity plus collision for a walking enemy. */
  protected fall(sim: Sim): void {
    const b = this.body;
    if (!b.grounded) b.vy = Math.max(b.vy - TUNING.gravity * DT, -TUNING.maxFall);
    this.move(sim);
  }

  /** One tick of movement through the world: with the hull when it has one, else the body. */
  protected move(sim: Sim): void {
    if (this.hull) moveHull(this.body, this.hull, this.hullBody, sim.world, DT);
    else moveBody(this.body, sim.world, DT);
  }

  /** Whether the ground continues a step ahead (so patrols turn at ledges). */
  protected groundAhead(sim: Sim): boolean {
    const b = this.body;
    const x = b.x + this.facing * (b.halfW + 0.15);
    return sim.world.groundHeightAt(x, b.y + 0.3, 0.8) !== null;
  }

  /** A contact attack covering the body. */
  protected contact(sim: Sim, damage: number, hitId: number, parryable: boolean): Attack {
    const away = sim.player.body.x >= this.body.x ? 1 : -1;
    return {
      ownerId: this.id,
      team: 'enemy',
      box: bodyBox(this.body),
      damage,
      knockback: { x: away * 4, y: 4 },
      hitstopTicks: 6,
      launches: false,
      hitId,
      parryable,
      activeFromTick: sim.tick,
    };
  }
}
