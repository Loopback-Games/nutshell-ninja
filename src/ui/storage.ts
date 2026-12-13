import { LAYOUTS, type PadLayout } from '../input/gamepad';
import type { Difficulty } from '../sim/difficulty';
import type { Rank } from '../sim/results';
import type { Preset } from '../view/quality';

export interface Settings {
  layout: PadLayout;
  difficulty: Difficulty;
  preset: Preset | 'auto';
  master: number;
  music: number;
  sfx: number;
}

export interface BestRun {
  timeTicks: number;
  rank: Rank;
  /** One flag per scroll in level order: ever found. */
  scrolls: boolean[];
}

export interface SaveData {
  version: 1;
  settings: Settings;
  best: Record<string, BestRun>;
}

export const SAVE_KEY = 'nutshell-ninja.save';

const DIFFICULTIES: readonly Difficulty[] = ['story', 'normal', 'ninja'];
const PRESETS: ReadonlyArray<Preset | 'auto'> = ['auto', 'high', 'medium', 'low'];
const RANKS: readonly Rank[] = ['D', 'C', 'B', 'A', 'S'];

export function defaultSave(): SaveData {
  return {
    version: 1,
    settings: {
      layout: 'auto',
      difficulty: 'normal',
      preset: 'auto',
      master: 0.8,
      music: 0.6,
      sfx: 0.8,
    },
    best: {},
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return options.find((o) => o === v) ?? fallback;
}

function volume(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function parseBest(v: unknown): BestRun | null {
  if (!isRecord(v)) return null;
  const { timeTicks, rank } = v;
  // Saves from before scrolls kept the same flags as golden acorns.
  const scrolls = v.scrolls ?? v.golden;
  if (typeof timeTicks !== 'number' || !Number.isFinite(timeTicks) || timeTicks < 0)
    return null;
  const r = RANKS.find((x) => x === rank);
  if (!r || !Array.isArray(scrolls) || !scrolls.every((g) => typeof g === 'boolean'))
    return null;
  return { timeTicks, rank: r, scrolls: scrolls.map(Boolean) };
}

/**
 * Reads the save. Missing or corrupt data gives the defaults; a damaged save keeps whichever
 * fields still parse, so one bad value does not wipe the player's settings and records.
 */
export function loadSave(storage: Storage): SaveData {
  const save = defaultSave();
  let raw: unknown;
  try {
    const text = storage.getItem(SAVE_KEY);
    if (text === null) return save;
    raw = JSON.parse(text);
  } catch {
    return save;
  }
  if (!isRecord(raw) || raw.version !== 1) return save;
  const d = save.settings;
  const s = isRecord(raw.settings) ? raw.settings : {};
  save.settings = {
    layout: oneOf(s.layout, LAYOUTS, d.layout),
    difficulty: oneOf(s.difficulty, DIFFICULTIES, d.difficulty),
    preset: oneOf(s.preset, PRESETS, d.preset),
    master: volume(s.master, d.master),
    music: volume(s.music, d.music),
    sfx: volume(s.sfx, d.sfx),
  };
  if (isRecord(raw.best)) {
    for (const [id, v] of Object.entries(raw.best)) {
      const b = parseBest(v);
      if (b) save.best[id] = b;
    }
  }
  return save;
}

/** Writes the save; a full or blocked storage loses the write rather than the game. */
export function writeSave(storage: Storage, s: SaveData): void {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    // Private browsing or a full quota: progress is simply not kept.
  }
}
