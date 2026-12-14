import { describe, expect, it } from 'vitest';
import { lanternLane } from '../src/levels/lantern-lane';
import { phaseStartHealth } from '../src/sim/boss/badger';
import { AlleyCat, Pigeon } from '../src/sim/enemies/neighborhood';
import { runResults } from '../src/sim/results';
import { Sim } from '../src/sim/sim';
import { validateLevel } from '../src/sim/validate';
import { record, routeBot } from './helpers/bots';
import { arena, Pad } from './helpers/pad';

describe('Lantern Lane', () => {
  it('uses the neighborhood roster and a different panorama for each district', () => {
    expect(new Set(lanternLane.enemies.map((e) => e.kind))).toEqual(
      new Set(['cat', 'pigeon', 'raccoon']),
    );
    expect(lanternLane.sections.map((s) => s.mood)).toEqual([
      'shops',
      'canal',
      'roofs',
      'market',
      'courtyard',
    ]);
  });

  it('has a valid route, checkpoints, pickups and arena', () => {
    expect(validateLevel(lanternLane)).toEqual([]);
  }, 60_000);

  it('keeps the berry trail clear of each enemy’s starting pose', () => {
    for (const enemy of lanternLane.enemies) {
      const overlap = lanternLane.pickups.filter(
        (p) => p.kind === 'berry' && p.y === enemy.y + 0.5 && Math.abs(p.x - enemy.x) < 1,
      );
      expect(overlap, JSON.stringify(enemy)).toEqual([]);
    }
  });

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

describe('Neighborhood encounters', () => {
  it('warns before an alley cat springs and holds its direction through the jump', () => {
    const sim = new Sim(arena([{ kind: 'cat', x: 4, y: 0 }]), 'normal', 1);
    const pad = new Pad(sim);
    expect(pad.run(20)).toContain('hiss');
    const cat = sim.actors[0];
    if (!(cat instanceof AlleyCat)) throw new Error('missing cat');
    expect(cat.state).toBe('crouch');
    expect(cat.attacks(sim)).toEqual([]);
    sim.player.body.x = 6;
    pad.run(45);
    expect(cat.state).toBe('pounce');
    expect(cat.body.vx).toBeLessThan(0);
    expect(cat.attacks(sim)[0]?.parryable).toBe(true);
  });

  it('sends the pigeon back to its perch after a dive', () => {
    const sim = new Sim(arena([{ kind: 'pigeon', x: 4, y: 2 }]), 'normal', 1);
    const pad = new Pad(sim);
    const bird = sim.actors[0];
    if (!(bird instanceof Pigeon)) throw new Error('missing pigeon');
    expect(pad.run(90)).toContain('coo');
    expect(bird.state).toBe('flutter');
    pad.run(66);
    expect(bird.state).toBe('dive');
    sim.player.body.x = 16;
    pad.run(360);
    expect(bird.state).toBe('perch');
    expect(bird.body).toMatchObject({ x: 4, y: 2 });
  });

  it('lets Hazel parry a raccoon’s arcing persimmon back to the thrower', () => {
    const sim = new Sim(arena([{ kind: 'raccoon', x: 5, y: 0 }]), 'normal', 1);
    const pad = new Pad(sim);
    const hp = sim.actors[0]?.health ?? 0;
    expect(pad.run(66)).toContain('toss');
    expect(sim.projectiles[0]?.kind).toBe('persimmon');
    expect(sim.projectiles[0]?.body.vy).toBeGreaterThan(0);
    expect(pad.run(180, (t) => (t % 5 === 0 ? ['block'] : []))).toContain('parry');
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(sim.actors[0]?.health).toBeLessThan(hp);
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
