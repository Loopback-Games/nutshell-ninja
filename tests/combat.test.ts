import { describe, expect, it } from 'vitest';
import { DIFFICULTY } from '../src/sim/difficulty';
import { ACTION_BIT, EMPTY_FRAME, nextFrame, type Action } from '../src/sim/input';
import { solid, type LevelDef } from '../src/sim/level';
import { MOVES } from '../src/sim/moves';
import { Sim } from '../src/sim/sim';
import { StyleMeter } from '../src/sim/style';
import type { Difficulty } from '../src/sim/difficulty';
import { Dummy } from './helpers/dummy';

const arena: LevelDef = {
  id: 'arena',
  name: 'Arena',
  bounds: { minX: -20, maxX: 40, minY: -5, maxY: 20 },
  spawn: { x: 0, y: 0 },
  colliders: [solid(-20, 40, 0)],
  checkpoints: [],
  pickups: [],
  enemies: [],
  triggers: [],
  route: [],
  sections: [{ id: 'a', fromX: -20, toX: 40, mood: 'meadow' }],
  dressing: [],
};

function setup(d: Difficulty = 'normal', dummyX = 0.8) {
  const sim = new Sim(arena, d, 1);
  const dummy = new Dummy(7, dummyX);
  sim.addActor(dummy);
  for (let i = 0; i < 20; i++) sim.step(EMPTY_FRAME);
  sim.drainEvents();
  return { sim, dummy };
}

/** Drives the sim with a per-tick list of held actions. */
function drive(sim: Sim, ticks: number, held: (t: number) => Action[]): string[] {
  let prev = 0;
  const events: string[] = [];
  for (let t = 0; t < ticks; t++) {
    const mask = held(t).reduce((m, a) => m | ACTION_BIT[a], 0);
    const axis = (mask & ACTION_BIT.right ? 1 : 0) - (mask & ACTION_BIT.left ? 1 : 0);
    sim.step(nextFrame(prev, mask, axis));
    prev = mask;
    events.push(...sim.drainEvents().map((e) => e.type));
  }
  return events;
}

/** Steps the sim with held actions, deriving press edges from the previous tick. */
class Pad {
  private prev = 0;
  constructor(private readonly sim: Sim) {}
  step(held: Action[]): string[] {
    const mask = held.reduce((m, a) => m | ACTION_BIT[a], 0);
    const axis = (mask & ACTION_BIT.right ? 1 : 0) - (mask & ACTION_BIT.left ? 1 : 0);
    this.sim.step(nextFrame(this.prev, mask, axis));
    this.prev = mask;
    return this.sim.drainEvents().map((e) => e.type);
  }
}

describe('combat', () => {
  it('light string chains', () => {
    const { sim } = setup('normal', 30);
    const seen: string[] = [];
    const presses = new Set([0, 20, 42]);
    let prev = 0;
    for (let t = 0; t < 90; t++) {
      const mask = presses.has(t) ? ACTION_BIT.light : 0;
      sim.step(nextFrame(prev, mask, 0));
      prev = mask;
      const m = sim.player.move?.name;
      if (m && seen.at(-1) !== m) seen.push(m);
    }
    expect(seen).toEqual(['light1', 'light2', 'light3']);
  });

  it('an early press is buffered, not dropped', () => {
    const { sim } = setup('normal', 30);
    let prev = 0;
    const starts: Array<[string, number]> = [];
    for (let t = 0; t < 40; t++) {
      const mask = t === 0 || t === 10 ? ACTION_BIT.light : 0;
      sim.step(nextFrame(prev, mask, 0));
      prev = mask;
      const m = sim.player.move?.name;
      if (m && starts.at(-1)?.[0] !== m) starts.push([m, t]);
    }
    expect(starts).toEqual([
      ['light1', 0],
      ['light2', MOVES.katana.light1.cancelFrom],
    ]);
  });

  it('hit lands once per swing', () => {
    const { sim, dummy } = setup();
    drive(sim, 40, (t) => (t === 0 ? ['light'] : []));
    expect(dummy.health).toBe(100 - MOVES.katana.light1.damage);
  });

  it('hitstop freezes', () => {
    const { sim, dummy } = setup();
    let prev = 0;
    let hitTick = -1;
    for (let t = 0; t < 30 && hitTick < 0; t++) {
      const mask = t === 0 ? ACTION_BIT.light : 0;
      sim.step(nextFrame(prev, mask, 0));
      prev = mask;
      if (sim.drainEvents().some((e) => e.type === 'hit')) hitTick = t;
    }
    expect(hitTick).toBeGreaterThan(0);
    const px = sim.player.body.x;
    const dx = dummy.body.x;
    for (let i = 0; i < MOVES.katana.light1.hitstopTicks; i++) {
      sim.step(EMPTY_FRAME);
      expect(sim.player.body.x).toBe(px);
      expect(dummy.body.x).toBe(dx);
    }
    sim.step(EMPTY_FRAME);
    sim.step(EMPTY_FRAME);
    expect(dummy.body.x).not.toBe(dx);
  });

  it('launcher juggles', () => {
    const { sim, dummy } = setup();
    const pad = new Pad(sim);
    pad.step(['up', 'heavy']);
    for (let i = 0; i < 40; i++) pad.step([]);
    expect(dummy.body.vy).toBeGreaterThan(0);
    // Follow it up: jump, double jump, then air attacks, steering under the target.
    let airHits = 0;
    let minY = Infinity;
    for (let t = 0; t < 240 && airHits < 2; t++) {
      const acts: Action[] = [];
      const dx = dummy.body.x - sim.player.body.x;
      if (dx > 0.7) acts.push('right');
      else if (dx < 0.2) acts.push('left');
      if (t < 4 || (t >= 14 && t < 18)) acts.push('jump');
      if (t >= 30 && t % 12 < 2) acts.push('light');
      for (const e of pad.step(acts)) {
        if (e === 'hit' && !dummy.body.grounded) {
          airHits++;
          minY = Math.min(minY, dummy.body.y);
        }
      }
    }
    expect(airHits).toBeGreaterThanOrEqual(2);
    expect(minY).toBeGreaterThan(0.3);
    expect(dummy.juggle).toBeGreaterThanOrEqual(2);
  });

  it('juggle limit stops launching', () => {
    const { sim, dummy } = setup();
    dummy.juggle = 6;
    dummy.body.y = 0.6;
    dummy.body.vy = 0;
    dummy.body.grounded = false;
    dummy.hitstun = 30;
    const events = drive(sim, 24, (t) => (t === 0 ? ['up', 'heavy'] : []));
    expect(events).toContain('hit');
    expect(dummy.body.vy).toBeLessThanOrEqual(0);
  });

  it('parry window', () => {
    const parryAt = (lead: number) => {
      const { sim, dummy } = setup('normal', 1.0);
      dummy.swingAt = sim.tick + 30;
      const events = drive(sim, 60, (t) => (t >= 30 - lead ? ['block'] : []));
      return { events, health: sim.player.health, max: DIFFICULTY.normal.playerHealth };
    };
    const ok = parryAt(9);
    expect(ok.events).toContain('parry');
    expect(ok.health).toBe(ok.max);
    const late = parryAt(11);
    expect(late.events).not.toContain('parry');
    expect(late.health).toBe(late.max - 1); // 2 damage blocked to 50%
  });

  it('slowmo skips ticks', () => {
    const walk = (slowmo: number) => {
      const { sim, dummy } = setup('normal', 10);
      dummy.walk = 2;
      sim.slowmoTicks = slowmo;
      const x0 = dummy.body.x;
      for (let i = 0; i < 60; i++) sim.step(EMPTY_FRAME);
      return dummy.body.x - x0;
    };
    expect(walk(60)).toBeCloseTo(walk(0) / 2, 1);
  });

  it('style ranks', () => {
    const s = new StyleMeter();
    for (let i = 0; i < 12; i++) s.onHit(['light1', 'light2', 'light3', 'heavy'][i % 4]!, 3);
    expect(['C', 'B', 'A', 'S']).toContain(s.rank);
    const varied = s.points;
    const spam = new StyleMeter();
    for (let i = 0; i < 12; i++) spam.onHit('light1', 3);
    expect(spam.points).toBeLessThan(varied);
    const r = new StyleMeter();
    r.points = 400;
    r.update();
    expect(r.rank).toBe('C');
  });

  it('auto combo on story', () => {
    const { sim } = setup('story', 30);
    const seen: string[] = [];
    let prev = 0;
    for (let t = 0; t < 120; t++) {
      const mask = ACTION_BIT.light;
      sim.step(nextFrame(prev, mask, 0));
      prev = mask;
      const m = sim.player.move?.name;
      if (m && seen.at(-1) !== m) seen.push(m);
    }
    expect(seen.slice(0, 3)).toEqual(['light1', 'light2', 'light3']);
  });

  it('dodge i-frames ignore hits', () => {
    const { sim, dummy } = setup('normal', 1.0);
    dummy.swingAt = sim.tick + 10;
    drive(sim, 30, (t) => (t === 4 ? ['dodge'] : []));
    expect(sim.player.health).toBe(DIFFICULTY.normal.playerHealth);
  });

  it('ko at zero health', () => {
    const { sim, dummy } = setup('normal', 1.0);
    dummy.swingDamage = 99;
    dummy.swingAt = sim.tick + 5;
    const events = drive(sim, 30, () => []);
    expect(sim.player.state).toBe('ko');
    expect(events).toContain('playerKo');
  });

  it('enemy damage scales with difficulty', () => {
    const hurt = (d: Difficulty) => {
      const { sim, dummy } = setup(d, 1.0);
      dummy.swingDamage = 2;
      dummy.swingAt = sim.tick + 5;
      drive(sim, 30, () => []);
      return DIFFICULTY[d].playerHealth - sim.player.health;
    };
    expect(hurt('story')).toBe(1);
    expect(hurt('normal')).toBe(2);
    expect(hurt('ninja')).toBe(3);
  });

  it('nunchaku table is faster, weaker and wider', () => {
    expect(MOVES.nunchaku.light1.totalTicks).toBe(27);
    expect(MOVES.nunchaku.heavy.damage).toBe(
      Math.max(1, Math.round(MOVES.katana.heavy.damage * 0.75)),
    );
    const k = MOVES.katana.light1.hits[0]!.box;
    const n = MOVES.nunchaku.light1.hits[0]!.box;
    expect(n.maxX - n.minX).toBeCloseTo((k.maxX - k.minX) * 1.3, 6);
  });
});
