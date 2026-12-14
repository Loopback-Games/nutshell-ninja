import { describe, expect, it } from 'vitest';
import { lanternLane } from '../src/levels/lantern-lane';
import { phaseStartHealth } from '../src/sim/boss/badger';
import { runResults } from '../src/sim/results';
import { Sim } from '../src/sim/sim';
import { validateLevel } from '../src/sim/validate';
import { record, routeBot } from './helpers/bots';
import { Pad } from './helpers/pad';

describe('Lantern Lane', () => {
  it('has a valid route, checkpoints, pickups and arena', () => {
    expect(validateLevel(lanternLane)).toEqual([]);
  }, 60_000);

  it('can collect all five scrolls and beat Sable on Story using only player inputs', () => {
    const navigate = routeBot(lanternLane);
    const { sim, ok } = record(
      lanternLane,
      { seed: 1, difficulty: 'story' },
      (s) => {
        const boss = s.boss;
        if (!boss) return navigate(s);
        const dx = boss.body.x - s.player.body.x;
        if (Math.abs(dx) > 1.15 || s.player.facing !== Math.sign(dx))
          return [dx > 0 ? 'right' : 'left'];
        return ['light'];
      },
      (s) => s.finishTick !== null,
      18000,
    );
    expect(ok, JSON.stringify(sim.player.body)).toBe(true);
    expect(sim.scrolls).toHaveLength(5);
    expect(sim.boss?.kind).toBe('skunk');
    expect(sim.arenaLocked).toBeNull();
    expect(sim.bossDefeated).toBe(true);
    expect(runResults(sim).stats.defeated).toBeGreaterThanOrEqual(1);
  });
});

function fight() {
  const sim = new Sim(lanternLane, 'normal', 1);
  const pad = new Pad(sim);
  sim.player.body.x = 284;
  pad.step();
  const boss = sim.boss;
  if (boss?.kind !== 'skunk') throw new Error('missing skunk');
  return { sim, pad, boss };
}

describe('Sable the Skunk', () => {
  it('warns before spraying, then hits only once even through a block', () => {
    const { pad, sim, boss } = fight();
    const hp = sim.player.health;
    for (let i = 0; i < 800 && boss.state !== 'tailUp'; i++) pad.step();
    expect(boss.state).toBe('tailUp');
    expect(boss.facing).toBe(1);
    expect(pad.run(boss.tellTicks - 1)).toContain('bossWindup');
    expect(sim.player.health).toBe(hp);
    expect(pad.run(60, () => ['block'])).toContain('spray');
    expect(sim.player.health).toBe(hp - 2);
  });

  it('lets Hazel jump a burst and parry the following pounce', () => {
    const { pad, sim, boss } = fight();
    for (let i = 0; i < 800 && boss.state !== 'tailUp'; i++) pad.step();
    pad.run(boss.tellTicks - 12);
    pad.run(85, () => ['jump']);
    const events = pad.run(210, (t) => (t % 5 === 0 ? ['block'] : []));
    expect(events).toContain('parry');
    expect(boss.state).toBe('stagger');
    expect(sim.player.health).toBe(sim.player.maxHealth);
  });

  it('reverses the second burst and resets in the same phase after a restart', () => {
    const { pad, sim, boss } = fight();
    boss.health = phaseStartHealth(sim.params.bossHealth, 2) - 3;
    for (let i = 0; i < 800 && boss.state !== 'spray'; i++) pad.step();
    expect(boss.state).toBe('spray');
    const facing = boss.facing;
    expect(pad.run(125)).toContain('spray');
    expect(boss.facing).toBe(-facing);
    sim.restartFromCheckpoint();
    pad.run(61);
    expect(boss.health).toBe(phaseStartHealth(sim.params.bossHealth, 2));
    expect(boss.sprayLength).toBe(0);
    expect(sim.checkpoint.id).toBe('arena');
    expect(boss.state).toBe('intro');
  });
});
