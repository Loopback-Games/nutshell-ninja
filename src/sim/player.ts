import { bodyBox, moveBody, type Body } from './body';
import { CollisionWorld } from './collision';
import { has, type InputFrame } from './input';
import { DT } from './loop';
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

export class Player {
  body: Body;
  state: PlayerState = 'idle';
  facing: 1 | -1 = 1;
  stateTicks = 0;
  invulnerable = false;
  /** Spawning mid-air gives no double jump until the first landing. */
  airJumpsLeft = 0;

  private sinceJumpPress = NEVER;
  private coyote = NEVER;
  private jumpCutAvailable = false;
  private sinceJump = NEVER;
  private wallLock = 0;
  private dodgeCooldown = 0;
  private dropTicks = 0;

  constructor(x: number, y: number) {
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

  updateMovement(input: InputFrame, world: CollisionWorld): void {
    const b = this.body;
    const pressed = (a: Parameters<typeof has>[1]) => has(input.pressed, a);
    const held = (a: Parameters<typeof has>[1]) => has(input.held, a);

    this.sinceJumpPress = pressed('jump') ? 0 : Math.min(NEVER, this.sinceJumpPress + 1);
    this.sinceJump = Math.min(NEVER, this.sinceJump + 1);
    this.coyote = b.grounded ? 0 : Math.min(NEVER, this.coyote + 1);
    if (this.dodgeCooldown > 0) this.dodgeCooldown--;
    if (this.wallLock > 0) this.wallLock--;
    if (this.dropTicks > 0) this.dropTicks--;
    if (b.grounded) this.airJumpsLeft = T.airJumps;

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

function approach(v: number, target: number, step: number): number {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}
