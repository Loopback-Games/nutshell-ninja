export const SIM_HZ = 120;
export const DT = 1 / SIM_HZ;
/** A hidden tab can return after seconds; catching all of that up would freeze the page. */
export const MAX_STEPS_PER_FRAME = 8;

/** Fixed-timestep accumulator: whole sim steps, render with the leftover fraction. */
/** Tolerance for accumulated float error, so 2.5 + 0.5 steps of DT really is 3 steps. */
const EPS = 1e-9;

export class FixedLoop {
  private acc = 0;

  constructor(
    private readonly step: () => void,
    private readonly render: (alpha: number) => void,
  ) {}

  advance(elapsedSeconds: number): number {
    this.acc += Math.max(0, elapsedSeconds);
    let steps = 0;
    while (this.acc >= DT - EPS && steps < MAX_STEPS_PER_FRAME) {
      this.step();
      this.acc = Math.max(0, this.acc - DT);
      steps++;
    }
    // Anything beyond the cap is dropped, not owed: the game slows down instead of spiralling.
    if (this.acc >= DT - EPS) this.acc = 0;
    this.render(this.acc / DT);
    return steps;
  }
}
