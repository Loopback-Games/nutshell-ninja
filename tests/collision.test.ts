import { describe, expect, it } from 'vitest';
import { CollisionWorld, type Box, type Collider } from '../src/sim/collision';
import { moveBody, type Body } from '../src/sim/body';
import { DT } from '../src/sim/loop';
import { Rng } from '../src/sim/rng';
import { solid } from '../src/sim/level';

const G = 38;
const floor: Collider = { kind: 'solid', box: { minX: -50, minY: -2, maxX: 50, maxY: 0 } };

function body(x: number, y: number, vx = 0, vy = 0): Body {
  return {
    x,
    y,
    vx,
    vy,
    halfW: 0.22,
    height: 0.9,
    grounded: false,
    wall: 0,
    onOneWay: false,
    hazard: null,
  };
}

function simulate(
  b: Body,
  world: CollisionWorld,
  seconds: number,
  each?: (b: Body, i: number) => void,
  opts?: { dropThrough?: boolean },
): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    each?.(b, i);
    if (!b.grounded) b.vy -= G * DT;
    moveBody(b, world, DT, opts);
  }
}

describe('collision', () => {
  it('falls and lands on solid', () => {
    const w = new CollisionWorld([floor]);
    const b = body(0, 5);
    simulate(b, w, 2);
    expect(b.y).toBeCloseTo(0, 6);
    expect(b.grounded).toBe(true);
    expect(b.vy).toBe(0);
  });

  it('no tunneling at max speed', () => {
    const wall: Collider = { kind: 'solid', box: { minX: 5, minY: 0, maxX: 5.1, maxY: 10 } };
    const w = new CollisionWorld([floor, wall]);
    const b = body(0, 0);
    simulate(b, w, 1, (bb) => (bb.vx = 60));
    expect(b.x + b.halfW).toBeCloseTo(5, 6);
    expect(b.wall).toBe(1);
  });

  it('oneway from below passes', () => {
    const plat: Collider = { kind: 'oneway', box: { minX: -2, minY: 1.8, maxX: 2, maxY: 2 } };
    const w = new CollisionWorld([floor, plat]);
    const b = body(0, 0, 0, 13.5);
    b.grounded = false;
    simulate(b, w, 1.5);
    expect(b.y).toBeCloseTo(2, 6);
    expect(b.grounded).toBe(true);
    expect(b.onOneWay).toBe(true);
  });

  it('drop through', () => {
    const plat: Collider = { kind: 'oneway', box: { minX: -2, minY: 1.8, maxX: 2, maxY: 2 } };
    const w = new CollisionWorld([floor, plat]);
    const b = body(0, 2);
    simulate(b, w, 0.1);
    expect(b.grounded).toBe(true);
    simulate(b, w, 0.6, undefined, { dropThrough: true });
    expect(b.y).toBeCloseTo(0, 6);
  });

  it('slope walk', () => {
    const t = Math.tan((30 * Math.PI) / 180);
    const slope: Collider = { kind: 'slope', x0: 0, y0: 0, x1: 10, y1: 10 * t };
    const w = new CollisionWorld([
      { kind: 'solid', box: { minX: -10, minY: -2, maxX: 0, maxY: 0 } },
      slope,
    ]);
    const b = body(-1, 0);
    simulate(b, w, 0.05);
    simulate(b, w, 1, (bb) => {
      bb.vx = 6;
      if (bb.x > 0.5 && bb.x < 9.5) {
        expect(bb.grounded).toBe(true);
        expect(bb.y).toBeCloseTo(bb.x * t, 3);
      }
    });
    expect(b.x).toBeGreaterThan(4);
  });

  it('downhill slope keeps the body glued', () => {
    const t = Math.tan((30 * Math.PI) / 180);
    const w = new CollisionWorld([{ kind: 'slope', x0: 0, y0: 10 * t, x1: 10, y1: 0 }]);
    const b = body(1, 9 * t);
    simulate(b, w, 0.05);
    simulate(b, w, 1, (bb) => {
      bb.vx = 6;
      if (bb.x > 1.5 && bb.x < 9) expect(bb.grounded).toBe(true);
    });
  });

  it('steep slope is a wall', () => {
    const t = Math.tan((60 * Math.PI) / 180);
    const w = new CollisionWorld([floor, { kind: 'slope', x0: 2, y0: 0, x1: 4, y1: 2 * t }]);
    const b = body(0, 0);
    simulate(b, w, 1, (bb) => (bb.vx = 6));
    expect(b.x).toBeLessThan(2.3);
    expect(b.y).toBeLessThan(0.5);
  });

  it('hazard flag', () => {
    const w = new CollisionWorld([
      floor,
      { kind: 'hazard', box: { minX: 1, minY: 0, maxX: 3, maxY: 0.5 }, effect: 'water' },
    ]);
    const b = body(0, 0);
    simulate(b, w, 0.5, (bb) => (bb.vx = 4));
    expect(b.x).toBeGreaterThan(1.5);
    expect(b.hazard).toBe('water');
  });

  it('grid query', () => {
    const r = new Rng(5);
    const colliders: Collider[] = [];
    for (let i = 0; i < 10000; i++) {
      const x = r.range(-500, 500);
      const y = r.range(-50, 50);
      colliders.push({
        kind: 'solid',
        box: { minX: x, minY: y, maxX: x + r.range(0.1, 6), maxY: y + r.range(0.1, 6) },
      });
    }
    const w = new CollisionWorld(colliders);
    const overlaps = (a: Box, b: Box) =>
      a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
    for (let k = 0; k < 50; k++) {
      const q: Box = { minX: r.range(-500, 490), minY: r.range(-50, 40), maxX: 0, maxY: 0 };
      q.maxX = q.minX + r.range(0.5, 12);
      q.maxY = q.minY + r.range(0.5, 12);
      const got = new Set(w.query(q));
      const want = colliders.filter((c) => c.kind === 'solid' && overlaps(c.box, q));
      expect(got.size).toBe(want.length);
      for (const c of want) expect(got.has(c)).toBe(true);
    }
  });

  it('groundHeightAt finds the highest surface below', () => {
    const plat: Collider = { kind: 'oneway', box: { minX: -2, minY: 1.8, maxX: 2, maxY: 2 } };
    const w = new CollisionWorld([floor, plat]);
    expect(w.groundHeightAt(0, 5, 10)).toBe(2);
    expect(w.groundHeightAt(0, 1.5, 10)).toBe(0);
    expect(w.groundHeightAt(80, 5, 10)).toBeNull();
  });
});

describe('CollisionWorld changes', () => {
  it('adds and removes colliders at runtime', () => {
    const w = new CollisionWorld([solid(-10, 10, 0)]);
    const wall = solid(3, 4, 5, 0);
    const probe = { minX: 3.2, maxX: 3.8, minY: 1, maxY: 2 };
    expect(w.query(probe)).toEqual([]);
    w.add(wall);
    expect(w.query(probe)).toEqual([wall]);
    expect(w.colliders).toContain(wall);
    w.remove(wall);
    expect(w.query(probe)).toEqual([]);
    expect(w.colliders).not.toContain(wall);
  });
});
