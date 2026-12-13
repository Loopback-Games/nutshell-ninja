export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S';

const COMBO_RESET_TICKS = 240;
const DECAY_AFTER_TICKS = 180;

const RANK_ORDER: readonly StyleRank[] = ['D', 'C', 'B', 'A', 'S'];

/** 0 for D up to 4 for S. */
export function rankIndex(r: StyleRank): number {
  return RANK_ORDER.indexOf(r);
}

export function rankFor(points: number): StyleRank {
  if (points >= 3500) return 'S';
  if (points >= 2000) return 'A';
  if (points >= 1000) return 'B';
  if (points >= 400) return 'C';
  return 'D';
}

/** Combo counter and style points: variety and long strings score, spam and getting hit cost. */
export class StyleMeter {
  combo = 0;
  points = 0;
  rank: StyleRank = 'D';
  /** Best combo this run, for the results screen. */
  bestCombo = 0;
  /** Best style rank reached this run, for the level rank. */
  bestRank: StyleRank = 'D';
  private idle = 0;
  private lastMove = '';
  private repeats = 0;

  onHit(move: string, damage: number): void {
    this.repeats = move === this.lastMove ? this.repeats + 1 : 1;
    this.lastMove = move;
    let pts = damage * 10 * (1 + 0.1 * Math.min(this.combo, 20));
    if (this.repeats >= 3) pts *= 0.5;
    this.points += pts;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.idle = 0;
    this.rank = rankFor(this.points);
    if (rankIndex(this.rank) > rankIndex(this.bestRank)) this.bestRank = this.rank;
  }

  onHurt(): void {
    this.points *= 0.5;
    this.combo = 0;
    this.repeats = 0;
    this.lastMove = '';
    this.rank = rankFor(this.points);
  }

  /** Once per sim tick. */
  update(): void {
    this.idle++;
    if (this.idle >= COMBO_RESET_TICKS) {
      this.combo = 0;
      this.repeats = 0;
      this.lastMove = '';
    }
    if (this.idle > DECAY_AFTER_TICKS) this.points = Math.max(0, this.points - 1);
    this.rank = rankFor(this.points);
  }
}
