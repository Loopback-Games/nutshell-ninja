import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { solid, type LevelDef } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { makeBadgerPlaceholder } from '../src/view/enemies/badger';
import { EnemyViews } from '../src/view/enemies/index';
import { arena, Pad } from './helpers/pad';

function bossLevel(): LevelDef {
  return {
    ...arena(),
    colliders: [solid(-20, 40, 0)],
    spawn: { x: 4.5, y: 0 },
    arena: { minX: 0, maxX: 30, minY: 0, maxY: 14 },
    triggers: [
      {
        id: 'boss',
        kind: 'bossStart',
        box: { minX: 4, maxX: 5, minY: -1, maxY: 8 },
        value: 'bramble-badger',
      },
    ],
  };
}

describe('EnemyViews', () => {
  it('keeps the knocked-out boss on screen after the sim retires it', () => {
    const sim = new Sim(bossLevel(), 'normal', 1);
    const pad = new Pad(sim);
    const group = new Group();
    const badger = makeBadgerPlaceholder(false);
    const views = new EnemyViews(group, false, badger);
    pad.step();
    views.afterStep(sim);
    const boss = sim.boss;
    if (!boss) throw new Error('boss did not start');
    expect(badger.root.parent).toBe(group);
    boss.health = 0;
    for (let t = 0; t < 400 && sim.actors.includes(boss); t++) {
      pad.step();
      views.afterStep(sim);
    }
    expect(sim.actors.includes(boss)).toBe(false);
    for (let t = 0; t < 60; t++) {
      pad.step();
      views.afterStep(sim);
      views.render(sim, 1, 1 / 60);
    }
    expect(badger.root.parent).toBe(group);
    expect(badger.root.position.x).toBeCloseTo(boss.body.x, 5);
  });
});
