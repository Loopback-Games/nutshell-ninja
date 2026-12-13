import { MathUtils, type PerspectiveCamera } from 'three';
import type { Box } from '../sim/collision';
import type { Vec2 } from '../sim/level';

const DISTANCE = 12.5;
const FOV = 30;
const LOOKAHEAD = 2.0;
const DEAD_ZONE_Y = 1.0;
const OMEGA = 6;
/** The camera sits a little above its focus and looks slightly down, for depth. */
const HEIGHT = 2.0;
const AIM = 1.4;

/** One axis of a critically damped spring that also follows the target's velocity. */
class Follow {
  x = 0;
  v = 0;
  private lastTarget: number | null = null;

  step(target: number, dt: number): void {
    const tv = this.lastTarget === null ? 0 : (target - this.lastTarget) / dt;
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
  private lookahead = 0;
  private focusY: number | null = null;
  private bounds: Box | null = null;

  constructor(private readonly cam: PerspectiveCamera) {
    cam.fov = FOV;
    cam.updateProjectionMatrix();
  }

  follow(target: Vec2, facing: 1 | -1, _vy: number, dt: number): void {
    this.lookahead = MathUtils.damp(this.lookahead, facing * LOOKAHEAD, 3, dt);
    if (this.focusY === null) {
      this.focusY = target.y;
      this.fx.snap(target.x + this.lookahead);
      this.fy.snap(target.y);
    }
    if (target.y > this.focusY + DEAD_ZONE_Y) this.focusY = target.y - DEAD_ZONE_Y;
    if (target.y < this.focusY - DEAD_ZONE_Y) this.focusY = target.y + DEAD_ZONE_Y;

    let tx = target.x + this.lookahead;
    let ty = this.focusY;
    if (this.bounds) [tx, ty] = this.clamp(tx, ty);
    this.fx.step(tx, dt);
    this.fy.step(ty, dt);

    let x = this.fx.x;
    let y = this.fy.x;
    if (this.bounds) [x, y] = this.clamp(x, y);
    this.cam.position.set(x, y + HEIGHT, DISTANCE);
    this.cam.lookAt(x, y + AIM, 0);
  }

  lock(bounds: Box | null): void {
    this.bounds = bounds;
  }

  private clamp(x: number, y: number): [number, number] {
    const b = this.bounds!;
    const halfH = DISTANCE * Math.tan(MathUtils.degToRad(this.cam.fov / 2));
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
