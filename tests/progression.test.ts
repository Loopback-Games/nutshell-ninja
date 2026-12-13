import { describe, expect, it } from 'vitest';
import type { Collider } from '../src/sim/collision';
import { solid, type LevelDef } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { INVENTORY_START } from '../src/sim/throwables';
import { arena, Pad } from './helpers/pad';

function water(minX: number, maxX: number, top: number): Collider {
  return { kind: 'hazard', effect: 'water', box: { minX, maxX, minY: top - 2, maxY: top } };
}

/** Floor with a water pit at 6..9 and a checkpoint at x=3. */
function creek(extra: Partial<LevelDef> = {}): LevelDef {
  const base = arena();
  return {
    ...base,
    colliders: [solid(-20, 6, 0), solid(6, 9, -2.5), water(6, 9, -0.5), solid(9, 40, 0)],
    checkpoints: [{ id: 'cp1', x: 3, y: 0 }],
    ...extra,
  };
}

function setup(level: LevelDef) {
  const sim = new Sim(level, 'normal', 1);
  const pad = new Pad(sim);
  pad.step();
  return { sim, pad };
}

describe('weapons', () => {
  it('swap requires nunchaku', () => {
    const { sim, pad } = setup(arena());
    pad.step(['swap']);
    expect(sim.player.weapon).toBe('katana');
    sim.player.hasNunchaku = true;
    pad.step();
    expect(pad.step(['swap'])).toContain('swap');
    expect(sim.player.weapon).toBe('nunchaku');
    // A 20-tick lockout before it swaps back.
    pad.step();
    pad.step(['swap']);
    expect(sim.player.weapon).toBe('nunchaku');
    pad.run(20);
    pad.step(['swap']);
    expect(sim.player.weapon).toBe('katana');
  });

  it('swap changes move table', () => {
    const { sim, pad } = setup({ ...arena(), pickups: [{ kind: 'nunchaku', x: 0.3, y: 0.3 }] });
    pad.step();
    expect(sim.player.hasNunchaku).toBe(true);
    pad.step(['swap']);
    pad.run(21);
    pad.step(['light']);
    expect(sim.player.move?.totalTicks).toBe(27);
  });
});

describe('pickups', () => {
  it('berries score and scrolls are tracked by index', () => {
    const { sim, pad } = setup({
      ...arena(),
      pickups: [
        { kind: 'berry', x: 1, y: 0.4 },
        { kind: 'scroll', x: 2, y: 0.4 },
        { kind: 'berry', x: 30, y: 0.4 },
        { kind: 'scroll', x: 3, y: 0.4 },
      ],
    });
    const events = pad.run(60, () => ['right']);
    expect(events.filter((e) => e === 'pickup')).toHaveLength(3);
    expect(sim.score).toBe(10);
    expect(sim.scrolls).toEqual([1, 3]);
    expect(sim.pickups.map((p) => p.collected)).toEqual([true, true, false, true]);
  });

  it('acorns heal one acorn, capped', () => {
    const { sim, pad } = setup({
      ...arena(),
      pickups: [
        { kind: 'acorn', x: 1, y: 0.4 },
        { kind: 'acorn', x: 3, y: 0.4 },
      ],
    });
    const max = sim.params.playerHealth;
    sim.player.health = max - 3;
    let afterFirst = -1;
    for (let t = 0; t < 60; t++) {
      pad.step(['right']);
      if (afterFirst < 0 && sim.pickups[0]?.collected) afterFirst = sim.player.health;
    }
    expect(afterFirst).toBe(max - 1);
    expect(sim.player.health).toBe(max);
    expect(sim.pickups.every((p) => p.collected)).toBe(true);
  });

  it('berries do not heal', () => {
    const { sim, pad } = setup({ ...arena(), pickups: [{ kind: 'berry', x: 1, y: 0.4 }] });
    const max = sim.params.playerHealth;
    sim.player.health = max - 2;
    pad.run(60, () => ['right']);
    expect(sim.pickups[0]?.collected).toBe(true);
    expect(sim.player.health).toBe(max - 2);
  });

  it('ammo pickups refill, and are left lying when full', () => {
    const { sim, pad } = setup({
      ...arena(),
      pickups: [
        { kind: 'bombPinecone', x: 1, y: 0.4 },
        { kind: 'shurikens', x: 2, y: 0.4 },
      ],
    });
    sim.player.inventory.shurikens = 10;
    pad.run(60, () => ['right']);
    expect(sim.player.inventory.bombs.pinecone).toBe(INVENTORY_START.bombs.pinecone + 1);
    expect(sim.pickups.map((p) => p.collected)).toEqual([true, false]);
  });
});

describe('checkpoints and hazards', () => {
  it('water respawns at checkpoint with -2', () => {
    const { sim, pad } = setup(creek());
    const max = sim.params.playerHealth;
    const events: string[] = [];
    for (let t = 0; t < 200 && !events.includes('splash'); t++)
      events.push(...pad.step(['right']));
    expect(events).toContain('checkpoint');
    expect(events).toContain('splash');
    expect(sim.player.health).toBe(max - 2);
    expect(sim.respawning).toBeGreaterThan(0);
    const after = pad.run(60);
    expect(after).toContain('respawn');
    expect(sim.respawning).toBe(0);
    expect(sim.player.body.x).toBeCloseTo(3, 5);
    expect(sim.player.body.y).toBeCloseTo(0, 5);
    expect(sim.player.state).not.toBe('ko');
  });

  it('thorns hurt and pop the player up, then give a grace window', () => {
    const thorns: Collider = {
      kind: 'hazard',
      effect: 'thorns',
      box: { minX: 2, maxX: 4, minY: 0, maxY: 0.3 },
    };
    const { sim, pad } = setup({ ...arena(), colliders: [solid(-20, 40, 0), thorns] });
    const max = sim.params.playerHealth;
    const events: string[] = [];
    for (let t = 0; t < 120 && !events.includes('thorns'); t++)
      events.push(...pad.step(['right']));
    expect(events).toContain('thorns');
    expect(sim.player.health).toBe(max - 1);
    expect(sim.player.body.vy).toBeGreaterThan(5);
    pad.run(59, () => ['right']);
    expect(sim.player.health).toBe(max - 1);
  });

  it('ko respawn restores health and keeps collected scrolls', () => {
    const level = creek({
      pickups: [{ kind: 'scroll', x: 2, y: 0.4 }],
      enemies: [{ kind: 'beetle', x: 20, y: 0 }],
      sections: [{ id: 'a', fromX: -20, toX: 40, mood: 'meadow' }],
    });
    const { sim, pad } = setup(level);
    pad.run(40, () => ['right']);
    expect(sim.scrolls).toEqual([0]);
    const beetle = sim.actors[0];
    if (!beetle) throw new Error('no beetle');
    beetle.health = 3;
    sim.player.inventory.shurikens = 0;
    sim.player.inventory.bombs.chestnut = 5;
    sim.player.health = 2;
    const events: string[] = [];
    for (let t = 0; t < 300 && !events.includes('respawn'); t++)
      events.push(...pad.step(['right']));
    expect(events).toContain('splash');
    expect(events).toContain('respawn');
    expect(sim.player.health).toBe(sim.params.playerHealth);
    expect(sim.player.state).not.toBe('ko');
    // She reappears at the post and takes one step right on the same tick.
    expect(sim.player.body.x).toBeCloseTo(3, 1);
    expect(sim.scrolls).toEqual([0]);
    expect(sim.player.inventory.shurikens).toBe(INVENTORY_START.shurikens);
    expect(sim.player.inventory.bombs.chestnut).toBe(5);
    // The section's enemies come back fresh.
    expect(sim.actors).toHaveLength(1);
    expect(sim.actors[0]?.health).toBe(8);
  });

  it('respawn does not register held jump as press', () => {
    const { sim, pad } = setup(creek());
    for (let t = 0; t < 200 && sim.respawning === 0; t++) pad.step(['right']);
    expect(sim.respawning).toBeGreaterThan(0);
    // Let go during the fade, then press jump on the very tick she reappears and hold it.
    while (sim.respawning > 1) pad.step();
    pad.step(['jump']);
    expect(sim.respawning).toBe(0);
    pad.run(30, () => ['jump']);
    expect(sim.player.body.y).toBeCloseTo(0, 5);
    expect(sim.player.body.grounded).toBe(true);
    // A fresh press after letting go jumps as normal.
    pad.step();
    pad.step(['jump']);
    pad.run(10, () => ['jump']);
    expect(sim.player.body.y).toBeGreaterThan(0.5);
  });
});
