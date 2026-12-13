import type { Sim } from './sim';
import { rankIndex, type StyleRank } from './style';
import { SIM_HZ } from './loop';

export type Rank = StyleRank;

/** Six minutes: the slice's target length. */
export const DEFAULT_PAR_TICKS = 6 * 60 * SIM_HZ;
/** The level rank counts golden acorns out of this many. */
export const GOLDEN_PER_LEVEL = 5;
/** Each death costs this share of the deaths score; five or more score nothing. */
const DEATH_STEP = 0.2;

const RANK_LINES: ReadonlyArray<[Rank, number]> = [
  ['S', 0.9],
  ['A', 0.75],
  ['B', 0.55],
  ['C', 0.35],
];
/** Weighted sums like 0.15 + 0.2 must land on the 0.35 line, not a hair under it. */
const EPS = 1e-9;

/**
 * The level rank: time 40%, style 30%, deaths 20%, golden acorns 10%. Time scores fully at or
 * under par and nothing at twice par; style scores the best rank reached, D=0 to S=1.
 */
export function levelRank(r: {
  timeTicks: number;
  parTicks: number;
  deaths: number;
  bestStyle: Rank;
  golden: number;
}): Rank {
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const time = clamp01(2 - r.timeTicks / Math.max(1, r.parTicks));
  const style = rankIndex(r.bestStyle) / 4;
  const deaths = clamp01(1 - r.deaths * DEATH_STEP);
  const golden = clamp01(r.golden / GOLDEN_PER_LEVEL);
  const score = 0.4 * time + 0.3 * style + 0.2 * deaths + 0.1 * golden;
  for (const [rank, line] of RANK_LINES) if (score + EPS >= line) return rank;
  return 'D';
}

export interface RunResults {
  timeTicks: number;
  parTicks: number;
  acorns: number;
  acornsTotal: number;
  golden: number;
  goldenTotal: number;
  /** One flag per golden acorn in level order: found or not. */
  goldenFound: boolean[];
  bestCombo: number;
  deaths: number;
  rank: Rank;
}

/** What the results screen shows, read from a finished (or running) sim. */
export function runResults(sim: Sim): RunResults {
  const timeTicks = sim.finishTick ?? sim.tick;
  const parTicks = sim.level.parTicks ?? DEFAULT_PAR_TICKS;
  const acorns = sim.pickups.filter((p) => p.kind === 'acorn');
  const golden = sim.pickups.filter((p) => p.kind === 'goldenAcorn');
  const deaths = sim.deaths;
  const found = golden.filter((p) => p.collected).length;
  return {
    timeTicks,
    parTicks,
    acorns: acorns.filter((p) => p.collected).length,
    acornsTotal: acorns.length,
    golden: found,
    goldenTotal: golden.length,
    goldenFound: golden.map((p) => p.collected),
    bestCombo: sim.style.bestCombo,
    deaths,
    rank: levelRank({
      timeTicks,
      parTicks,
      deaths,
      bestStyle: sim.style.bestRank,
      golden: found,
    }),
  };
}
