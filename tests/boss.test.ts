import { describe, expect, it } from 'vitest';
import { Badger, BADGER, phaseStartHealth } from '../src/sim/boss/badger';
import type { Attack } from '../src/sim/combat';
import type { Difficulty } from '../src/sim/difficulty';
import { Beetle } from '../src/sim/enemies/beetle';
import type { Action } from '../src/sim/input';
import { solid, type LevelDef } from '../src/sim/level';
import { Sim } from '../src/sim/sim';
import { arena, Pad } from './helpers/pad';

const ARENA = { minX: 0, maxX: 30, minY: 0, maxY: 14 };

function bossLevel(): LevelDef {
  return {
    ...arena(),
    colliders: [solid(-20, 40, 0)],
    spawn: { x: -10, y: 0 },
    arena: ARENA,
    triggers: [
      {
        id: 'lock',
        kind: 'arenaLock',
        box: { minX: 4, maxX: 5, minY: -1, maxY: 8 },
        value: 'c',
      },
      {
        id: 'boss',
        kind: 'bossStart',
        box: { minX: 4, maxX: 5, minY: -1, maxY: 8 },
        value: 'bramble-badger',
      },
    ],
  };
}

function fight(difficulty: Difficulty = 'normal') {
  const sim = new Sim(bossLevel(), difficulty, 1);
  const pad = new Pad(sim);
  sim.player.body.x = 4.5;
  const events = pad.step();
  const boss = sim.boss;
  if (!(boss instanceof Badger)) throw new Error('badger did not start');
  return { sim, pad, boss, events };
}

/** Runs until `done` or the limit; returns every event type seen. */
function until(
  pad: Pad,
  limit: number,
  done: () => boolean,
  held: (t: number) => Action[] = () => [],
) {
  const out: string[] = [];
  for (let t = 0; t < limit && !done(); t++) out.push(...pad.step(held(t)));
  return out;
}

const beetles = (sim: Sim) => sim.actors.filter((a) => a instanceof Beetle);

describe('Bramble Badger', () => {
  it('locks the arena and starts the fight', () => {
    const { sim, boss, events } = fight();
    expect(events).toContain('arenaLock');
    expect(events).toContain('bossStart');
    expect(sim.arenaLocked).toEqual(ARENA);
    expect(sim.checkpoint.id).toBe('arena');
    expect(boss.phase).toBe(1);
    expect(boss.health).toBe(sim.params.bossHealth);
  });

  it('the arena walls hold the player in', () => {
    const { sim, pad } = fight();
    sim.player.body.x = 1;
    pad.run(120, () => ['left']);
    expect(sim.player.body.x).toBeGreaterThanOrEqual(ARENA.minX);
  });

  it('phase transitions at 66/33', () => {
    const { sim, pad, boss } = fight();
    const max = sim.params.bossHealth;
    boss.health = max * 0.66 + 1;
    pad.step();
    expect(boss.phase).toBe(1);
    boss.health = phaseStartHealth(max, 2);
    expect(pad.step()).toContain('bossPhase');
    expect(boss.phase).toBe(2);
    boss.health = phaseStartHealth(max, 3);
    pad.step();
    expect(boss.phase).toBe(3);
    expect(phaseStartHealth(max, 2)).toBeLessThanOrEqual(max * 0.66);
    expect(phaseStartHealth(max, 2)).toBeGreaterThan(max * 0.66 - 1);
  });

  it('charge stuns on wall', () => {
    const { pad, boss } = fight();
    boss.startAttack('charge');
    let windup = 0;
    until(
      pad,
      200,
      () => boss.state === 'charge',
      () => {
        windup++;
        return [];
      },
    );
    expect(windup).toBe(BADGER.chargeWindupTicks);
    const events = until(pad, 600, () => boss.state === 'wallStun');
    expect(events).toContain('wallStun');
    const atWall =
      Math.abs(boss.body.x - (ARENA.minX + boss.body.halfW)) < 0.05 ||
      Math.abs(boss.body.x - (ARENA.maxX - boss.body.halfW)) < 0.05;
    expect(atWall).toBe(true);
    let stun = 0;
    until(
      pad,
      400,
      () => boss.state !== 'wallStun',
      () => {
        stun++;
        return [];
      },
    );
    expect(stun).toBe(BADGER.wallStunTicks);
  });

  it('a charge in open ground overshoots her and skids to a stop, no wall', () => {
    const { sim, pad, boss } = fight();
    sim.player.body.x = 15;
    boss.startAttack('charge');
    until(pad, 200, () => boss.state === 'charge');
    // Out of the way behind it: the charge keeps the stop it aimed at.
    sim.player.body.x = 29;
    const events = until(pad, 600, () => boss.state === 'recover');
    expect(events).not.toContain('wallStun');
    expect(events).not.toContain('playerHurt');
    expect(boss.body.x).toBeLessThan(15 - BADGER.chargeOvershoot + 0.1);
    expect(boss.body.x).toBeGreaterThan(15 - BADGER.chargeOvershoot - 1.5);
  });

  it('from phase 2 a skid turns into a quicker charge back', () => {
    const { sim, pad, boss } = fight();
    boss.health = phaseStartHealth(sim.params.bossHealth, 2);
    until(pad, 400, () => boss.state === 'idle');
    sim.player.body.x = 15;
    boss.body.x = 27;
    boss.startAttack('charge');
    until(pad, 200, () => boss.state === 'charge');
    sim.player.body.x = 29;
    until(pad, 600, () => boss.state === 'skid');
    expect(boss.facing).toBe(-1);
    until(pad, 600, () => boss.state === 'chargeWindup');
    let windup = 0;
    until(
      pad,
      200,
      () => boss.state === 'charge',
      () => {
        windup++;
        return [];
      },
    );
    expect(windup).toBe(BADGER.rechargeWindupTicks);
    expect(boss.facing).toBe(1);
  });

  it('shockwave jumpable', () => {
    const slamAt = (jump: boolean) => {
      const { sim, pad, boss } = fight();
      sim.player.body.x = 8;
      boss.body.x = 20;
      boss.startAttack('slam');
      let jumped = false;
      let sawWave = false;
      until(
        pad,
        500,
        () => sawWave && boss.waves.length === 0,
        () => {
          const w = boss.waves.find((v) => Math.abs(v.x - sim.player.body.x) < 1.6);
          if (boss.waves.length > 0) sawWave = true;
          if (jump && w && !jumped && sim.player.body.grounded) {
            jumped = true;
            return ['jump'];
          }
          // Hold for a full-height jump.
          return jumped && sim.player.body.vy > 0 ? ['jump'] : [];
        },
      );
      expect(sawWave).toBe(true);
      return sim.params.playerHealth - sim.player.health;
    };
    expect(slamAt(false)).toBe(BADGER.waveDamage);
    expect(slamAt(true)).toBe(0);
  });

  it('vines telegraph 96 ticks before damage', () => {
    const { sim, pad, boss } = fight();
    boss.health = phaseStartHealth(sim.params.bossHealth, 2);
    until(pad, 1500, () => boss.vines.some((v) => v.state === 'tell'));
    const tellTick = sim.tick;
    expect(boss.vines).toHaveLength(BADGER.vineCount);
    // Keep the badger out of the way while the vines play out.
    boss.enter('wallStun');
    const spot = boss.vines[0];
    if (!spot) throw new Error('no vine');
    // The first vine is told where the player stands.
    expect(spot.x).toBeCloseTo(sim.player.body.x, 5);
    const thornsAt = (x: number) =>
      sim.world
        .query({ minX: x - 0.1, maxX: x + 0.1, minY: 0.5, maxY: 1 })
        .some((c) => c.kind === 'hazard' && c.effect === 'thorns');
    const told = until(pad, 200, () => thornsAt(spot.x));
    expect(told).not.toContain('thorns');
    const eruptTick = sim.tick;
    expect(eruptTick - tellTick).toBe(BADGER.vineTellTicks);
    // Standing in an erupted vine hurts.
    sim.player.body.x = spot.x;
    expect(pad.run(3)).toContain('thorns');
    // And it withdraws after its time.
    until(pad, 300, () => !thornsAt(spot.x));
    expect(sim.tick - eruptTick).toBeLessThanOrEqual(BADGER.vineUpTicks + 1);
    expect(sim.tick - eruptTick).toBeGreaterThanOrEqual(BADGER.vineUpTicks - 1);
  });

  it('phase 2 summons 2 beetles once', () => {
    const { sim, pad, boss } = fight();
    sim.player.health = 9999;
    boss.health = phaseStartHealth(sim.params.bossHealth, 2);
    const seen = new Set<number>();
    for (let t = 0; t < 1200; t++) {
      pad.step();
      sim.player.health = 9999;
      for (const b of beetles(sim)) seen.add(b.id);
    }
    expect(seen.size).toBe(2);
  });

  it('triple parry staggers', () => {
    const { sim, pad, boss } = fight();
    boss.health = phaseStartHealth(sim.params.bossHealth, 3);
    pad.run(2);
    sim.player.body.x = 10;
    boss.body.x = 12;
    sim.player.facing = 1;
    boss.startAttack('claw');
    const events = until(
      pad,
      600,
      () => boss.state === 'stagger',
      () =>
        boss.state === 'clawTell' && boss.stateTicks >= BADGER.clawTellTicks - 4
          ? ['block']
          : [],
    );
    expect(events.filter((e) => e === 'parry')).toHaveLength(3);
    expect(events).not.toContain('playerHurt');
    expect(boss.state).toBe('stagger');
    expect(boss.staggerTicks).toBe(BADGER.staggerTicks);
    const atk = { damage: 3 } as Attack;
    expect(boss.onHit(atk, 3)).toBe(6);
  });

  it('ninja p3 damage reduction', () => {
    const p3 = (d: Difficulty) => {
      const { sim, pad, boss } = fight(d);
      boss.health = phaseStartHealth(sim.params.bossHealth, 3);
      pad.step();
      return boss;
    };
    const atk = { damage: 4 } as Attack;
    expect(p3('ninja').onHit(atk, 4)).toBe(1);
    expect(p3('normal').onHit(atk, 4)).toBe(4);
    const staggered = p3('ninja');
    staggered.staggerTicks = 100;
    staggered.enter('stagger');
    expect(staggered.onHit(atk, 4)).toBe(8);
  });

  it('death mid-phase resets', () => {
    const { sim, pad, boss } = fight();
    const max = sim.params.bossHealth;
    sim.player.health = 9999;
    boss.health = phaseStartHealth(max, 2);
    until(
      pad,
      600,
      () => beetles(sim).length === 2,
      () => {
        sim.player.health = 9999;
        return [];
      },
    );
    expect(beetles(sim)).toHaveLength(2);
    boss.health -= 10;
    sim.player.health = 1;
    sim.player.takeHit(5, { x: 0, y: 0 });
    const events = until(pad, 400, () => sim.respawning === 0 && sim.player.state !== 'ko');
    expect(events).toContain('respawn');
    expect(sim.boss).toBe(boss);
    expect(boss.phase).toBe(2);
    expect(boss.health).toBe(phaseStartHealth(max, 2));
    expect(beetles(sim)).toHaveLength(0);
    expect(sim.arenaLocked).toEqual(ARENA);
    expect(sim.player.body.x).toBeGreaterThan(ARENA.minX);
    expect(sim.player.body.x).toBeLessThan(ARENA.maxX);
  });

  it('a restart between the arena lock and the boss start lands inside the arena', () => {
    const level = bossLevel();
    level.triggers = [
      {
        id: 'lock',
        kind: 'arenaLock',
        box: { minX: 4, maxX: 5, minY: -1, maxY: 8 },
        value: 'c',
      },
      {
        id: 'boss',
        kind: 'bossStart',
        box: { minX: 8, maxX: 9, minY: -1, maxY: 8 },
        value: 'bramble-badger',
      },
    ];
    const sim = new Sim(level, 'normal', 1);
    const pad = new Pad(sim);
    sim.player.body.x = 4.5;
    pad.step();
    expect(sim.arenaLocked).toEqual(ARENA);
    expect(sim.boss).toBeNull();
    sim.restartFromCheckpoint();
    until(pad, 400, () => sim.respawning === 0);
    expect(sim.player.body.x).toBeGreaterThan(ARENA.minX);
    expect(sim.player.body.x).toBeLessThan(ARENA.maxX);
  });

  it('a badger knocked out while Hazel is down stays down', () => {
    const { sim, pad, boss } = fight();
    sim.player.health = 1;
    sim.player.takeHit(5, { x: 0, y: 0 });
    // A bomb thrown before she fell finishes the badger late in her knockout.
    pad.run(60);
    boss.health = 0;
    until(pad, 400, () => sim.bossDefeated);
    expect(sim.bossDefeated).toBe(true);
    expect(sim.actors).not.toContain(boss);
  });

  it('the arena opens when the badger falls', () => {
    const { sim, pad, boss } = fight();
    boss.health = 0;
    const events = until(pad, 300, () => sim.bossDefeated);
    expect(events).toContain('bossDefeated');
    expect(sim.arenaLocked).toBeNull();
    expect(sim.actors).not.toContain(boss);
    expect(boss instanceof Badger).toBe(true);
  });
});
