import { describe, expect, it } from 'vitest';
import { Crow } from '../src/sim/enemies/crow';
import { Hornet, HORNET } from '../src/sim/enemies/hornet';
import type { Action } from '../src/sim/input';
import type { LevelDef } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { arena, Pad } from './helpers/pad';

function setup(enemies: LevelDef['enemies']) {
  const sim = new Sim(arena(enemies), 'normal', 1);
  const pad = new Pad(sim);
  pad.step();
  return { sim, pad };
}

function hornetOf(sim: Sim): Hornet {
  const h = sim.actors.find((a) => a instanceof Hornet);
  if (!(h instanceof Hornet)) throw new Error('no hornet');
  return h;
}

function crowOf(sim: Sim): Crow {
  const c = sim.actors.find((a) => a instanceof Crow);
  if (!(c instanceof Crow)) throw new Error('no crow');
  return c;
}

describe('Hornet', () => {
  it('hornet keeps distance', () => {
    for (const startX of [2, 12]) {
      const { sim, pad } = setup([{ kind: 'hornet', x: startX, y: 3.5 }]);
      const h = hornetOf(sim);
      pad.run(300);
      const dx = Math.abs(h.body.x - sim.player.body.x);
      expect(dx).toBeGreaterThanOrEqual(5);
      expect(dx).toBeLessThanOrEqual(7);
      const lift = h.body.y - 0;
      // Within reach of a jump: her apex is 2.4.
      expect(lift).toBeGreaterThan(1.9);
      expect(lift).toBeLessThan(2.8);
    }
  });

  it('a shot winds it: it drops low where a standing attack reaches, then climbs back', () => {
    const { sim, pad } = setup([{ kind: 'hornet', x: 6, y: 3.5 }]);
    const h = hornetOf(sim);
    pad.run(330);
    expect(h.state).toBe('tired');
    pad.run(90);
    // Low enough for a standing shuriken (thrown 0.33 up) to connect.
    expect(h.body.y).toBeLessThan(0.33);
    expect(h.body.y + h.body.height).toBeGreaterThan(0.33);
    pad.run(HORNET.tiredTicks);
    expect(h.state).toBe('hover');
    pad.run(120);
    expect(h.body.y).toBeGreaterThan(1.9);
  });

  it('winds up, then fires a stinger at the player', () => {
    const { sim, pad } = setup([{ kind: 'hornet', x: 6, y: 3.5 }]);
    const h = hornetOf(sim);
    pad.run(262);
    expect(sim.projectiles).toHaveLength(0);
    pad.run(4);
    expect(h.state).toBe('windup');
    pad.run(58);
    expect(sim.projectiles.map((p) => p.kind)).toEqual(['stinger']);
    const s = sim.projectiles[0];
    if (!s) throw new Error('no stinger');
    expect(Math.hypot(s.body.vx, s.body.vy)).toBeCloseTo(9, 5);
    expect(s.body.vx).toBeLessThan(0);
    const events = pad.run(120);
    expect(events).toContain('playerHurt');
    expect(sim.player.health).toBe(sim.params.playerHealth - 1);
  });

  it('stinger parry reflects', () => {
    const { sim, pad } = setup([{ kind: 'hornet', x: 6, y: 3.5 }]);
    const h = hornetOf(sim);
    const events: string[] = [];
    let pressed = false;
    for (let t = 0; t < 700 && h.health > 0; t++) {
      const s = sim.projectiles.find((p) => p.kind === 'stinger' && p.team === 'enemy');
      const near = s !== undefined && Math.abs(s.body.x - sim.player.body.x) < 0.8;
      const held: Action[] = near && !pressed ? ['block'] : [];
      if (near) pressed = true;
      events.push(...pad.step(held));
    }
    expect(events).toContain('parry');
    expect(events).not.toContain('playerHurt');
    expect(h.health).toBeLessThanOrEqual(0);
  });
});

describe('Hornet in the roots tunnel', () => {
  it('keeps its whole drawn body out of the tunnel roof and the slide-under block', async () => {
    const { whisperingOaks } = await import('../src/levels/whispering-oaks');
    const solids = whisperingOaks.colliders.flatMap((c) => (c.kind === 'solid' ? [c.box] : []));
    const { halfW, below, height } = HORNET.hull;
    for (const px of [70, 76, 80, 86, 92, 98]) {
      const sim = new Sim(whisperingOaks, 'normal', 1);
      const pad = new Pad(sim);
      pad.step();
      sim.player.body.x = px;
      sim.player.body.y = 0;
      for (let t = 0; t < 1500; t++) {
        pad.step();
        for (const h of sim.actors) {
          if (!(h instanceof Hornet) || h.state === 'ko') continue;
          const { x, y } = h.body;
          const box = {
            minX: x - halfW,
            maxX: x + halfW,
            minY: y - below,
            maxY: y - below + height,
          };
          const inside = solids.find(
            (s) =>
              box.minX < s.maxX - 0.01 &&
              box.maxX > s.minX + 0.01 &&
              box.minY < s.maxY - 0.01 &&
              box.maxY > s.minY + 0.01,
          );
          expect(
            inside,
            `player ${px}, tick ${t}, hornet at (${x.toFixed(2)}, ${y.toFixed(2)})`,
          ).toBeUndefined();
        }
      }
    }
  });
});

describe('Crow', () => {
  const perch = [
    { x: 5, y: 4 },
    { x: 14, y: 4 },
  ];

  it('perches until the player comes near, then caws', () => {
    const { sim, pad } = setup([{ kind: 'crow', x: 20, y: 4, perch: [{ x: 20, y: 4 }] }]);
    const c = crowOf(sim);
    pad.run(100);
    expect(c.state).toBe('perch');
    sim.player.body.x = 12;
    pad.run(2);
    expect(c.state).toBe('caw');
    pad.run(69);
    expect(c.state).toBe('caw');
    pad.run(3);
    expect(c.state).toBe('swoop');
  });

  it('crow swoop passes target', () => {
    const { sim, pad } = setup([{ kind: 'crow', x: 5, y: 4, perch }]);
    const c = crowOf(sim);
    let best = Infinity;
    let swooped = false;
    for (let t = 0; t < 400; t++) {
      pad.step();
      if (c.state !== 'swoop') {
        if (swooped) break;
        continue;
      }
      swooped = true;
      const target = c.target;
      const cx = c.body.x;
      const cy = c.body.y + c.body.height / 2;
      best = Math.min(best, Math.hypot(cx - target.x, cy - target.y));
    }
    expect(swooped).toBe(true);
    expect(best).toBeLessThan(0.3);
    // After the swoop it heads for the next perch and settles there.
    pad.run(400);
    expect(c.state).toBe('perch');
    expect(c.body.x).toBeCloseTo(14, 1);
  });

  it('crow knocked down', () => {
    const { sim, pad } = setup([{ kind: 'crow', x: 5, y: 4, perch }]);
    const c = crowOf(sim);
    let thrown = false;
    let hitTick = -1;
    for (let t = 0; t < 400 && hitTick < 0; t++) {
      const fire = c.state === 'swoop' && !thrown && c.body.x - sim.player.body.x < 1.5;
      if (fire) thrown = true;
      if (pad.step(fire ? ['shuriken'] : []).includes('hit')) hitTick = t;
    }
    expect(hitTick).toBeGreaterThan(0);
    expect(c.state).toBe('grounded');
    for (let t = 0; t < 175; t++) {
      pad.step();
      expect(c.state).toBe('grounded');
    }
    pad.run(10);
    expect(c.state).not.toBe('grounded');
  });
});

describe('flyers', () => {
  it("confused flyers don't attack", () => {
    const { sim, pad } = setup([
      { kind: 'hornet', x: 6, y: 3.5 },
      { kind: 'crow', x: 4, y: 3, perch: [{ x: 4, y: 3 }] },
    ]);
    const h = hornetOf(sim);
    const c = crowOf(sim);
    for (let t = 0; t < 600; t++) {
      h.confuse(5);
      c.confuse(5);
      const events = pad.step();
      expect(h.attacks(sim)).toEqual([]);
      expect(c.attacks(sim)).toEqual([]);
      expect(events).not.toContain('playerHurt');
    }
    expect(sim.projectiles).toHaveLength(0);
  });
});
