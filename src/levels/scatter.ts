import type { Collider } from '../sim/collision';
import type { LevelDef } from '../sim/level';
import { Rng } from '../sim/rng';

type Dressing = LevelDef['dressing'];

/** Narrower solids are walls or posts, not ground worth planting on. */
const MIN_GROUND_WIDTH = 2.5;

/** The walkable ground height at x (highest wide solid or slope top), or null over a gap. */
export function groundAt(colliders: readonly Collider[], x: number): number | null {
  let best: number | null = null;
  for (const c of colliders) {
    let top: number | null = null;
    if (c.kind === 'solid') {
      if (c.box.maxX - c.box.minX < MIN_GROUND_WIDTH) continue;
      if (x >= c.box.minX && x <= c.box.maxX) top = c.box.maxY;
    } else if (c.kind === 'slope') {
      if (x >= c.x0 && x <= c.x1) top = c.y0 + ((x - c.x0) / (c.x1 - c.x0)) * (c.y1 - c.y0);
    }
    if (top !== null && (best === null || top > best)) best = top;
  }
  return best;
}

export interface ScatterOptions {
  fromX: number;
  toX: number;
  seed: number;
  /** Multiplies every density (1 = a lush glade). */
  density?: number;
}

/**
 * Deterministic forest dressing over [fromX, toX]: trees and logs behind the lane, flora and
 * rocks along it, and only low grass and flowers in front so the lane stays readable.
 */
export function scatterForest(colliders: readonly Collider[], o: ScatterOptions): Dressing {
  const rng = new Rng(o.seed);
  const d = o.density ?? 1;
  const out: Dressing = [];
  const put = (kind: string, x: number, z: number, scale: number) => {
    const y = groundAt(colliders, x);
    if (y === null) return;
    out.push({ kind, x, y, z, scale, seed: rng.int(1, 1 << 30) });
  };
  // Trees in two depth rows.
  for (let x = o.fromX + rng.range(0, 3); x < o.toX; x += rng.range(5, 8) / d) {
    put('tree', x, rng.range(-8.5, -6.5), rng.range(0.85, 1.15));
  }
  for (let x = o.fromX + rng.range(0, 4); x < o.toX; x += rng.range(4, 7) / d) {
    put('tree', x, rng.range(-17, -12.5), rng.range(1.0, 1.35));
  }
  // Undergrowth behind the lane.
  for (let x = o.fromX; x < o.toX; x += rng.range(0.6, 1.4) / d) {
    const r = rng.next();
    const kind =
      r < 0.35
        ? 'fern'
        : r < 0.55
          ? 'bush'
          : r < 0.75
            ? 'grassTuft'
            : r < 0.88
              ? 'flower'
              : 'mushroom';
    put(kind, x + rng.range(-0.3, 0.3), rng.range(-3.5, -1.2), rng.range(0.8, 1.3));
  }
  for (let x = o.fromX; x < o.toX; x += rng.range(5, 10) / d) {
    const r = rng.next();
    if (r < 0.4) put('rock', x, rng.range(-4, -1.8), rng.range(0.5, 1.1));
    else if (r < 0.65) put('log', x, rng.range(-4.5, -2.5), rng.range(0.8, 1.1));
    else if (r < 0.85) put('bigMushroom', x, rng.range(-3.5, -2), rng.range(0.7, 1.2));
  }
  // A sparse low fringe in front of the lane.
  for (let x = o.fromX; x < o.toX; x += rng.range(1.2, 2.6) / d) {
    put(rng.next() < 0.7 ? 'grassTuft' : 'flower', x, rng.range(0.9, 1.35), rng.range(0.7, 1));
  }
  return out;
}
