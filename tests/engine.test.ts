import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import { DT, FixedLoop, MAX_STEPS_PER_FRAME } from '../src/sim/loop';
import {
  ACTION_BIT,
  KEY_BINDINGS,
  PAD_BUTTONS,
  nextFrame,
  type Action,
  type InputFrame,
} from '../src/sim/input';
import { ReplayPlayer, ReplayRecorder } from '../src/sim/replay';

const ALL_ACTIONS = Object.keys(ACTION_BIT) as Action[];

describe('rng', () => {
  it('rng is reproducible', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 1000; i++) {
      const v = a.next();
      expect(v).toBe(b.next());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int stays in range', () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 7);
      expect(v >= 3 && v < 7 && Number.isInteger(v)).toBe(true);
    }
  });
});

describe('fixed loop', () => {
  it('loop runs whole steps and carries remainder', () => {
    let steps = 0;
    const loop = new FixedLoop(
      () => steps++,
      () => {},
    );
    expect(loop.advance(DT * 2.5)).toBe(2);
    expect(loop.advance(DT * 0.5)).toBe(1);
    expect(steps).toBe(3);
  });

  it('loop caps catch-up', () => {
    const loop = new FixedLoop(
      () => {},
      () => {},
    );
    expect(loop.advance(5)).toBe(MAX_STEPS_PER_FRAME);
    expect(loop.advance(0)).toBe(0);
  });

  it('render receives an interpolation alpha in [0,1)', () => {
    const alphas: number[] = [];
    const loop = new FixedLoop(
      () => {},
      (a) => alphas.push(a),
    );
    loop.advance(DT * 1.25);
    expect(alphas[0]).toBeCloseTo(0.25, 6);
  });
});

describe('input frames', () => {
  it('nextFrame derives edges', () => {
    const prev = ACTION_BIT.jump;
    const f = nextFrame(prev, ACTION_BIT.jump | ACTION_BIT.light, 0);
    expect(f.pressed).toBe(ACTION_BIT.light);
    expect(f.released).toBe(0);
    const g = nextFrame(f.held, ACTION_BIT.light, 0);
    expect(g.released).toBe(ACTION_BIT.jump);
  });

  it('quantizes the axis to 1/64 steps', () => {
    expect(nextFrame(0, 0, 0.5004).axisX).toBe(32 / 64);
    expect(nextFrame(0, 0, -2).axisX).toBe(-1);
  });

  it('bindings are total', () => {
    const keyActions = new Set(Object.values(KEY_BINDINGS));
    const padActions = new Set(Object.values(PAD_BUTTONS));
    for (const a of ALL_ACTIONS) {
      expect(keyActions.has(a), `keyboard ${a}`).toBe(true);
      // Up and down come from the stick; the D-pad's up and down swap weapons and cycle bombs.
      if (a !== 'up' && a !== 'down') expect(padActions.has(a), `pad ${a}`).toBe(true);
    }
  });
});

describe('replays', () => {
  it('replay round-trips', () => {
    const rec = new ReplayRecorder({ seed: 9, level: 'sandbox', difficulty: 'normal' });
    const frames: InputFrame[] = [];
    let held = 0;
    for (let i = 0; i < 500; i++) {
      const next = i % 37 < 20 ? ACTION_BIT.right | (i % 11 === 0 ? ACTION_BIT.jump : 0) : 0;
      const f = nextFrame(held, next, i % 50 < 25 ? 1 : -0.5);
      held = f.held;
      frames.push(f);
      rec.push(f);
    }
    const file = JSON.parse(JSON.stringify(rec.toFile()));
    const player = new ReplayPlayer(file);
    for (const f of frames) expect(player.next()).toEqual(f);
    expect(player.next()).toBeNull();
  });

  it('a constant mask encodes as a single run', () => {
    const rec = new ReplayRecorder({ seed: 1, level: 'x', difficulty: 'story' });
    let held = 0;
    for (let i = 0; i < 300; i++) {
      const f = nextFrame(held, ACTION_BIT.right, 1);
      held = f.held;
      rec.push(f);
    }
    expect(rec.toFile().runs).toEqual([[ACTION_BIT.right, 64, 300]]);
  });
});
