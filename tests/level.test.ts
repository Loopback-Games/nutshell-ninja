import { describe, expect, it } from 'vitest';
import { sandbox } from '../src/levels/sandbox';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import { solid, type LevelDef } from '../src/sim/level';
import { canReach } from '../src/sim/reach';
import { validateLevel } from '../src/sim/validate';
import { arena } from './helpers/pad';

function gap(width: number): LevelDef {
  return { ...arena(), colliders: [solid(-20, 0, 0), solid(width, 40, 0)] };
}

describe('validator', () => {
  it('sandbox passes the validator', () => {
    expect(sandbox.route.length).toBeGreaterThan(0);
    expect(validateLevel(sandbox, { slice: false })).toEqual([]);
  });

  it('validator catches floating spawn', () => {
    const issues = validateLevel({ ...sandbox, spawn: { x: 2, y: 3 } }, { slice: false });
    expect(issues.map((i) => i.code)).toContain('floating-spawn');
  });

  it('validator catches section gaps and slice counts', () => {
    const l = {
      ...arena(),
      sections: [{ id: 'a', fromX: -20, toX: 10, mood: 'meadow' as const }],
    };
    const codes = validateLevel(l).map((i) => i.code);
    expect(codes).toContain('section-gap');
    expect(codes).toContain('checkpoint-count');
    expect(codes).toContain('scroll-count');
    expect(codes).toContain('bossStart-count');
    expect(codes).toContain('arenaLock-count');
  });
});

describe('canReach', () => {
  // Double jump plus glide crosses up to 17 units, so "too far" is measured past that.
  it('canReach rejects a 20-unit gap', () => {
    expect(canReach(gap(20), { x: -1, y: 0 }, { x: 21, y: 0 })).toBe(false);
  });

  it('accepts a 5-unit gap', () => {
    expect(canReach(gap(5), { x: -1, y: 0 }, { x: 6, y: 0 })).toBe(true);
  });

  it('climbs a wall-jump shaft and turns back left', () => {
    const shaft = {
      ...arena(),
      colliders: [solid(-20, 40, 0), solid(-1, 0, 14, 1.2), solid(3, 5, 10, 1.2)],
    };
    expect(canReach(shaft, { x: 1.5, y: 0 }, { x: 4, y: 10 })).toBe(true);
    expect(canReach(arena(), { x: 5, y: 0 }, { x: 1, y: 0 })).toBe(true);
  });

  it('water is not a path', () => {
    // An 18-unit swamp (one past the longest glide): too wide to jump, so the only way across is wading, which doesn't count.
    const swamp = (water: boolean): LevelDef => ({
      ...arena(),
      colliders: [
        solid(-20, 40, 0),
        ...(water
          ? [
              {
                kind: 'hazard' as const,
                effect: 'water' as const,
                box: { minX: 0, maxX: 18, minY: 0, maxY: 0.4 },
              },
            ]
          : []),
      ],
    });
    expect(canReach(swamp(false), { x: -0.3, y: 0 }, { x: 18.6, y: 0 })).toBe(true);
    expect(canReach(swamp(true), { x: -0.3, y: 0 }, { x: 18.6, y: 0 })).toBe(false);
  });
});

describe('Whispering Oaks', () => {
  it('whispering oaks is valid', () => {
    expect(validateLevel(whisperingOaks)).toEqual([]);
  }, 60_000);

  it('has 3 checkpoints and 5 scrolls', () => {
    expect(whisperingOaks.checkpoints).toHaveLength(3);
    expect(whisperingOaks.pickups.filter((p) => p.kind === 'scroll')).toHaveLength(5);
  });

  it('heals with 6 acorns and lays its trails in 81 berries', () => {
    const count = (k: string) => whisperingOaks.pickups.filter((p) => p.kind === k).length;
    expect(count('acorn')).toBe(6);
    expect(count('berry')).toBe(81);
    expect(count('bombChestnut')).toBe(2);
    expect(
      whisperingOaks.pickups.some((p) => String(p.kind).toLowerCase().includes('golden')),
    ).toBe(false);
  });

  it('runs meadow, roots, canopy, creek, gauntlet, boss over about 420 units', () => {
    expect(whisperingOaks.sections.map((s) => s.mood)).toEqual([
      'meadow',
      'roots',
      'canopy',
      'creek',
      'gauntlet',
      'boss',
    ]);
    expect(whisperingOaks.bounds.maxX - whisperingOaks.bounds.minX).toBeCloseTo(420, -1);
  });

  it('puts one scroll in each of the first five sections', () => {
    const scrolls = whisperingOaks.pickups.filter((p) => p.kind === 'scroll');
    const sections = whisperingOaks.sections.slice(0, 5);
    for (const s of sections) {
      expect(scrolls.filter((g) => g.x >= s.fromX && g.x < s.toX)).toHaveLength(1);
    }
  });

  it('teaches in order in the meadow', () => {
    const prompts = whisperingOaks.triggers
      .filter((t) => t.kind === 'prompt')
      .sort((a, b) => a.box.minX - b.box.minX)
      .map((t) => t.value);
    expect(prompts).toEqual([
      'move',
      'jump',
      'doubleJump',
      'glide',
      'light',
      'heavy',
      'dodge',
      'block',
      'shuriken',
      'bomb',
    ]);
  });

  it('places checkpoints at the start of roots, canopy and gauntlet', () => {
    const at = (mood: string) =>
      whisperingOaks.sections.find((s) => s.mood === mood)?.fromX ?? NaN;
    const xs = whisperingOaks.checkpoints.map((c) => c.x);
    expect(xs[0]).toBeGreaterThanOrEqual(at('roots'));
    expect(xs[0]).toBeLessThan(at('roots') + 8);
    expect(xs[1]).toBeGreaterThanOrEqual(at('canopy'));
    expect(xs[1]).toBeLessThan(at('canopy') + 8);
    expect(xs[2]).toBeGreaterThanOrEqual(at('gauntlet'));
    expect(xs[2]).toBeLessThan(at('gauntlet') + 8);
  });

  it('hides the nunchaku on a canopy branch', () => {
    const n = whisperingOaks.pickups.find((p) => p.kind === 'nunchaku');
    const canopy = whisperingOaks.sections.find((s) => s.mood === 'canopy');
    if (!n || !canopy) throw new Error('missing nunchaku or canopy');
    expect(n.x).toBeGreaterThanOrEqual(canopy.fromX);
    expect(n.x).toBeLessThan(canopy.toX);
    expect(n.y).toBeGreaterThan(6);
  });

  it('has a 30-wide boss arena holding its lock and start triggers', () => {
    const a = whisperingOaks.arena;
    if (!a) throw new Error('no arena');
    expect(a.maxX - a.minX).toBe(30);
    const boss = whisperingOaks.sections.find((s) => s.mood === 'boss');
    expect(boss && a.minX >= boss.fromX && a.maxX <= boss.toX).toBe(true);
    for (const kind of ['arenaLock', 'bossStart'] as const) {
      const t = whisperingOaks.triggers.find((tr) => tr.kind === kind);
      if (!t) throw new Error(`no ${kind}`);
      expect(t.box.minX).toBeGreaterThan(a.minX);
      expect(t.box.maxX).toBeLessThan(a.maxX);
    }
  });
});
