import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../src/sim/enemies';
import type { Action } from '../src/sim/input';
import type { LevelDef } from '../src/sim/level';
import { KO_LIE_TICKS, RESPAWN_FADE_TICKS, Sim } from '../src/sim/sim';
import { Dummy } from './helpers/dummy';
import { arena, Pad } from './helpers/pad';

function setup(enemies: LevelDef['enemies'] = []) {
  const sim = new Sim(arena(enemies), 'normal', 1);
  const pad = new Pad(sim);
  pad.step();
  return { sim, pad };
}

/** Knocks Hazel out and runs through the lie and the respawn fade. */
function knockOut(sim: Sim, pad: Pad): void {
  sim.player.takeHit(sim.player.health, { x: 0, y: 0 });
  pad.run(KO_LIE_TICKS + RESPAWN_FADE_TICKS + 5);
}

describe('run stats', () => {
  it('counts throws per kind', () => {
    const { sim, pad } = setup();
    const presses = [['shuriken'], ['shuriken'], ['bomb'], ['cycle'], ['cycle'], ['bomb']];
    for (const held of presses as Action[][]) {
      pad.step(held);
      pad.run(60);
    }
    expect(sim.stats.thrown).toEqual({ shuriken: 2, chestnut: 1, pinecone: 0, puffball: 1 });
  });

  it('a throw counts as a hit once', () => {
    const { sim, pad } = setup([
      { kind: 'beetle', x: 4.2, y: 0 },
      { kind: 'beetle', x: 5, y: 0 },
    ]);
    pad.step(['bomb']);
    const events = pad.run(240);
    expect(events.filter((e) => e === 'hit').length).toBeGreaterThanOrEqual(2);
    expect(sim.stats.hits.chestnut).toBe(1);
  });

  it('a pinecone counts once however many bomblets hit', () => {
    const { sim, pad } = setup(
      [3, 4, 5, 6, 7, 8, 9, 10].map((x) => ({ kind: 'beetle' as const, x, y: 0 })),
    );
    sim.player.selectedBomb = 'pinecone';
    pad.step(['bomb']);
    const events = pad.run(240);
    expect(events).toContain('split');
    expect(events.filter((e) => e === 'hit').length).toBeGreaterThanOrEqual(2);
    expect(sim.stats.hits.pinecone).toBe(1);
  });

  it('melee hits count per weapon', () => {
    const { sim, pad } = setup();
    sim.addActor(new Dummy(sim.allocId(), 0.8));
    pad.step(['light']);
    pad.run(60);
    expect(sim.stats.melee).toEqual({ katana: 1, nunchaku: 0 });
    sim.player.hasNunchaku = true;
    pad.step(['swap']);
    pad.run(30);
    pad.step(['light']);
    pad.run(60);
    expect(sim.stats.melee).toEqual({ katana: 1, nunchaku: 1 });
  });

  it('defeated counts each level enemy once', () => {
    const { sim, pad } = setup([{ kind: 'beetle', x: 10, y: 0 }]);
    const first = sim.actors[0];
    if (!first) throw new Error('no beetle');
    first.health = 0;
    pad.run(5);
    expect(sim.stats.defeated.size).toBe(1);
    knockOut(sim, pad);
    const again = sim.actors.find((a) => a.id !== first.id);
    if (!again) throw new Error('the section did not reset');
    again.health = 0;
    pad.run(5);
    // A summoned minion is not one of the level's enemies.
    const minion = spawnEnemy('beetle', sim.allocId(), 12, 0);
    sim.addActor(minion);
    minion.health = 0;
    pad.run(5);
    expect(sim.stats.defeated.size).toBe(1);
  });

  it('counts parries and restarts, not as deaths', () => {
    const { sim, pad } = setup([{ kind: 'hornet', x: 6, y: 3.5 }]);
    let pressed = false;
    for (let t = 0; t < 700 && sim.stats.parries === 0; t++) {
      const s = sim.projectiles.find((p) => p.kind === 'stinger' && p.team === 'enemy');
      const near = s !== undefined && Math.abs(s.body.x - sim.player.body.x) < 0.8;
      const held: Action[] = near && !pressed ? ['block'] : [];
      if (near) pressed = true;
      pad.step(held);
    }
    expect(sim.stats.parries).toBe(1);
    sim.restartFromCheckpoint();
    pad.run(RESPAWN_FADE_TICKS + 5);
    expect(sim.stats.restarts).toBe(1);
    expect(sim.deaths).toBe(0);
  });

  it('stats survive a KO respawn', () => {
    const { sim, pad } = setup();
    pad.step(['shuriken']);
    pad.run(10);
    knockOut(sim, pad);
    expect(sim.deaths).toBe(1);
    expect(sim.stats.thrown.shuriken).toBe(1);
  });
});
