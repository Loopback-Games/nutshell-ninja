import { MathUtils, Quaternion, Vector3, type Bone } from 'three';

const MAX_ANGLE = MathUtils.degToRad(15);
const WEIGHTS = [0.45, 0.65, 0.85, 1, 1];
const GAIN = 0.022;

const _q = new Quaternion();
const _pq = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const Z = new Vector3(0, 0, 1);

/**
 * Cosmetic secondary motion for the tail chain: a damped spring about the screen axis, driven
 * by the root's acceleration (the tail lags behind every change of speed) plus a slow idle sway.
 * Runs after the mixer, at render time; it never touches sim state.
 */
export class TailSpring {
  private angle = 0;
  private velocity = 0;
  private prevVel: Vector3 | null = null;
  private time = 0;

  constructor(
    private readonly bones: Bone[],
    private readonly stiffness = 120,
    private readonly damping = 12,
  ) {}

  update(dt: number, rootVelocity: Vector3): void {
    const first = this.bones[0];
    const last = this.bones[this.bones.length - 1];
    if (dt <= 0 || !first || !last) return;
    this.time += dt;
    const accel = this.prevVel
      ? _a.copy(rootVelocity).sub(this.prevVel).divideScalar(dt)
      : _a.set(0, 0, 0);
    this.prevVel = (this.prevVel ?? new Vector3()).copy(rootVelocity);

    // Tail direction (root → tip) in world space; lag force is -accel; torque = r × F.
    const r = last.getWorldPosition(_b).sub(first.getWorldPosition(new Vector3())).normalize();
    const torque = -(r.x * accel.y - r.y * accel.x);
    const sway = Math.sin(this.time * 2.1) * MathUtils.degToRad(2);

    const acc =
      -this.stiffness * this.angle -
      this.damping * this.velocity +
      GAIN * torque * this.stiffness;
    this.velocity += acc * dt;
    this.angle = MathUtils.clamp(this.angle + this.velocity * dt, -MAX_ANGLE, MAX_ANGLE);

    this.bones.forEach((bone, i) => {
      const w = WEIGHTS[i] ?? 1;
      const worldAngle = MathUtils.clamp((this.angle + sway) * w, -MAX_ANGLE, MAX_ANGLE);
      // World-axis rotation expressed in the bone's parent space, applied on top of the clip.
      if (!bone.parent) return;
      bone.parent.getWorldQuaternion(_pq);
      _q.setFromAxisAngle(Z, worldAngle);
      const local = _pq.clone().invert().multiply(_q).multiply(_pq);
      bone.quaternion.premultiply(local);
      bone.updateMatrixWorld(true);
    });
  }
}
