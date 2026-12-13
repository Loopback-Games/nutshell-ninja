import { MathUtils, Quaternion, Vector3, type Bone } from 'three';

const SCREEN_AXIS = new Vector3(0, 0, 1);
const WEIGHTS = [0.14, 0.18, 0.22, 0.24, 0.22];

/** A small bend shared across the chain. The hips already carry turns and flips. */
export class TailSpring {
  private angle = 0;
  private time = 0;
  private readonly parentRotation = new Quaternion();
  private readonly axis = new Vector3();
  private readonly rest: Quaternion[];

  constructor(private readonly bones: Bone[]) {
    this.rest = bones.map((bone) => bone.quaternion.clone());
  }

  update(dt: number, velocity: Vector3): void {
    if (dt <= 0) return;
    this.time += dt;
    const idle = 2.5 * Math.sin(this.time * 2.1);
    const trail = MathUtils.clamp(velocity.x * 0.75, -7, 7);
    this.angle = MathUtils.damp(this.angle, MathUtils.degToRad(idle + trail), 9, dt);
    this.bones.forEach((bone, i) => {
      const rest = this.rest[i];
      if (!rest || !bone.parent) return;
      bone.parent.getWorldQuaternion(this.parentRotation);
      this.axis.copy(SCREEN_AXIS).applyQuaternion(this.parentRotation.invert());
      // Constant mixer tracks can skip writes. Never compound last frame's bend.
      bone.quaternion
        .setFromAxisAngle(this.axis, this.angle * (WEIGHTS[i] ?? 0))
        .multiply(rest);
      bone.updateMatrixWorld(true);
    });
  }
}
