import { approach, bodyBox, moveBody, type Body } from './body';
import { CollisionWorld } from './collision';
import type { Attack, Defense } from './combat';
import type { DifficultyParams } from './difficulty';
import { has, type Action, type InputFrame } from './input';
import type { Vec2 } from './level';
import { DT } from './loop';
import { MOVES, type MoveDef, type MoveName, type Weapon } from './moves';
import {
  bombLaunchVelocity,
  INVENTORY_START,
  MAX_CHARGE_TICKS,
  SHURIKEN,
  type BombKind,
  type Inventory,
  type ThrowSpec,
} from './throwables';
import { TUNING as T } from './tuning';

export type PlayerState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'doubleJump'
  | 'wallCling'
  | 'glide'
  | 'dodge'
  | 'slide'
  | 'attack'
  | 'throw'
  | 'block'
  | 'hurt'
  | 'ko';

const NEVER = 1 << 30;
/** A light or heavy press stays queued this long, so presses mid-move are not lost. */
const ATTACK_BUFFER_TICKS = 24;
const BOMB_ORDER: readonly BombKind[] = ['chestnut', 'pinecone', 'puffball'];
/** The slide's low hit: 1 damage and a trip, once per enemy per slide. */
export const SLIDE_HIT = {
  damage: 1,
  box: { minX: -0.1, maxX: 0.75, minY: 0, maxY: 0.45 },
  knockback: { x: 2, y: 4 },
  hitstopTicks: 3,
} as const;
/** Moves started with Y (heavy); the rest start with X. */
const HEAVY_BUTTON_MOVES: ReadonlySet<MoveName> = new Set<MoveName>([
  'kick',
  'roundhouse',
  'heavy',
  'launcher',
  'airKick',
  'slam',
]);
export const HURT_TICKS = 24;
/** Invulnerability after a hurt ends, so one mistake is not a stun-lock. */
const MERCY_TICKS = 60;
const AIR_ATTACK_GRAVITY_MUL = 0.5;
const AIR_ATTACK_MAX_FALL = 4;
const AIR_ATTACK_HOP = 3;
const SLAM_SPEED = 16;
const SLAM_LAND_TICK = 40;
const DASH_SPEED = 9;
/** How long the throw pose shows after a throw. */
export const THROW_ANIM_TICKS = 20;
const SHURIKEN_HEIGHT = 0.33;
/** No swapping back for this long after a weapon swap. */
const SWAP_LOCK_TICKS = 20;

/** What the player needs from the sim each tick. */
export interface PlayerContext {
  tick: number;
  params: DifficultyParams;
}

export class Player {
  body: Body;
  state: PlayerState = 'idle';
  facing: 1 | -1 = 1;
  stateTicks = 0;
  invulnerable = false;
  /** Spawning mid-air gives no double jump until the first landing. */
  airJumpsLeft = 0;

  readonly id = 0;
  health: number;
  readonly maxHealth: number;
  /** The nunchaku has been found; `swap` toggles weapons. */
  hasNunchaku = false;
  private swapLock = 0;
  juggle = 0;
  hitstun = 0;
  weapon: Weapon = 'katana';
  /** The attack in progress, or null. */
  move: MoveDef | null = null;
  moveTick = 0;
  /** Increments per move started; identifies a swing for hit bookkeeping. */
  moveSerial = 0;
  /** Counts slides, so each slide's hit has its own id. */
  private slideSerial = 0;
  /** One-shot cues for the sim to turn into events (e.g. 'slamLand'). */
  cues: string[] = [];
  inventory: Inventory = structuredClone(INVENTORY_START);
  /** Ticks the held bomb has charged, or -1 when not aiming one. */
  bombCharge = -1;
  bombKind: BombKind = 'chestnut';
  /** The bomb the bomb button throws; `cycle` steps through them. */
  selectedBomb: BombKind = 'chestnut';
  /** Counts down after a throw, for the throw pose. */
  throwAnim = 0;
  /** Throws made this tick, for the sim to spawn. */
  throws: ThrowSpec[] = [];

  private sinceJumpPress = NEVER;
  private coyote = NEVER;
  private jumpCutAvailable = false;
  private sinceJump = NEVER;
  private wallLock = 0;
  private dodgeCooldown = 0;
  private dropTicks = 0;
  private lightAge = NEVER;
  private heavyAge = NEVER;
  private lastBlockPress = -NEVER;
  private parryWindow = 0;
  private moveStartTick = 0;
  private mercy = 0;

  constructor(x: number, y: number, health = 12) {
    this.health = health;
    this.maxHealth = health;
    this.body = {
      x,
      y,
      vx: 0,
      vy: 0,
      halfW: T.halfW,
      height: T.height,
      grounded: false,
      wall: 0,
      onOneWay: false,
      hazard: null,
    };
  }

  /** Movement only: what the movement tests drive. The game calls `update`. */
  updateMovement(input: InputFrame, world: CollisionWorld): void {
    this.tickTimers(input);
    this.moveStep(input, world);
  }

  /** One full tick: combat states first, movement otherwise. */
  update(input: InputFrame, world: CollisionWorld, ctx: PlayerContext): void {
    const pressed = (a: Action) => has(input.pressed, a);
    this.parryWindow = ctx.params.parryWindowTicks;
    this.tickTimers(input);
    this.lightAge = pressed('light') ? 0 : Math.min(NEVER, this.lightAge + 1);
    this.heavyAge = pressed('heavy') ? 0 : Math.min(NEVER, this.heavyAge + 1);
    if (pressed('block')) this.lastBlockPress = ctx.tick;
    if (this.mercy > 0) this.mercy--;

    if (this.state === 'ko') {
      this.stateTicks++;
      this.tickKnocked(world);
      return;
    }
    if (this.state === 'hurt') {
      this.bombCharge = -1;
      this.stateTicks++;
      this.tickKnocked(world);
      if (this.stateTicks >= HURT_TICKS && this.body.grounded) this.settleState(false, false);
      this.applyMercy();
      return;
    }

    this.tickSwap(input);
    this.tickThrows(input);
    if (this.move) this.tickMove(input, world, ctx);
    else this.neutral(input, world, ctx);
    this.applyMercy();
  }

  /** Puts her back on her feet at (x, y): every timer, move and state cleared. */
  respawn(x: number, y: number, health: number): void {
    const b = this.body;
    b.x = x;
    b.y = y;
    b.vx = 0;
    b.vy = 0;
    b.height = T.height;
    b.grounded = false;
    b.wall = 0;
    b.onOneWay = false;
    b.hazard = null;
    this.health = health;
    this.state = 'idle';
    this.stateTicks = 0;
    this.move = null;
    this.moveTick = 0;
    this.hitstun = 0;
    this.juggle = 0;
    this.invulnerable = false;
    this.mercy = 0;
    this.airJumpsLeft = 0;
    this.bombCharge = -1;
    this.throwAnim = 0;
    this.sinceJumpPress = NEVER;
    this.coyote = NEVER;
    this.sinceJump = NEVER;
    this.jumpCutAvailable = false;
    this.wallLock = 0;
    this.dodgeCooldown = 0;
    this.dropTicks = 0;
    this.lightAge = NEVER;
    this.heavyAge = NEVER;
    this.throws.length = 0;
  }

  private tickSwap(input: InputFrame): void {
    if (this.swapLock > 0) {
      this.swapLock--;
      return;
    }
    if (!has(input.pressed, 'swap') || !this.hasNunchaku || this.move) return;
    this.weapon = this.weapon === 'katana' ? 'nunchaku' : 'katana';
    this.swapLock = SWAP_LOCK_TICKS;
    this.cues.push('swap');
  }

  /** Where a bomb leaves her paw: the start of the aiming arc. */
  throwOrigin(): Vec2 {
    return { x: this.body.x + this.facing * 0.3, y: this.body.y + 0.8 };
  }

  private canThrow(): boolean {
    return (
      this.move === null &&
      this.state !== 'dodge' &&
      this.state !== 'slide' &&
      this.state !== 'block' &&
      this.state !== 'wallCling' &&
      this.state !== 'ko'
    );
  }

  /** Shuriken on press; bombs charge while held and fly on release. */
  private tickThrows(input: InputFrame): void {
    const held = (a: Action) => has(input.held, a);
    if (this.throwAnim > 0) this.throwAnim--;
    // Not while aiming: the highlighted bomb stays the one in her paw.
    if (has(input.pressed, 'cycle') && this.bombCharge < 0) {
      const i = BOMB_ORDER.indexOf(this.selectedBomb);
      this.selectedBomb = BOMB_ORDER[(i + 1) % BOMB_ORDER.length] ?? 'chestnut';
      this.cues.push('cycle');
    }
    if (this.bombCharge >= 0) {
      if (held('bomb')) this.bombCharge = Math.min(MAX_CHARGE_TICKS, this.bombCharge + 1);
      else this.releaseBomb();
      return;
    }
    if (!this.canThrow()) return;
    if (has(input.pressed, 'shuriken')) {
      if (this.inventory.shurikens <= 0) {
        this.cues.push('empty');
        return;
      }
      this.inventory.shurikens--;
      this.throwAnim = THROW_ANIM_TICKS;
      this.throws.push({
        kind: 'shuriken',
        x: this.body.x + this.facing * 0.35,
        y: this.body.y + SHURIKEN_HEIGHT,
        vx: this.facing * SHURIKEN.speed,
        vy: 0,
      });
    } else if (has(input.pressed, 'bomb')) {
      const kind = this.selectedBomb;
      if (this.inventory.bombs[kind] <= 0) {
        this.cues.push('empty');
        return;
      }
      this.bombKind = kind;
      this.bombCharge = 0;
    }
  }

  private releaseBomb(): void {
    const kind = this.bombKind;
    const b = this.body;
    this.inventory.bombs[kind]--;
    this.throwAnim = THROW_ANIM_TICKS;
    if (kind === 'puffball') {
      // Dropped at her feet, not thrown.
      this.throws.push({
        kind,
        x: b.x + this.facing * 0.2,
        y: b.y + 0.3,
        vx: this.facing,
        vy: 1,
      });
    } else {
      const v = bombLaunchVelocity(this.bombCharge, this.facing);
      const o = this.throwOrigin();
      this.throws.push({ kind, x: o.x, y: o.y, vx: v.x, vy: v.y });
    }
    this.bombCharge = -1;
  }

  /** The slide's low hit. Negative ids never meet a move's or a projectile's. */
  private slideAttack(): Attack {
    const b = this.body;
    const h = SLIDE_HIT.box;
    const x =
      this.facing === 1
        ? { minX: b.x + h.minX, maxX: b.x + h.maxX }
        : { minX: b.x - h.maxX, maxX: b.x - h.minX };
    return {
      ownerId: this.id,
      team: 'player',
      box: { ...x, minY: b.y + h.minY, maxY: b.y + h.maxY },
      damage: SLIDE_HIT.damage,
      knockback: { x: SLIDE_HIT.knockback.x * this.facing, y: SLIDE_HIT.knockback.y },
      hitstopTicks: SLIDE_HIT.hitstopTicks,
      launches: false,
      trips: true,
      hitId: -this.slideSerial,
      parryable: false,
      activeFromTick: 0,
    };
  }

  /** The active hitboxes of the current move, in world space. */
  activeAttacks(): Attack[] {
    if (this.state === 'slide') return [this.slideAttack()];
    const m = this.move;
    if (!m) return [];
    const out: Attack[] = [];
    const b = this.body;
    m.hits.forEach((h, i) => {
      if (this.moveTick < h.from || this.moveTick > h.to) return;
      const box =
        this.facing === 1
          ? { minX: b.x + h.box.minX, maxX: b.x + h.box.maxX }
          : { minX: b.x - h.box.maxX, maxX: b.x - h.box.minX };
      out.push({
        ownerId: this.id,
        team: 'player',
        box: { ...box, minY: b.y + h.box.minY, maxY: b.y + h.box.maxY },
        damage: m.damage,
        knockback: { x: m.knockback.x * this.facing, y: m.knockback.y },
        hitstopTicks: m.hitstopTicks,
        launches: m.launches,
        hitId: this.moveSerial * 8 + i,
        parryable: false,
        activeFromTick: this.moveStartTick + h.from,
        ...(m.pushesAway ? { pushFromX: b.x } : {}),
      });
    });
    return out;
  }

  defend(attack: Attack, fromDir: 1 | -1): Defense {
    if (this.state === 'ko' || this.state === 'hurt') return null;
    if (attack.parryable && this.lastBlockPress >= attack.activeFromTick - this.parryWindow) {
      return 'parry';
    }
    if (this.state === 'block' && !attack.unblockable && fromDir === this.facing)
      return 'block';
    return null;
  }

  /** Applies a landed enemy hit. Returns what became of the player. */
  takeHit(damage: number, knockback: Vec2): 'hurt' | 'ko' {
    this.health = Math.max(0, this.health - damage);
    this.move = null;
    this.body.height = T.height;
    this.body.vx = knockback.x;
    this.body.vy = knockback.y;
    if (knockback.y > 0) this.body.grounded = false;
    this.invulnerable = false;
    if (this.health <= 0) {
      this.enter('ko');
      return 'ko';
    }
    this.enter('hurt');
    this.mercy = HURT_TICKS + MERCY_TICKS;
    this.invulnerable = true;
    return 'hurt';
  }

  /** Bounces off something (a beetle's shell): cancels the move, no damage. */
  recoil(vx: number, vy: number): void {
    this.move = null;
    this.body.vx = vx;
    this.body.vy = vy;
    if (vy > 0) this.body.grounded = false;
    this.enter('jump');
  }

  private tickTimers(input: InputFrame): void {
    const b = this.body;
    this.sinceJumpPress = has(input.pressed, 'jump')
      ? 0
      : Math.min(NEVER, this.sinceJumpPress + 1);
    this.sinceJump = Math.min(NEVER, this.sinceJump + 1);
    this.coyote = b.grounded ? 0 : Math.min(NEVER, this.coyote + 1);
    if (this.dodgeCooldown > 0) this.dodgeCooldown--;
    if (this.wallLock > 0) this.wallLock--;
    if (this.dropTicks > 0) this.dropTicks--;
    if (b.grounded) this.airJumpsLeft = T.airJumps;
  }

  private applyMercy(): void {
    if (this.mercy > 0) this.invulnerable = true;
  }

  private neutral(input: InputFrame, world: CollisionWorld, ctx: PlayerContext): void {
    const next = this.chooseMove(input, null, ctx);
    if (next) {
      this.startMove(next, input, ctx);
      this.tickMoveBody(input, world);
      return;
    }
    const b = this.body;
    const blocking =
      has(input.held, 'block') &&
      b.grounded &&
      this.state !== 'dodge' &&
      this.state !== 'slide';
    if (blocking) {
      this.enter('block');
      this.stateTicks++;
      b.vx = approach(b.vx, 0, T.groundFriction * DT);
      if (input.axisX !== 0) this.facing = input.axisX > 0 ? 1 : -1;
      moveBody(b, world, DT);
      return;
    }
    this.moveStep(input, world);
  }

  /** Picks the move a buffered press starts: a chain from `current`, or one from neutral. */
  private chooseMove(
    input: InputFrame,
    current: MoveDef | null,
    ctx: PlayerContext,
  ): MoveName | null {
    const heavy = this.heavyAge < ATTACK_BUFFER_TICKS;
    const autoLight =
      ctx.params.autoCombo && current?.next?.light !== undefined && has(input.held, 'light');
    const light = this.lightAge < ATTACK_BUFFER_TICKS || autoLight;
    if (!heavy && !light) return null;
    const button: 'light' | 'heavy' =
      heavy && (!light || this.heavyAge <= this.lightAge) ? 'heavy' : 'light';
    const b = this.body;
    const free = this.state !== 'dodge' && this.state !== 'slide';
    // Down or up with Y picks a special move, even mid-string.
    if (button === 'heavy' && free) {
      if (b.grounded && has(input.held, 'down')) return 'heavy';
      if (b.grounded && has(input.held, 'up')) return 'launcher';
      if (!b.grounded && has(input.held, 'down')) return 'slam';
    }
    const chained = current?.next?.[button];
    if (chained) return chained;
    if (this.state === 'dodge' && button === 'light') return 'dash';
    if (!free) return null;
    if (b.grounded) return button === 'heavy' ? 'kick' : 'light1';
    return button === 'heavy' ? 'airKick' : 'air1';
  }

  private startMove(name: MoveName, input: InputFrame, ctx: PlayerContext): void {
    const m = MOVES[this.weapon][name];
    const b = this.body;
    if (this.state === 'dodge' || this.state === 'slide') b.height = T.height;
    if (input.axisX !== 0 && name !== 'dash') this.facing = input.axisX > 0 ? 1 : -1;
    this.move = m;
    this.moveTick = 0;
    this.moveSerial++;
    this.moveStartTick = ctx.tick;
    this.invulnerable = false;
    if (HEAVY_BUTTON_MOVES.has(name)) this.heavyAge = NEVER;
    else this.lightAge = NEVER;
    this.enter('attack');
    this.stateTicks = 0;
    if (name === 'slam') {
      b.vy = -SLAM_SPEED;
      b.vx = this.facing * 2;
    } else if (name === 'dash') {
      b.vx = this.facing * DASH_SPEED;
    } else if (m.air) {
      b.vy = Math.max(b.vy, AIR_ATTACK_HOP);
    } else {
      b.vx *= 0.5;
    }
  }

  private tickMove(input: InputFrame, world: CollisionWorld, ctx: PlayerContext): void {
    const m = this.move;
    if (!m) return;
    this.moveTick++;
    this.stateTicks++;
    const b = this.body;
    if (this.moveTick >= m.cancelFrom) {
      const next = this.chooseMove(input, m, ctx);
      if (next) {
        this.startMove(next, input, ctx);
        this.tickMoveBody(input, world);
        return;
      }
      const wantsMove =
        !m.air &&
        m.name !== 'slam' &&
        b.grounded &&
        (input.axisX !== 0 ||
          this.sinceJumpPress < T.bufferTicks ||
          has(input.pressed, 'dodge'));
      if (wantsMove || this.moveTick >= m.totalTicks) {
        this.move = null;
        this.neutral(input, world, ctx);
        return;
      }
    }
    this.tickMoveBody(input, world);
  }

  private tickMoveBody(input: InputFrame, world: CollisionWorld): void {
    const m = this.move;
    if (!m) return;
    const b = this.body;
    if (m.name === 'slam') {
      if (!b.grounded) b.vy = -SLAM_SPEED;
    } else if (m.air) {
      b.vy = Math.max(b.vy - T.gravity * AIR_ATTACK_GRAVITY_MUL * DT, -AIR_ATTACK_MAX_FALL);
      b.vx = approach(b.vx, input.axisX * T.runSpeed * 0.5, T.airAccel * DT);
    } else {
      if (!b.grounded) b.vy = Math.max(b.vy - T.gravity * DT, -T.maxFall);
      const dashing = m.name === 'dash' && this.moveTick <= (m.hits[0]?.to ?? 0);
      if (!dashing) b.vx = approach(b.vx, 0, T.groundFriction * DT);
    }
    const wasGrounded = b.grounded;
    moveBody(b, world, DT);
    if (m.name === 'slam' && b.grounded && !wasGrounded) {
      this.cues.push('slamLand');
      this.moveTick = Math.max(this.moveTick, SLAM_LAND_TICK);
    } else if (m.air && m.name !== 'slam' && b.grounded) {
      this.move = null;
      this.settleState(false, false);
    }
  }

  private tickKnocked(world: CollisionWorld): void {
    const b = this.body;
    if (!b.grounded) b.vy = Math.max(b.vy - T.gravity * DT, -T.maxFall);
    else b.vx = approach(b.vx, 0, T.groundFriction * DT);
    moveBody(b, world, DT);
  }

  private moveStep(input: InputFrame, world: CollisionWorld): void {
    const b = this.body;
    const pressed = (a: Action) => has(input.pressed, a);
    const held = (a: Action) => has(input.held, a);

    if (this.state === 'dodge' || this.state === 'slide') {
      this.stateTicks++;
      if (this.state === 'dodge') this.tickDodge(world);
      else this.tickSlide(world);
      return;
    }

    // Start a slide (down + dodge on the ground) or a dodge.
    if (pressed('dodge') && this.dodgeCooldown === 0) {
      if (b.grounded && held('down')) {
        this.enter('slide');
        this.slideSerial++;
        b.height = T.slideHeight;
        this.dodgeCooldown = T.slideTicks + T.dodgeCooldownTicks;
        this.tickSlide(world);
        return;
      }
      if (input.axisX !== 0) this.facing = input.axisX > 0 ? 1 : -1;
      this.enter('dodge');
      this.dodgeCooldown = T.dodgeTicks + T.dodgeCooldownTicks;
      this.tickDodge(world);
      return;
    }

    if (!b.grounded) b.vy = Math.max(b.vy - T.gravity * DT, -T.maxFall);

    // Drop through a one-way platform: down + jump.
    let jumped = false;
    if (pressed('jump') && held('down') && b.grounded && b.onOneWay) {
      this.dropTicks = T.dropThroughTicks;
      this.sinceJumpPress = NEVER;
    }

    const canGroundJump = b.grounded || this.coyote <= T.coyoteTicks;
    if (this.sinceJumpPress < T.bufferTicks && canGroundJump && this.dropTicks === 0) {
      this.groundJump();
      jumped = true;
    } else if (pressed('jump') && !b.grounded && b.wall !== 0) {
      const away = -b.wall as 1 | -1;
      b.vx = away * T.wallJumpVx;
      b.vy = T.wallJumpVy;
      this.facing = away;
      this.wallLock = T.wallJumpLockTicks;
      this.airJumpsLeft = T.airJumps;
      this.jumpCutAvailable = false;
      this.sinceJump = 0;
      this.sinceJumpPress = NEVER;
      this.enter('jump');
      jumped = true;
    } else if (pressed('jump') && !b.grounded && this.airJumpsLeft > 0) {
      b.vy = T.doubleJumpVel;
      this.airJumpsLeft--;
      this.jumpCutAvailable = true;
      this.sinceJump = 0;
      this.sinceJumpPress = NEVER;
      this.enter('doubleJump');
      jumped = true;
    }

    if (!held('jump') && b.vy > 0 && this.jumpCutAvailable) {
      b.vy *= T.jumpCutMul;
      this.jumpCutAvailable = false;
    }

    const gliding =
      !b.grounded &&
      !jumped &&
      held('jump') &&
      !pressed('jump') &&
      b.vy < 0 &&
      (this.airJumpsLeft === 0 || this.sinceJump >= T.glideDelayTicks);

    if (this.wallLock === 0) {
      const target = input.axisX * (gliding ? T.glideSpeed : T.runSpeed);
      const accel =
        b.grounded && input.axisX === 0
          ? T.groundFriction
          : b.grounded
            ? T.groundAccel
            : T.airAccel;
      b.vx = approach(b.vx, target, accel * DT);
      if (input.axisX !== 0) this.facing = input.axisX > 0 ? 1 : -1;
    }

    const clinging =
      !b.grounded && b.wall !== 0 && Math.sign(input.axisX) === b.wall && b.vy <= 0;
    if (clinging) b.vy = Math.max(b.vy, -T.wallSlideMaxFall);
    else if (gliding && b.vy < -T.glideMaxFall) {
      b.vy = Math.min(-T.glideMaxFall, b.vy + T.glideBrake * DT);
    }

    moveBody(b, world, DT, { dropThrough: this.dropTicks > 0 });

    // A buffered jump fires on the tick the feet touch down.
    if (b.grounded && !jumped && this.sinceJumpPress < T.bufferTicks && this.dropTicks === 0) {
      this.groundJump();
      jumped = true;
    }

    this.settleState(clinging && !b.grounded, gliding);
  }

  private groundJump(): void {
    const b = this.body;
    b.vy = T.jumpVel;
    b.grounded = false;
    this.coyote = NEVER;
    this.sinceJumpPress = NEVER;
    this.jumpCutAvailable = true;
    this.sinceJump = 0;
    this.enter('jump');
  }

  private tickDodge(world: CollisionWorld): void {
    const b = this.body;
    if (this.stateTicks >= T.dodgeTicks) {
      this.invulnerable = false;
      this.settleState(false, false);
      return;
    }
    this.invulnerable = this.stateTicks >= T.dodgeIFrom && this.stateTicks <= T.dodgeITo;
    b.vx = this.facing * T.dodgeSpeed;
    if (!b.grounded) b.vy = Math.max(b.vy - T.gravity * DT, -T.maxFall);
    moveBody(b, world, DT);
  }

  private tickSlide(world: CollisionWorld): void {
    const b = this.body;
    const done = this.stateTicks >= T.slideTicks;
    if (done && this.headroom(world)) {
      b.height = T.height;
      this.settleState(false, false);
      return;
    }
    const k = Math.min(1, this.stateTicks / T.slideTicks);
    b.vx = this.facing * (T.slideSpeed + (T.runSpeed - T.slideSpeed) * k);
    if (!b.grounded) b.vy = Math.max(b.vy - T.gravity * DT, -T.maxFall);
    moveBody(b, world, DT);
  }

  private headroom(world: CollisionWorld): boolean {
    const box = bodyBox({ ...this.body, height: T.height });
    box.minY += this.body.height;
    return !world
      .query(box)
      .some(
        (c) =>
          c.kind === 'solid' &&
          c.box.minX < box.maxX &&
          c.box.maxX > box.minX &&
          c.box.minY < box.maxY &&
          c.box.maxY > box.minY,
      );
  }

  private enter(s: PlayerState): void {
    if (this.state !== s) this.stateTicks = 0;
    this.state = s;
  }

  private settleState(clinging: boolean, gliding: boolean): void {
    const b = this.body;
    if (b.grounded) {
      this.enter(Math.abs(b.vx) > 0.1 ? 'run' : 'idle');
    } else if (clinging) {
      this.enter('wallCling');
    } else if (gliding) {
      this.enter('glide');
    } else if (b.vy > 0) {
      if (this.state !== 'doubleJump') this.enter('jump');
    } else {
      this.enter('fall');
    }
    if (this.state !== 'dodge') this.invulnerable = false;
    this.stateTicks++;
  }
}
