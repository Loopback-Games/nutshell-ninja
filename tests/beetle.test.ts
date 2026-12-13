import { describe, expect, it } from 'vitest';
import { Beetle } from '../src/sim/enemies/beetle';
import { Sim } from '../src/sim/sim';
import { arena, Pad } from './helpers/pad';

function setup(x: number) {
  const sim = new Sim(arena([{ kind: 'beetle', x, y: 0 }]), 'normal', 1);
  const beetle = sim.actors[0];
  if (!(beetle instanceof Beetle)) throw new Error('no beetle spawned');
  return { sim, beetle, pad: new Pad(sim) };
}

describe('Bark Beetle', () => {
  it('spawns from the level', () => {
    const { beetle } = setup(5);
    expect(beetle.kind).toBe('beetle');
    expect(beetle.health).toBe(8);
  });

  it('beetle patrols and charges', () => {
    const { sim, beetle, pad } = setup(5);
    pad.step();
    expect(beetle.state).toBe('rear');
    expect(beetle.facing).toBe(-1);
    const x0 = beetle.body.x;
    pad.run(58);
    expect(beetle.state).toBe('rear');
    expect(Math.abs(beetle.body.x - x0)).toBeLessThan(0.01);
    pad.run(4);
    expect(beetle.state).toBe('charge');
    const x1 = beetle.body.x;
    pad.run(24);
    expect(x1 - beetle.body.x).toBeCloseTo((5 * 24) / 120, 1);
    // It runs into the player and hurts her.
    const events = pad.run(100);
    expect(events).toContain('playerHurt');
    expect(sim.player.health).toBe(sim.params.playerHealth - 2);
  });

  it('patrols when the player is out of sight', () => {
    const { beetle, pad } = setup(12);
    const x0 = beetle.body.x;
    pad.run(60);
    expect(beetle.state).toBe('patrol');
    expect(Math.abs(beetle.body.x - x0)).toBeCloseTo((1.6 * 59) / 120, 1);
  });

  it('shell blocks frontal', () => {
    const { sim, beetle, pad } = setup(0.8);
    pad.step();
    const events = pad.run(30, (t) => (t === 0 ? ['light'] : []));
    expect(events).toContain('shellBlock');
    expect(beetle.health).toBe(8);
    expect(sim.player.body.x).toBeLessThan(-0.1);
  });

  it('hits from behind do full damage', () => {
    const { beetle, pad } = setup(0.8);
    pad.step();
    beetle.facing = 1;
    beetle.state = 'recover';
    beetle.stateTicks = 0;
    const events = pad.run(30, (t) => (t === 0 ? ['light'] : []));
    expect(events).not.toContain('shellBlock');
    expect(beetle.health).toBe(6);
  });

  it('launcher flips', () => {
    const { sim, beetle, pad } = setup(0.8);
    pad.step();
    pad.run(40, (t) => (t === 0 ? ['up', 'heavy'] : []));
    expect(beetle.state).toBe('flipped');
    expect(beetle.health).toBe(5);
    // Once it lands, walk up and hit it: flipped beetles take double damage.
    pad.run(160);
    expect(beetle.body.grounded).toBe(true);
    let hit = false;
    for (let t = 0; t < 120 && !hit; t++) {
      const dx = beetle.body.x - sim.player.body.x;
      const events = pad.step(dx > 0.7 ? ['right'] : t % 10 === 0 ? ['light'] : []);
      hit = events.includes('hit');
    }
    expect(hit).toBe(true);
    expect(beetle.health).toBe(1);
    expect(beetle.attacks(sim)).toEqual([]);
  });

  it('flip() flips it for 360 ticks', () => {
    const { beetle, pad } = setup(12);
    beetle.flip();
    pad.run(359);
    expect(beetle.state).toBe('flipped');
    pad.run(2);
    expect(beetle.state).not.toBe('flipped');
  });

  it('a defeated beetle is removed', () => {
    const { sim, beetle, pad } = setup(12);
    beetle.health = 0;
    const events = pad.run(90);
    expect(events).toContain('enemyKo');
    expect(sim.actors).not.toContain(beetle);
  });
});
