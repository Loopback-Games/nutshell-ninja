/**
 * Movement tuning. Units: Hazel is 1 unit tall; seconds, units/s, units/s²; ticks at 120 Hz.
 * The camera shows about 7.5 units vertically.
 */
export const TUNING = {
  halfW: 0.22,
  height: 0.9,
  slideHeight: 0.5,
  gravity: 38,
  maxFall: 20,
  runSpeed: 6,
  groundAccel: 60,
  airAccel: 36,
  groundFriction: 50,
  // Tuned so the discrete (120 Hz, semi-implicit) apex is 2.4 units.
  jumpVel: 13.35,
  jumpCutMul: 0.45,
  doubleJumpVel: 11.5,
  airJumps: 1,
  coyoteTicks: 12,
  bufferTicks: 14,
  wallSlideMaxFall: 3,
  wallJumpVx: 7,
  wallJumpVy: 12.5,
  wallJumpLockTicks: 18,
  glideMaxFall: 2.2,
  glideSpeed: 7,
  glideDelayTicks: 24,
  /** How fast an open glide bleeds off a fast fall (units/s²), so it never snaps. */
  glideBrake: 120,
  dodgeTicks: 42,
  dodgeSpeed: 11,
  dodgeIFrom: 4,
  dodgeITo: 34,
  dodgeCooldownTicks: 30,
  slideTicks: 60,
  slideSpeed: 10,
  dropThroughTicks: 14,
} as const;
