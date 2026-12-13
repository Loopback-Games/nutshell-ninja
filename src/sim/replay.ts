import type { Difficulty } from './difficulty';
import { AXIS_STEPS, nextFrame, type InputFrame } from './input';

/** Held masks, run-length encoded. Edges are re-derived on playback, so they cannot disagree. */
export interface ReplayFile {
  version: 1;
  seed: number;
  level: string;
  difficulty: Difficulty;
  runs: Array<[held: number, axisQ: number, count: number]>;
}

export class ReplayRecorder {
  private readonly runs: ReplayFile['runs'] = [];

  constructor(private readonly meta: Omit<ReplayFile, 'version' | 'runs'>) {}

  push(f: InputFrame): void {
    const axisQ = Math.round(f.axisX * AXIS_STEPS);
    const last = this.runs[this.runs.length - 1];
    if (last && last[0] === f.held && last[1] === axisQ) last[2]++;
    else this.runs.push([f.held, axisQ, 1]);
  }

  toFile(): ReplayFile {
    return { version: 1, ...this.meta, runs: this.runs.map((r) => [r[0], r[1], r[2]]) };
  }
}

export class ReplayPlayer {
  private run = 0;
  private used = 0;
  private prevHeld = 0;

  constructor(private readonly file: ReplayFile) {}

  next(): InputFrame | null {
    let r = this.file.runs[this.run];
    while (r && this.used >= r[2]) {
      this.run++;
      this.used = 0;
      r = this.file.runs[this.run];
    }
    if (!r) return null;
    this.used++;
    const f = nextFrame(this.prevHeld, r[0], r[1] / AXIS_STEPS);
    this.prevHeld = f.held;
    return f;
  }
}
