import type { Collider } from '../sim/collision';
import type { LevelDef } from '../sim/level';
import { Rng } from '../sim/rng';

type Dressing = LevelDef['dressing'];

/** Narrower solids are walls or posts, not ground worth planting on. */
const MIN_GROUND_WIDTH = 2.5;

/** Where water gives way to its far bank, in depth: the stream runs in front of this z. */
export const BANK_Z = -6;

/** The top of the highest other solid at x that is at or below y, or null if none. */
export function floorUnder(
  colliders: readonly Collider[],
  self: Collider,
  x: number,
  y: number,
): number | null {
  let best: number | null = null;
  for (const c of colliders) {
    if (c === self || c.kind !== 'solid') continue;
    if (x < c.box.minX || x > c.box.maxX || c.box.maxY > y + 1e-6) continue;
    if (best === null || c.box.maxY > best) best = c.box.maxY;
  }
  return best;
}

/** A solid hanging over open floor (a tunnel ceiling), as opposed to one resting on the ground. */
export function isOverhang(colliders: readonly Collider[], c: Collider, x: number): boolean {
  if (c.kind !== 'solid') return false;
  const floor = floorUnder(colliders, c, x, c.box.minY);
  return floor !== null && c.box.minY > floor + 0.5;
}

/**
 * The walkable ground height at x (highest wide solid or slope top), or null over a gap.
 * Overhangs don't count: what grows under a tunnel ceiling grows on the tunnel floor.
 */
export function groundAt(colliders: readonly Collider[], x: number): number | null {
  let best: number | null = null;
  for (const c of colliders) {
    let top: number | null = null;
    if (c.kind === 'solid') {
      if (c.box.maxX - c.box.minX < MIN_GROUND_WIDTH) continue;
      if (x >= c.box.minX && x <= c.box.maxX && !isOverhang(colliders, c, x)) top = c.box.maxY;
    } else if (c.kind === 'slope') {
      if (x >= c.x0 && x <= c.x1) top = c.y0 + ((x - c.x0) / (c.x1 - c.x0)) * (c.y1 - c.y0);
    }
    if (top !== null && (best === null || top > best)) best = top;
  }
  return best;
}

type Water = Extract<Collider, { kind: 'hazard' }>;

/** The water hazard at x (with a little margin for the banks), if any. */
export function waterAt(colliders: readonly Collider[], x: number): Water | null {
  for (const c of colliders) {
    if (c.kind === 'hazard' && c.effect === 'water') {
      if (x >= c.box.minX - 0.3 && x <= c.box.maxX + 0.3) return c;
    }
  }
  return null;
}

/** The height of the ground on either side of a stream: its far bank sits level with it. */
export function bankHeight(colliders: readonly Collider[], w: Water): number {
  let best: number | null = null;
  for (const x of [w.box.minX - 0.01, w.box.maxX + 0.01]) {
    const y = groundAt(colliders, x);
    if (y !== null && (best === null || y > best)) best = y;
  }
  return best ?? w.box.maxY + 0.4;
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
  const put = planter(colliders, rng, out);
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
  // Layered thickets hide the far edge of the terrain and soften the tree bases.
  for (let x = o.fromX; x < o.toX; x += rng.range(1.2, 2.5) / d) {
    put('bush', x, rng.range(-11, -6.8), rng.range(0.85, 2.25));
    put('fern', x, rng.range(-5.8, -3.9), rng.range(1.1, 2.1));
  }
  return out;
}

function planter(colliders: readonly Collider[], rng: Rng, out: Dressing) {
  return (kind: string, x: number, z: number, scale: number) => {
    // Over a stream, only the far bank is planted.
    const w = waterAt(colliders, x);
    if (w && z > BANK_Z - 0.5) return;
    const y = w ? bankHeight(colliders, w) : groundAt(colliders, x);
    if (y === null) return;
    out.push({ kind, x, y, z, scale, seed: rng.int(1, 1 << 30) });
  };
}

/**
 * The extras that give a section its mood, on top of the shared forest: meadow flowers, glowing
 * mushrooms under the roots, boulders along the creek, a thicker gauntlet and a bramble ring
 * around the boss clearing.
 */
export function scatterMood(
  colliders: readonly Collider[],
  section: LevelDef['sections'][number],
  seed: number,
): Dressing {
  const rng = new Rng(seed * 7919 + 17);
  const out: Dressing = [];
  const put = planter(colliders, rng, out);
  const { fromX, toX } = section;
  const every = (lo: number, hi: number, f: (x: number) => void) => {
    for (let x = fromX + rng.range(0, lo); x < toX; x += rng.range(lo, hi)) f(x);
  };
  switch (section.mood) {
    case 'meadow':
      every(0.4, 0.9, (x) => put('flower', x, rng.range(-3, -1), rng.range(0.9, 1.3)));
      every(0.8, 1.6, (x) => put('flower', x, rng.range(0.9, 1.4), rng.range(0.8, 1.1)));
      every(0.6, 1.2, (x) => put('grassTuft', x, rng.range(-2.5, -0.9), rng.range(1, 1.4)));
      break;
    case 'roots':
      every(1.5, 3.5, (x) =>
        put('glowMushroom', x, rng.range(-3.8, -1.7), rng.range(1.0, 1.85)),
      );
      every(4, 7, (x) => put('glowMushroom', x, rng.range(0.9, 1.3), rng.range(0.35, 0.6)));
      every(3, 6, (x) => put('bigMushroom', x, rng.range(-4.5, -3), rng.range(1, 1.6)));
      break;
    case 'canopy':
      every(1, 2, (x) => {
        // Long fronds can poke through the back of a hollow into the slide lane.
        const behindTrunk = colliders.some(
          (c) =>
            c.kind === 'solid' &&
            x >= c.box.minX &&
            x <= c.box.maxX &&
            isOverhang(colliders, c, x),
        );
        put('fern', x, rng.range(-3, behindTrunk ? -2 : -1.2), rng.range(1.1, 1.5));
      });
      // A great oak behind each high branch, so the branch grows out of its crown.
      for (const c of colliders) {
        if (c.kind !== 'oneway' || c.box.maxY < 6) continue;
        const cx = (c.box.minX + c.box.maxX) / 2;
        if (cx < fromX || cx >= toX) continue;
        put('tree', cx + rng.range(-0.8, 0.8), rng.range(-6.5, -5.5), (c.box.maxY + 1.8) / 9);
      }
      break;
    case 'creek':
      // Low waterline rocks and a taller, broken silhouette behind the bank.
      every(0.65, 1.6, (x) => put('rock', x, rng.range(-7, -6.5), rng.range(0.6, 1.7)));
      every(0.25, 0.65, (x) => put('grassTuft', x, rng.range(-7.8, -6.5), rng.range(1.5, 3.5)));
      every(0.7, 1.6, (x) => put('bush', x, rng.range(-16, -10), rng.range(1.3, 2.9)));
      every(2, 4, (x) => put('rock', x, rng.range(-3.5, -1.2), rng.range(0.6, 1.3)));
      every(0.5, 1, (x) => put('grassTuft', x, rng.range(-2, 1.3), rng.range(1.1, 1.5)));
      break;
    case 'gauntlet':
      every(4, 7, (x) => put('log', x, rng.range(-4, -2.5), rng.range(0.9, 1.2)));
      every(3, 5, (x) => put('rock', x, rng.range(-3.5, -1.5), rng.range(0.7, 1.2)));
      every(1, 2, (x) => put('bush', x, rng.range(-3, -1.4), rng.range(1, 1.4)));
      break;
    case 'boss':
      // A ring of bramble behind the clearing, thickest at its edges.
      every(1.2, 2.2, (x) => put('bramble', x, rng.range(-6, -3), rng.range(0.9, 1.5)));
      every(2.5, 4, (x) => put('bramble', x, rng.range(-10, -7), rng.range(1.3, 2)));
      break;
  }
  return out;
}
