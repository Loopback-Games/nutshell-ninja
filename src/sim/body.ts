import { CollisionWorld, isWalkable, overlaps, slopeHeight, type Box } from './collision';

/** A kinematic body. x is the feet center, y the feet bottom. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  halfW: number;
  height: number;
  grounded: boolean;
  wall: -1 | 0 | 1;
  onOneWay: boolean;
  hazard: 'water' | 'thorns' | null;
}

export interface MoveOpts {
  dropThrough: boolean;
  /** How far a grounded body is pulled down to stay on descending ground. */
  snapDown: number;
}

/** Feet are lifted by this much when testing walls, so the floor never reads as a wall. */
const SKIN = 1e-4;
const EPS = 1e-6;
/** A steep slope may rise this far above the feet before it blocks. */
const STEEP_TOLERANCE = 0.05;
const MAX_STEP_GRADIENT = Math.tan((40 * Math.PI) / 180);

/** Moves v toward target by at most step. */
export function approach(v: number, target: number, step: number): number {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}

export function bodyBox(b: Body, x = b.x, y = b.y): Box {
  return { minX: x - b.halfW, maxX: x + b.halfW, minY: y, maxY: y + b.height };
}

/** A box around a body's base, larger than the body, that it moves through the world with. */
export interface Hull {
  halfW: number;
  /** How far the hull reaches below the body's base. */
  below: number;
  height: number;
}

/**
 * Moves a body as if it were its hull: collisions use the hull's size, and the result (position,
 * velocity and contacts) is written back to the body. `scratch` is reused between calls.
 */
export function moveHull(
  b: Body,
  hull: Hull,
  scratch: Body,
  world: CollisionWorld,
  dt: number,
): void {
  Object.assign(scratch, b, { y: b.y - hull.below, halfW: hull.halfW, height: hull.height });
  moveBody(scratch, world, dt);
  b.x = scratch.x;
  b.y = scratch.y + hull.below;
  b.vx = scratch.vx;
  b.vy = scratch.vy;
  b.grounded = scratch.grounded;
  b.wall = scratch.wall;
  b.onOneWay = scratch.onOneWay;
  b.hazard = scratch.hazard;
}

/**
 * Moves a body by its velocity for dt, sub-stepping so no sub-move exceeds halfW on either
 * axis. Resolves X then Y. Zeroes the velocity component that hits something.
 */
export function moveBody(
  b: Body,
  world: CollisionWorld,
  dt: number,
  opts: Partial<MoveOpts> = {},
): void {
  const dropThrough = opts.dropThrough ?? false;
  const snapDown = opts.snapDown ?? 0.25;
  const wasGrounded = b.grounded;
  b.grounded = false;
  b.onOneWay = false;
  b.wall = 0;
  b.hazard = null;

  const n = Math.max(
    1,
    Math.ceil(Math.abs(b.vx * dt) / b.halfW),
    Math.ceil(Math.abs(b.vy * dt) / b.halfW),
  );
  let groundedNow = wasGrounded;
  for (let i = 0; i < n; i++) {
    const dx = (b.vx * dt) / n;
    if (dx !== 0) moveX(b, world, dx);
    const dy = (b.vy * dt) / n;
    moveY(b, world, dy, dropThrough);
    // Stay glued to the ground (uphill and downhill) while walking.
    if (!b.grounded && groundedNow && b.vy <= 0) {
      const rise = Math.abs(dx) * MAX_STEP_GRADIENT + 0.01;
      const top = support(b, world, b.y + rise, b.y - snapDown, dropThrough);
      if (top !== null) land(b, world, top);
    }
    groundedNow = b.grounded;
  }

  for (const c of world.query(bodyBox(b))) {
    if (c.kind === 'hazard' && overlaps(c.box, bodyBox(b))) b.hazard = c.effect;
  }
}

function moveX(b: Body, world: CollisionWorld, dx: number): void {
  let nx = b.x + dx;
  const dir = dx > 0 ? 1 : -1;
  const sweep: Box = {
    minX: Math.min(b.x, nx) - b.halfW,
    maxX: Math.max(b.x, nx) + b.halfW,
    minY: b.y + SKIN,
    maxY: b.y + b.height,
  };
  for (const c of world.query(sweep)) {
    if (c.kind === 'solid') {
      if (!overlaps(c.box, { ...bodyBox(b, nx), minY: b.y + SKIN })) continue;
      const limit = dir > 0 ? c.box.minX - b.halfW : c.box.maxX + b.halfW;
      if (dir > 0 ? limit < nx : limit > nx) {
        nx = limit;
        b.wall = dir;
      }
    } else if (c.kind === 'slope' && !isWalkable(c)) {
      const lead = nx + dir * b.halfW;
      const h = slopeHeight(c, lead);
      if (h === null || h <= b.y + STEEP_TOLERANCE) continue;
      // Contact where the surface is STEEP_TOLERANCE above the feet.
      const target = b.y + STEEP_TOLERANCE;
      const contact = c.x0 + ((target - c.y0) * (c.x1 - c.x0)) / (c.y1 - c.y0);
      const limit = contact - dir * b.halfW;
      if (dir > 0 ? limit < nx : limit > nx) {
        nx = limit;
        b.wall = dir;
      }
    }
  }
  if (b.wall !== 0) b.vx = 0;
  b.x = nx;
}

function moveY(b: Body, world: CollisionWorld, dy: number, dropThrough: boolean): void {
  if (dy > 0) {
    let ny = b.y + dy;
    const sweep: Box = {
      minX: b.x - b.halfW,
      maxX: b.x + b.halfW,
      minY: b.y + b.height,
      maxY: ny + b.height,
    };
    for (const c of world.query(sweep)) {
      if (c.kind !== 'solid') continue;
      if (c.box.minY >= b.y + b.height - EPS && c.box.minY - b.height < ny) {
        ny = c.box.minY - b.height;
        b.vy = 0;
      }
    }
    b.y = ny;
    return;
  }
  const ny = b.y + dy;
  const top = support(b, world, b.y + EPS, ny, dropThrough);
  if (top !== null) land(b, world, top);
  else b.y = ny;
}

/** Highest surface the feet can rest on between high and low. */
function support(
  b: Body,
  world: CollisionWorld,
  high: number,
  low: number,
  dropThrough: boolean,
): number | null {
  let best: number | null = null;
  const x0 = b.x - b.halfW;
  const x1 = b.x + b.halfW;
  for (const c of world.query({ minX: x0, maxX: x1, minY: low - 1e-3, maxY: high + 1e-3 })) {
    let top: number | null = null;
    if (c.kind === 'solid' || (c.kind === 'oneway' && !dropThrough)) {
      if (c.box.minX < x1 && c.box.maxX > x0) top = c.box.maxY;
    } else if (c.kind === 'slope' && isWalkable(c)) {
      top = slopeHeight(c, b.x);
    }
    if (top !== null && top <= high && top >= low && (best === null || top > best)) best = top;
  }
  return best;
}

function land(b: Body, world: CollisionWorld, top: number): void {
  b.y = top;
  b.vy = 0;
  b.grounded = true;
  b.onOneWay = world
    .query({ minX: b.x - b.halfW, maxX: b.x + b.halfW, minY: top - 1e-3, maxY: top + 1e-3 })
    .some(
      (c) =>
        c.kind === 'oneway' &&
        Math.abs(c.box.maxY - top) < 1e-6 &&
        c.box.minX < b.x + b.halfW &&
        c.box.maxX > b.x - b.halfW,
    );
}
