import { CollisionWorld, overlaps, type Box } from './collision';
import type { LevelDef, Vec2 } from './level';
import { canReach } from './reach';
import { TUNING } from './tuning';

export interface LevelIssue {
  code: string;
  message: string;
  at?: Vec2;
}

export interface ValidateOptions {
  /**
   * Also enforce the vertical slice's content rules: 3 checkpoints, 5 scrolls, one boss
   * start and one arena lock. Off for test beds like the sandbox.
   */
  slice?: boolean;
  /** Skip the (slow) reachability runs. */
  skipRoutes?: boolean;
}

const STAND_TOLERANCE = 0.05;
const GROUND_ENEMIES = new Set(['beetle', 'cat', 'raccoon', 'pigeon']);

function standsOn(world: CollisionWorld, at: Vec2): boolean {
  const h = world.groundHeightAt(at.x, at.y + STAND_TOLERANCE, STAND_TOLERANCE * 2);
  return h !== null && Math.abs(h - at.y) <= STAND_TOLERANCE;
}

function inSolid(l: LevelDef, box: Box): boolean {
  return l.colliders.some((c) => c.kind === 'solid' && overlaps(c.box, box));
}

function standingBox(at: Vec2, halfW: number, height: number): Box {
  return { minX: at.x - halfW, maxX: at.x + halfW, minY: at.y + 0.01, maxY: at.y + height };
}

/** Everything wrong with a level, or [] if it is sound. */
export function validateLevel(l: LevelDef, opts: ValidateOptions = {}): LevelIssue[] {
  const slice = opts.slice ?? true;
  const issues: LevelIssue[] = [];
  const world = new CollisionWorld(l.colliders);
  const add = (code: string, message: string, at?: Vec2) =>
    issues.push(at ? { code, message, at } : { code, message });

  // Standing things stand on something.
  if (!standsOn(world, l.spawn)) add('floating-spawn', 'spawn is not on a surface', l.spawn);
  for (const c of l.checkpoints) {
    if (!standsOn(world, c))
      add('floating-checkpoint', `checkpoint ${c.id} is not on a surface`, c);
  }
  for (const e of l.enemies) {
    if (GROUND_ENEMIES.has(e.kind) && !standsOn(world, e)) {
      add('floating-enemy', `${e.kind} is not on a surface`, { x: e.x, y: e.y });
    }
  }

  // Nothing starts inside a solid.
  const player = standingBox(l.spawn, TUNING.halfW, TUNING.height);
  if (inSolid(l, player)) add('spawn-in-solid', 'spawn overlaps a solid', l.spawn);
  for (const c of l.checkpoints) {
    if (inSolid(l, standingBox(c, 0.1, 1.2))) {
      add('checkpoint-in-solid', `checkpoint ${c.id} overlaps a solid`, c);
    }
  }
  for (const p of l.pickups) {
    const box = { minX: p.x - 0.15, maxX: p.x + 0.15, minY: p.y - 0.15, maxY: p.y + 0.15 };
    if (inSolid(l, box)) add('pickup-in-solid', `${p.kind} overlaps a solid`, p);
  }
  for (const e of l.enemies) {
    if (inSolid(l, standingBox(e, 0.3, 0.5))) {
      add('enemy-in-solid', `${e.kind} overlaps a solid`, { x: e.x, y: e.y });
    }
    for (const q of e.perch ?? []) {
      if (inSolid(l, standingBox(q, 0.3, 0.45)))
        add('perch-in-solid', 'perch overlaps a solid', q);
    }
  }

  // Sections tile the level's width with no gaps or overlaps.
  const sections = [...l.sections].sort((a, b) => a.fromX - b.fromX);
  let edge = l.bounds.minX;
  for (const s of sections) {
    if (Math.abs(s.fromX - edge) > 1e-6) {
      add('section-gap', `section ${s.id} starts at ${s.fromX}, expected ${edge}`, {
        x: s.fromX,
        y: 0,
      });
    }
    edge = s.toX;
  }
  if (Math.abs(edge - l.bounds.maxX) > 1e-6) {
    add('section-gap', `sections end at ${edge}, level at ${l.bounds.maxX}`, { x: edge, y: 0 });
  }

  if (slice) {
    if (l.checkpoints.length !== 3) {
      add('checkpoint-count', `expected 3 checkpoints, found ${l.checkpoints.length}`);
    }
    const scrolls = l.pickups.filter((p) => p.kind === 'scroll').length;
    if (scrolls !== 5) add('scroll-count', `expected 5 scrolls, found ${scrolls}`);
    for (const kind of ['bossStart', 'arenaLock'] as const) {
      const n = l.triggers.filter((t) => t.kind === kind).length;
      if (n !== 1) add(`${kind}-count`, `expected one ${kind} trigger, found ${n}`);
    }
  }

  if (!opts.skipRoutes) {
    for (const r of l.route) {
      if (!canReach(l, r.from, r.to, world)) {
        add(
          'unreachable',
          `cannot get from (${r.from.x}, ${r.from.y}) to (${r.to.x}, ${r.to.y})`,
          r.from,
        );
      }
    }
  }
  return issues;
}
