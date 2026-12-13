import type { Difficulty } from './difficulty';
import { AXIS_STEPS, nextFrame, type InputFrame } from './input';
import type { LevelDef, Vec2 } from './level';
import { Sim } from './sim';

/** Held masks, run-length encoded. Edges are re-derived on playback, so they cannot disagree. */
export interface ReplayFile {
  version: 1;
  seed: number;
  level: string;
  difficulty: Difficulty;
  /** Where Hazel stands at tick 0 (and respawns until a checkpoint is lit); the spawn if absent. */
  start?: Vec2;
  /** simHash after the last frame, for checking that playback still matches the recording. */
  hash?: string;
  runs: Array<[held: number, axisQ: number, count: number]>;
}

/** A fresh sim set up the way the replay was recorded. */
export function simForReplay(level: LevelDef, file: ReplayFile): Sim {
  const sim = new Sim(level, file.difficulty, file.seed);
  if (file.start) {
    sim.player.body.x = file.start.x;
    sim.player.body.y = file.start.y;
    sim.checkpoint = { id: 'replay-start', x: file.start.x, y: file.start.y };
  }
  return sim;
}

export class ReplayRecorder {
  private readonly runs: ReplayFile['runs'] = [];

  constructor(private readonly meta: Omit<ReplayFile, 'version' | 'runs' | 'hash'>) {}

  push(f: InputFrame): void {
    const axisQ = Math.round(f.axisX * AXIS_STEPS);
    const last = this.runs[this.runs.length - 1];
    if (last && last[0] === f.held && last[1] === axisQ) last[2]++;
    else this.runs.push([f.held, axisQ, 1]);
  }

  toFile(hash?: string): ReplayFile {
    const file: ReplayFile = {
      version: 1,
      ...this.meta,
      runs: this.runs.map((r) => [r[0], r[1], r[2]]),
    };
    if (hash !== undefined) file.hash = hash;
    return file;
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

const DIFFICULTIES: readonly Difficulty[] = ['story', 'normal', 'ninja'];
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Checks a fetched or loaded replay's shape; anything malformed gives null. */
export function parseReplay(raw: unknown): ReplayFile | null {
  if (!isRecord(raw) || raw.version !== 1) return null;
  const { seed, level, difficulty, runs, start, hash } = raw;
  const diff = DIFFICULTIES.find((d) => d === difficulty);
  if (!isInt(seed) || typeof level !== 'string' || !diff || !Array.isArray(runs)) return null;
  const parsed: ReplayFile['runs'] = [];
  for (const r of runs) {
    if (!Array.isArray(r) || r.length !== 3) return null;
    const [held, axisQ, count] = r as unknown[];
    if (!isInt(held) || !isInt(axisQ) || !isInt(count) || count < 1 || held < 0) return null;
    parsed.push([held, axisQ, count]);
  }
  const file: ReplayFile = { version: 1, seed, level, difficulty: diff, runs: parsed };
  if (start !== undefined) {
    if (!isRecord(start) || typeof start.x !== 'number' || typeof start.y !== 'number')
      return null;
    file.start = { x: start.x, y: start.y };
  }
  if (hash !== undefined) {
    if (typeof hash !== 'string') return null;
    file.hash = hash;
  }
  return file;
}
