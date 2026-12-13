export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type Collider =
  | { kind: 'solid'; box: Box }
  /** Collides only from above, on its top edge. */
  | { kind: 'oneway'; box: Box }
  /** A walkable surface line, x0 < x1. Steeper than MAX_WALK_SLOPE it acts as a wall. */
  | { kind: 'slope'; x0: number; y0: number; x1: number; y1: number }
  /** Overlap only: never blocks. */
  | { kind: 'hazard'; box: Box; effect: 'water' | 'thorns' };

export const MAX_WALK_SLOPE = (40 * Math.PI) / 180;

export function boundsOf(c: Collider): Box {
  if (c.kind === 'slope') {
    return {
      minX: c.x0,
      maxX: c.x1,
      minY: Math.min(c.y0, c.y1),
      maxY: Math.max(c.y0, c.y1),
    };
  }
  return c.box;
}

export function overlaps(a: Box, b: Box): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/** Height of a slope's surface at x, or null outside its span. */
export function slopeHeight(c: Extract<Collider, { kind: 'slope' }>, x: number): number | null {
  if (x < c.x0 || x > c.x1) return null;
  return c.y0 + ((c.y1 - c.y0) * (x - c.x0)) / (c.x1 - c.x0);
}

export function isWalkable(c: Extract<Collider, { kind: 'slope' }>): boolean {
  return Math.atan2(Math.abs(c.y1 - c.y0), c.x1 - c.x0) <= MAX_WALK_SLOPE + 1e-9;
}

/**
 * Uniform-grid broadphase over the level's colliders, plus the few the sim adds and removes at
 * runtime (arena walls, erupting vines). Query order is deterministic.
 */
export class CollisionWorld {
  private readonly list: Collider[];
  private readonly cells = new Map<string, Collider[]>();

  constructor(
    colliders: readonly Collider[],
    private readonly cellSize = 4,
  ) {
    this.list = [...colliders];
    for (const c of colliders) this.index(c);
  }

  get colliders(): readonly Collider[] {
    return this.list;
  }

  add(c: Collider): void {
    this.list.push(c);
    this.index(c);
  }

  remove(c: Collider): void {
    const i = this.list.indexOf(c);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.forCells(boundsOf(c), (key) => {
      const cell = this.cells.get(key);
      const j = cell?.indexOf(c) ?? -1;
      if (cell && j >= 0) cell.splice(j, 1);
    });
  }

  private index(c: Collider): void {
    this.forCells(boundsOf(c), (key) => {
      let cell = this.cells.get(key);
      if (!cell) this.cells.set(key, (cell = []));
      cell.push(c);
    });
  }

  query(box: Box): readonly Collider[] {
    const seen = new Set<Collider>();
    this.forCells(box, (key) => {
      for (const c of this.cells.get(key) ?? []) {
        if (seen.has(c)) continue;
        const b = boundsOf(c);
        const hit =
          c.kind === 'slope'
            ? b.minX <= box.maxX &&
              b.maxX >= box.minX &&
              b.minY <= box.maxY &&
              b.maxY >= box.minY
            : overlaps(b, box);
        if (hit) seen.add(c);
      }
    });
    return [...seen];
  }

  /** Highest standable surface at x at or below fromY, no more than maxDrop below it. */
  groundHeightAt(x: number, fromY: number, maxDrop: number): number | null {
    return this.surfaceUnder(x - 1e-4, x + 1e-4, x, fromY + 1e-6, fromY - maxDrop);
  }

  /**
   * Highest surface top within [low, high] under a footprint [x0, x1]. Boxes count when the
   * footprint overlaps them; walkable slopes are sampled at the center cx.
   */
  surfaceUnder(x0: number, x1: number, cx: number, high: number, low: number): number | null {
    let best: number | null = null;
    for (const c of this.query({ minX: x0, maxX: x1, minY: low - 1e-3, maxY: high + 1e-3 })) {
      let top: number | null = null;
      if (c.kind === 'solid' || c.kind === 'oneway') {
        if (c.box.minX < x1 && c.box.maxX > x0) top = c.box.maxY;
      } else if (c.kind === 'slope' && isWalkable(c)) {
        top = slopeHeight(c, cx);
      }
      if (top !== null && top <= high && top >= low && (best === null || top > best))
        best = top;
    }
    return best;
  }

  private forCells(b: Box, fn: (key: string) => void): void {
    const s = this.cellSize;
    const x0 = Math.floor(b.minX / s);
    const x1 = Math.floor(b.maxX / s);
    const y0 = Math.floor(b.minY / s);
    const y1 = Math.floor(b.maxY / s);
    for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) fn(`${ix},${iy}`);
  }
}
