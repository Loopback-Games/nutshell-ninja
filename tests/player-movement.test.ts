import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/sim/tuning';
import { FLOOR, mask, peak, run } from './helpers/run';

const settle = 10; // ticks to land at spawn before the script starts

describe('player movement', () => {
  it('runs at run speed', () => {
    const { trace } = run([FLOOR], (t) => (t > settle ? mask('right') : 0), 120);
    expect(trace.at(-1)!.vx).toBeCloseTo(TUNING.runSpeed, 6);
    expect(trace.at(-1)!.state).toBe('run');
  });

  it('jump apex', () => {
    const { trace } = run([FLOOR], (t) => (t > settle ? mask('jump') : 0), 120);
    expect(peak(trace)).toBeGreaterThan(2.35);
    expect(peak(trace)).toBeLessThan(2.45);
  });

  it('short hop', () => {
    const { trace } = run(
      [FLOOR],
      (t) => (t > settle && t <= settle + 3 ? mask('jump') : 0),
      120,
    );
    expect(peak(trace)).toBeLessThan(1.0);
    expect(peak(trace)).toBeGreaterThan(0.2);
  });

  it('coyote', () => {
    const ledge = [{ kind: 'solid' as const, box: { minX: -100, minY: -2, maxX: 0, maxY: 0 } }];
    const lowFloor = {
      kind: 'solid' as const,
      box: { minX: -100, minY: -22, maxX: 100, maxY: -20 },
    };
    const leave = (lag: number) => {
      let offAt = -1;
      return run(
        [...ledge, lowFloor],
        (t, p) => {
          if (offAt < 0 && t > settle && !p.body.grounded) offAt = t;
          if (offAt >= 0 && t === offAt + lag) return mask('jump');
          return offAt < 0 ? mask('right') : 0;
        },
        200,
        { x: -2, y: 0 },
      );
    };
    // A ground jump (13.35) is distinguishable from the double jump (11.5) it falls back to.
    const groundJump = (t: { vy: number }) => t.vy > TUNING.doubleJumpVel + 0.5;
    expect(leave(10).trace.some(groundJump)).toBe(true);
    expect(leave(14).trace.some(groundJump)).toBe(false);
  });

  it('buffer', () => {
    // Fall from 3 units; press jump 12 ticks before touching down, release, and expect a jump.
    const drop = run([FLOOR], () => 0, 200, { x: 0, y: 3 });
    const landTick = drop.trace.findIndex((s) => s.grounded);
    const { trace } = run(
      [FLOOR],
      // A single-tick tap: holding jump in the air would glide and change the landing tick.
      (t) => (t === landTick - 12 ? mask('jump') : 0),
      landTick + 30,
      { x: 0, y: 3 },
    );
    // The buffered jump fires on the landing tick itself.
    expect(trace[landTick]!.vy).toBeCloseTo(TUNING.jumpVel, 6);
    // A tap is a short hop: released jump cuts the rise, but the feet have left the ground.
    expect(trace[landTick + 2]!.y).toBeGreaterThan(0);
    expect(trace[landTick + 2]!.grounded).toBe(false);
  });

  it('double jump once', () => {
    // Hold each jump so variable jump height does not cut it; release before the next press.
    const holding = (t: number) =>
      (t >= settle + 1 && t < settle + 25) ||
      (t >= settle + 30 && t < settle + 45) ||
      t === settle + 50;
    const { player, trace } = run([FLOOR], (t) => (holding(t) ? mask('jump') : 0), settle + 60);
    expect(trace[settle + 31]!.state).toBe('doubleJump');
    expect(trace[settle + 31]!.vy).toBeCloseTo(TUNING.doubleJumpVel - TUNING.gravity / 120, 3);
    expect(trace[settle + 51]!.vy).toBeLessThan(trace[settle + 50]!.vy + 0.01);
    expect(player.airJumpsLeft).toBe(0);
  });

  it('wall cling and jump', () => {
    const wall = { kind: 'solid' as const, box: { minX: 2, minY: -2, maxX: 3, maxY: 30 } };
    let jumpAt = -1;
    const { trace } = run(
      [FLOOR, wall],
      (t, p) => {
        if (t < settle) return 0;
        if (t >= settle && t < settle + 30) return mask('jump', 'right');
        if (p.state === 'wallCling' && jumpAt < 0 && p.body.vy < 0) {
          jumpAt = t;
          return mask('right', 'jump');
        }
        return jumpAt > 0 ? 0 : mask('right');
      },
      200,
    );
    const clinging = trace.filter((s) => s.state === 'wallCling');
    expect(clinging.length).toBeGreaterThan(0);
    for (const s of clinging)
      expect(s.vy).toBeGreaterThanOrEqual(-TUNING.wallSlideMaxFall - 1e-9);
    const after = trace[jumpAt]!;
    expect(after.vx).toBeCloseTo(-TUNING.wallJumpVx, 6);
    expect(after.vy).toBeCloseTo(TUNING.wallJumpVy, 6);
  });

  it('wall jump faces away from the wall', () => {
    const wall = { kind: 'solid' as const, box: { minX: 2, minY: -2, maxX: 3, maxY: 30 } };
    let done = false;
    const { player } = run(
      [FLOOR, wall],
      (t, p) => {
        if (t >= settle && t < settle + 30) return mask('jump', 'right');
        if (!done && p.state === 'wallCling' && p.body.vy < 0) {
          done = true;
          return mask('right', 'jump');
        }
        return done ? 0 : t > settle ? mask('right') : 0;
      },
      120,
    );
    expect(player.facing).toBe(-1);
  });

  it('glide caps fall', () => {
    const { trace } = run(
      [FLOOR],
      (t) => {
        if (t === settle + 1) return mask('jump');
        if (t === settle + 30) return mask('jump');
        return t > settle + 30 ? mask('jump') : 0;
      },
      240,
      { x: 0, y: 0 },
    );
    const falling = trace.filter((s) => s.tick > settle + 60 && !s.grounded);
    expect(falling.length).toBeGreaterThan(10);
    for (const s of falling) expect(s.vy).toBeGreaterThanOrEqual(-TUNING.glideMaxFall - 1e-9);
    expect(falling.some((s) => s.state === 'glide')).toBe(true);
  });

  it('a tap in the air does not brake a fall', () => {
    const drop = run([FLOOR], () => 0, 60, { x: 0, y: 6 });
    const tapped = run([FLOOR], (t) => (t === 30 ? mask('jump') : 0), 60, { x: 0, y: 6 });
    expect(tapped.trace[31]!.vy).toBeCloseTo(drop.trace[31]!.vy, 6);
  });

  it('glide eases a fast fall instead of snapping it', () => {
    const { trace } = run([FLOOR], (t) => (t >= 30 ? mask('jump') : 0), 60, { x: 0, y: 12 });
    // Falling ~-11 at tick 30; one tick of glide must not jump straight to -2.2.
    expect(trace[31]!.vy).toBeLessThan(-TUNING.glideMaxFall - 1);
    expect(trace[59]!.vy).toBeGreaterThanOrEqual(-TUNING.glideMaxFall - 1e-9);
  });

  it('dodge i-frames', () => {
    const start = settle + 1;
    const { trace } = run(
      [FLOOR],
      (t) => (t === start || t === start + 50 ? mask('dodge') : 0),
      start + 120,
    );
    for (let k = 0; k < TUNING.dodgeTicks; k++) {
      const s = trace[start + k]!;
      expect(s.state).toBe('dodge');
      expect(s.invulnerable).toBe(k >= TUNING.dodgeIFrom && k <= TUNING.dodgeITo);
    }
    // 50 ticks later is inside the 42 + 30 cooldown: rejected.
    expect(trace[start + 51]!.state).not.toBe('dodge');
  });

  it('slide lowers body', () => {
    const start = settle + 30;
    const { trace } = run(
      [FLOOR],
      (t) => (t > settle ? mask('right') | (t === start ? mask('down', 'dodge') : 0) : 0),
      start + 200,
    );
    expect(trace[start + 5]!.state).toBe('slide');
    expect(trace[start + 5]!.height).toBe(TUNING.slideHeight);
    expect(trace.at(-1)!.height).toBe(TUNING.height);
  });

  it('slide is held under a low ceiling', () => {
    const ceiling = { kind: 'solid' as const, box: { minX: 3, minY: 0.7, maxX: 40, maxY: 2 } };
    const start = settle + 5;
    const { trace } = run(
      [FLOOR, ceiling],
      (t) => (t === start ? mask('down', 'dodge') : t > settle ? mask('right') : 0),
      start + 200,
      { x: 0, y: 0 },
    );
    const under = trace.filter((s) => s.x > 3.5 && s.x < 39);
    expect(under.length).toBeGreaterThan(0);
    for (const s of under) expect(s.height).toBe(TUNING.slideHeight);
  });
});
