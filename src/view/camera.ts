import { MathUtils, type PerspectiveCamera } from 'three';
import type { Box } from '../sim/collision';
import type { Vec2 } from '../sim/level';

/** The usual distance from the play lane. */
export const CAMERA_DISTANCE = 12.5;
const DISTANCE = CAMERA_DISTANCE;
const FOV = 30;
const LOOKAHEAD = 2.0;
const DEAD_ZONE_Y = 1.0;
const OMEGA = 6;
/** The camera sits a little above its focus and looks slightly down, for depth. */
const HEIGHT = 2.55;
const AIM = 1.4;
/** Two-focus framing (a boss fight): the camera pulls back up to this distance. */
const MAX_DISTANCE = 26;
const PAIR_MARGIN = 1.5;
/** Roughly half a character's height: the middle of a body standing at y. */
const BODY_MID = 0.8;
/** Vertical room around the pair: heads above, the boss bar below. */
const PAIR_MARGIN_Y = 2.5;
/** A per-frame target move larger than this is a teleport, not motion. */
const TELEPORT = 2;
/** The player stays inside this fraction of the half-frame, whatever the springs do. */
const IN_FRAME = 0.85;

/** One axis of a critically damped spring that also follows the target's velocity. */
class Follow {
  x = 0;
  v = 0;
  private lastTarget: number | null = null;

  step(target: number, dt: number): void {
    if (dt <= 0) return;
    const last = this.lastTarget;
    // A teleport (respawn, boss spawn) is not motion: following its velocity would overshoot.
    const tv = last === null || Math.abs(target - last) > TELEPORT ? 0 : (target - last) / dt;
    this.lastTarget = target;
    const a = OMEGA * OMEGA * (target - this.x) + 2 * OMEGA * (tv - this.v);
    this.v += a * dt;
    this.x += this.v * dt;
  }

  snap(x: number): void {
    this.x = x;
    this.v = 0;
    this.lastTarget = x;
  }
}

/** Side-on follow camera: look-ahead, a vertical dead zone, and an optional arena lock. */
export class SideCamera {
  private readonly fx = new Follow();
  private readonly fy = new Follow();
  private readonly fd = new Follow();
  private lookahead = 0;
  private focusY: number | null = null;
  private bounds: Box | null = null;

  constructor(private readonly cam: PerspectiveCamera) {
    cam.fov = FOV;
    cam.updateProjectionMatrix();
    this.fd.snap(DISTANCE);
  }

  /** `also`, when given, is a second point to keep in frame (the boss). */
  follow(target: Vec2, facing: 1 | -1, _vy: number, dt: number, also?: Vec2): void {
    this.lookahead = MathUtils.damp(this.lookahead, also ? 0 : facing * LOOKAHEAD, 3, dt);
    if (this.focusY === null) {
      this.focusY = target.y;
      this.fx.snap(target.x + this.lookahead);
      this.fy.snap(target.y);
      this.fd.snap(DISTANCE);
    }
    if (target.y > this.focusY + DEAD_ZONE_Y) this.focusY = target.y - DEAD_ZONE_Y;
    if (target.y < this.focusY - DEAD_ZONE_Y) this.focusY = target.y + DEAD_ZONE_Y;

    let tx = target.x + this.lookahead;
    let ty = this.focusY;
    let td = DISTANCE;
    if (also) {
      tx = (target.x + also.x) / 2;
      // Center the two bodies, not their feet: the camera aims AIM above its focus.
      ty = (this.focusY + also.y) / 2 + BODY_MID - AIM;
      const halfW = Math.abs(target.x - also.x) / 2 + PAIR_MARGIN;
      const halfH = Math.abs(this.focusY - also.y) / 2 + PAIR_MARGIN_Y;
      const tanY = Math.tan(MathUtils.degToRad(this.cam.fov / 2));
      const perUnit = tanY * this.cam.aspect;
      td = MathUtils.clamp(Math.max(halfW / perUnit, halfH / tanY), DISTANCE, MAX_DISTANCE);
      // Too far apart to fit: keep the player in frame and let the boss run off the edge.
      const reach = td * perUnit - PAIR_MARGIN;
      if (Math.abs(tx - target.x) > reach) tx = target.x + Math.sign(also.x - target.x) * reach;
    }
    this.fd.step(td, dt);
    const d = this.fd.x;
    if (this.bounds) [tx, ty] = this.clamp(this.bounds, d, tx, ty);
    this.fx.step(tx, dt);
    this.fy.step(ty, dt);

    // Whatever the springs are doing, the player never leaves the frame.
    const reach =
      d * Math.tan(MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect * IN_FRAME;
    if (Math.abs(this.fx.x - target.x) > reach) {
      this.fx.x = target.x + Math.sign(this.fx.x - target.x) * reach;
      this.fx.v = 0;
    }
    let x = this.fx.x;
    let y = this.fy.x;
    if (this.bounds) [x, y] = this.clamp(this.bounds, d, x, y);
    this.cam.position.set(x, y + HEIGHT, d);
    this.cam.lookAt(x, y + AIM, 0);
  }

  /** The current camera distance from the play lane, for distance-aware fog. */
  get distance(): number {
    return this.fd.x;
  }

  /** A new run: unlock, and snap to the next target rather than gliding across the level. */
  reset(): void {
    this.bounds = null;
    this.focusY = null;
    this.lookahead = 0;
  }

  lock(bounds: Box | null): void {
    this.bounds = bounds;
  }

  private clamp(b: Box, distance: number, x: number, y: number): [number, number] {
    const halfH = distance * Math.tan(MathUtils.degToRad(this.cam.fov / 2));
    const halfW = halfH * this.cam.aspect;
    const cx =
      b.maxX - b.minX < 2 * halfW
        ? (b.minX + b.maxX) / 2
        : MathUtils.clamp(x, b.minX + halfW, b.maxX - halfW);
    const cy =
      b.maxY - b.minY < 2 * halfH
        ? (b.minY + b.maxY) / 2
        : MathUtils.clamp(y, b.minY + halfH, b.maxY - halfH);
    return [cx, cy];
  }
}
