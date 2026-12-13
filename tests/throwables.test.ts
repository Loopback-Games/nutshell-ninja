import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../src/sim/collision';
import { Beetle } from '../src/sim/enemies/beetle';
import { solid } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { addAmmo, bombLaunchVelocity, INVENTORY_MAX, predictArc } from '../src/sim/throwables';
import { arena, Pad } from './helpers/pad';

function setup(x: number) {
  const sim = new Sim(arena([{ kind: 'beetle', x, y: 0 }]), 'normal', 1);
  const beetle = sim.actors[0];
  if (!(beetle instanceof Beetle)) throw new Error('no beetle spawned');
  const pad = new Pad(sim);
  pad.step(); // settle onto the floor
  return { sim, beetle, pad };
}

describe('throwables', () => {
  it('shuriken travels and flinches', () => {
    const { sim, beetle, pad } = setup(6);
    // Turned away and standing still: the shuriken comes from behind.
    beetle.facing = 1;
    beetle.enter('recover');
    const start = sim.player.inventory.shurikens;
    pad.step(['shuriken']);
    expect(sim.player.inventory.shurikens).toBe(start - 1);
    let hitAt = -1;
    for (let t = 1; t <= 36 && hitAt < 0; t++) {
      if (pad.step().includes('hit')) hitAt = t;
    }
    expect(hitAt).toBeGreaterThan(0);
    expect(beetle.health).toBe(7);
    expect(beetle.hitstun).toBe(12);
    expect(sim.projectiles.filter((p) => p.kind === 'shuriken')).toHaveLength(0);
  });

  it('charge increases range', () => {
    const world = new CollisionWorld([solid(-50, 200, 0)]);
    let last = -Infinity;
    for (const charge of [0, 16, 32, 48, 64, 80, 96]) {
      const arc = predictArc(bombLaunchVelocity(charge, 1), { x: 0, y: 1 }, world, 600);
      const land = arc[arc.length - 1];
      if (!land) throw new Error('empty arc');
      expect(land.y).toBeLessThan(0.3);
      expect(land.x).toBeGreaterThan(last);
      last = land.x;
    }
    // Longer charges keep adding range, and charge is clamped at 96.
    const over = predictArc(bombLaunchVelocity(200, 1), { x: 0, y: 1 }, world, 600);
    expect(over[over.length - 1]?.x).toBeCloseTo(last, 5);
  });

  it('acorn bomb flips beetle frontally', () => {
    const { sim, beetle, pad } = setup(4.5);
    pad.step(['bomb']);
    pad.step();
    let exploded = false;
    for (let t = 0; t < 240 && !exploded; t++) exploded = pad.step().includes('explode');
    expect(exploded).toBe(true);
    expect(beetle.state).toBe('flipped');
    expect(beetle.health).toBe(8 - 4);
    expect(sim.player.inventory.bombs.chestnut).toBe(2);
  });

  it('pinecone splits into 3', () => {
    const { sim, pad } = setup(30);
    pad.step(['up', 'bomb']);
    pad.step();
    expect(sim.projectiles.map((p) => p.kind)).toEqual(['pinecone']);
    let split = false;
    for (let t = 0; t < 240 && !split; t++) split = pad.step().includes('split');
    expect(split).toBe(true);
    expect(sim.projectiles.filter((p) => p.kind === 'bomblet')).toHaveLength(3);
    expect(sim.projectiles.filter((p) => p.kind === 'pinecone')).toHaveLength(0);
  });

  it('puffball confuses', () => {
    const { sim, beetle, pad } = setup(1.8);
    const health = sim.player.health;
    pad.step(['down', 'bomb']);
    pad.step();
    let cloud = false;
    for (let t = 0; t < 60 && !cloud; t++) cloud = pad.step().includes('cloud');
    expect(cloud).toBe(true);
    for (let t = 0; t < 480; t++) {
      const events = pad.step();
      expect(beetle.attacks(sim)).toEqual([]);
      expect(events).not.toContain('playerHurt');
    }
    expect(sim.player.health).toBe(health);
  });

  it('inventory caps', () => {
    const inv = structuredClone(INVENTORY_MAX);
    expect(addAmmo(inv, 'chestnut')).toBe(false);
    expect(addAmmo(inv, 'shurikens')).toBe(false);
    expect(inv).toEqual(INVENTORY_MAX);
    inv.bombs.pinecone = 2;
    expect(addAmmo(inv, 'pinecone')).toBe(true);
    expect(inv.bombs.pinecone).toBe(INVENTORY_MAX.bombs.pinecone);

    // A drop at full ammo stays on the ground.
    const { sim, pad } = setup(30);
    sim.player.inventory = structuredClone(INVENTORY_MAX);
    sim.spawnDrop('chestnut', sim.player.body.x, sim.player.body.y);
    pad.run(10);
    expect(sim.player.inventory).toEqual(INVENTORY_MAX);
    expect(sim.drops).toHaveLength(1);

    // Throwing with none left does nothing but say so.
    sim.player.inventory.shurikens = 0;
    expect(pad.step(['shuriken'])).toContain('empty');
    expect(sim.projectiles).toHaveLength(0);
  });

  it('a defeated enemy sometimes drops ammo', () => {
    let drops = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const sim = new Sim(arena([{ kind: 'beetle', x: 30, y: 0 }]), 'normal', seed);
      const pad = new Pad(sim);
      const beetle = sim.actors[0];
      if (!beetle) throw new Error('no beetle');
      beetle.health = 0;
      pad.run(60);
      expect(sim.actors).toHaveLength(0);
      drops += sim.drops.length;
    }
    // p = 0.35 over 40 seeds; this range holds for the fixed seeds and catches 0 or 1.
    expect(drops).toBeGreaterThan(5);
    expect(drops).toBeLessThan(25);
  });
});
