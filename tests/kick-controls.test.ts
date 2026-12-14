import { describe, expect, it } from 'vitest';
import { Beetle } from '../src/sim/enemies/beetle';
import { KEY_BINDINGS, PAD_BUTTONS, type Action } from '../src/sim/input';
import { MOVES, type MoveName } from '../src/sim/moves';
import { Sim } from '../src/sim/sim';
import { HAZEL_CLIPS } from '../src/view/clip-map';
import { Dummy } from './helpers/dummy';
import { arena, Pad } from './helpers/pad';

function setup(dummyX: number | null = 30) {
  const sim = new Sim(arena(), 'normal', 1);
  const dummy = dummyX === null ? null : new Dummy(sim.allocId(), dummyX);
  if (dummy) sim.addActor(dummy);
  const pad = new Pad(sim);
  pad.run(20);
  return { sim, dummy, pad };
}

/** The moves started, in order, while the script runs. */
function movesFrom(
  pad: Pad,
  sim: Sim,
  ticks: number,
  held: (t: number) => Action[],
): MoveName[] {
  const seen: MoveName[] = [];
  let serial = sim.player.moveSerial;
  for (let t = 0; t < ticks; t++) {
    pad.step(held(t));
    const m = sim.player.move;
    if (m && sim.player.moveSerial !== serial) {
      seen.push(m.name);
      serial = sim.player.moveSerial;
    }
  }
  return seen;
}

describe('Y kicks', () => {
  it('Y kicks and a second Y spins into a roundhouse', () => {
    const { sim, pad } = setup();
    const seen = movesFrom(pad, sim, 120, (t) => (t === 0 || t === 20 ? ['heavy'] : []));
    expect(seen).toEqual(['kick', 'roundhouse']);
  });

  it('down + Y bashes and up + Y launches', () => {
    const a = setup();
    expect(movesFrom(a.pad, a.sim, 10, (t) => (t === 0 ? ['down', 'heavy'] : []))).toEqual([
      'heavy',
    ]);
    const b = setup();
    expect(movesFrom(b.pad, b.sim, 10, (t) => (t === 0 ? ['up', 'heavy'] : []))).toEqual([
      'launcher',
    ]);
  });

  it('a weapon string can end in a kick', () => {
    const { sim, pad } = setup();
    const seen = movesFrom(pad, sim, 120, (t) =>
      t === 0 ? ['light'] : t === 20 ? ['heavy'] : [],
    );
    expect(seen).toEqual(['light1', 'kick']);
  });

  it('the roundhouse hits on both sides', () => {
    const { sim, dummy, pad } = setup(-0.5);
    if (!dummy) throw new Error('no dummy');
    sim.player.facing = 1;
    const x0 = sim.player.body.x;
    let pushedVx = 0;
    for (let t = 0; t < 140; t++) {
      pad.step(t === 0 || t === 20 ? ['heavy'] : []);
      if (dummy.hitstun > 0 && pushedVx === 0) pushedVx = dummy.body.vx;
    }
    expect(dummy.health).toBe(100 - MOVES.katana.roundhouse.damage);
    // Knocked away from her, behind her back, not forward through her.
    expect(pushedVx).toBeLessThan(0);
    expect(dummy.body.x).toBeLessThan(x0 - 0.5);
  });

  it('in the air Y kicks and down + Y drops', () => {
    const a = setup();
    const kick = movesFrom(a.pad, a.sim, 30, (t) =>
      t < 4 ? ['jump'] : t === 12 ? ['heavy'] : [],
    );
    expect(kick).toEqual(['airKick']);
    const b = setup();
    const drop = movesFrom(b.pad, b.sim, 30, (t) =>
      t < 4 ? ['jump'] : t === 12 ? ['down', 'heavy'] : [],
    );
    expect(drop).toEqual(['slam']);
  });

  it('X, X in the air swings the weapon twice, not a kick', () => {
    const { sim, pad } = setup();
    const seen = movesFrom(pad, sim, 60, (t) =>
      t < 4 ? ['jump'] : t === 8 || t === 22 ? ['light'] : [],
    );
    expect(seen).toEqual(['air1', 'air2']);
    expect(HAZEL_CLIPS.air2.clip).toBe('slash');
    expect(HAZEL_CLIPS.airKick.clip).toMatch(/kick/);
  });
});

describe('slide', () => {
  it('hits and trips an enemy once', () => {
    const { dummy, pad } = setup(3);
    if (!dummy) throw new Error('no dummy');
    const hits: number[] = [];
    let popped = false;
    for (let t = 0; t < 120; t++) {
      for (const e of pad.step(t === 0 ? ['right', 'down', 'dodge'] : ['right'])) {
        if (e === 'hit') hits.push(t);
      }
      if (dummy.body.vy > 0) popped = true;
    }
    expect(hits).toHaveLength(1);
    expect(dummy.health).toBe(99);
    expect(popped).toBe(true);
  });

  it('goes under a beetle shell and flips it', () => {
    const sim = new Sim(arena([{ kind: 'beetle', x: 3, y: 0 }]), 'normal', 1);
    const beetle = sim.actors[0];
    if (!(beetle instanceof Beetle)) throw new Error('no beetle');
    const pad = new Pad(sim);
    pad.step();
    beetle.facing = -1; // shell toward Hazel
    for (let t = 0; t < 60 && beetle.state !== 'flipped'; t++) {
      pad.step(t === 0 ? ['right', 'down', 'dodge'] : ['right']);
    }
    expect(beetle.state).toBe('flipped');
  });
});

describe('bomb selection', () => {
  it('cycle picks the next bomb and the bomb button throws it', () => {
    const { sim, pad } = setup(null);
    expect(sim.player.selectedBomb).toBe('chestnut');
    pad.step(['cycle']);
    pad.step();
    expect(sim.player.selectedBomb).toBe('pinecone');
    pad.step(['bomb']);
    pad.step();
    expect(sim.projectiles.map((p) => p.kind)).toEqual(['pinecone']);
    pad.step(['cycle']);
    pad.step();
    pad.step(['cycle']);
    pad.step();
    expect(sim.player.selectedBomb).toBe('chestnut');
  });

  it('cycling while aiming keeps the bomb in her paw selected', () => {
    const { sim, pad } = setup(null);
    pad.step(['bomb']);
    pad.step(['bomb', 'cycle']);
    expect(sim.player.selectedBomb).toBe('chestnut');
    pad.step();
    expect(sim.projectiles.map((p) => p.kind)).toEqual(['chestnut']);
  });

  it('holding down while throwing still throws the selected bomb', () => {
    const { sim, pad } = setup(null);
    pad.step(['down', 'bomb']);
    pad.step();
    expect(sim.projectiles.map((p) => p.kind)).toEqual(['chestnut']);
  });

  it('cycles from E on the keyboard and D-pad down on a pad', () => {
    expect(KEY_BINDINGS.KeyE).toBe('cycle');
    expect(PAD_BUTTONS[13]).toBe('cycle');
  });
});
