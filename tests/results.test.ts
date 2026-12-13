import { describe, expect, it } from 'vitest';
import { levelRank, runResults, DEFAULT_PAR_TICKS } from '../src/sim/results';
import { Sim, KO_LIE_TICKS, RESPAWN_FADE_TICKS } from '../src/sim/sim';
import { StyleMeter } from '../src/sim/style';
import { defaultSave, loadSave, SAVE_KEY, writeSave, type SaveData } from '../src/ui/storage';
import { PROMPT_IDS, promptText } from '../src/ui/glyphs';
import { arena, Pad } from './helpers/pad';

/** A Storage backed by a Map, so the save code runs under node. */
class MemoryStorage implements Storage {
  private readonly m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

const PAR = 1000;
const run = (over: Partial<Parameters<typeof levelRank>[0]> = {}) =>
  levelRank({ timeTicks: PAR, parTicks: PAR, deaths: 0, bestStyle: 'S', scrolls: 5, ...over });

describe('levelRank', () => {
  it('a perfect run is S and a disaster is D', () => {
    expect(run()).toBe('S');
    expect(run({ timeTicks: PAR * 3, deaths: 9, bestStyle: 'D', scrolls: 0 })).toBe('D');
  });

  it('weights time 40%, style 30%, deaths 20%, scrolls 10%', () => {
    // 0.4 + 0.3 + 0.2 + 0 = 0.9: exactly the S line.
    expect(run({ scrolls: 0 })).toBe('S');
    // 0.4 + 0.225 + 0.2 + 0 = 0.825.
    expect(run({ scrolls: 0, bestStyle: 'A' })).toBe('A');
    // Time at twice par scores nothing: 0 + 0.3 + 0.2 + 0.1 = 0.6.
    expect(run({ timeTicks: PAR * 2 })).toBe('B');
    // 0 + 0.15 + 0.2 + 0 = 0.35: exactly the C line.
    expect(run({ timeTicks: PAR * 2, bestStyle: 'B', scrolls: 0 })).toBe('C');
    // One death fewer points than none: 0 + 0.15 + 0.16 + 0 = 0.31.
    expect(run({ timeTicks: PAR * 2, bestStyle: 'B', scrolls: 0, deaths: 1 })).toBe('D');
  });

  it('beating par scores no more than matching it', () => {
    expect(run({ timeTicks: PAR / 2, scrolls: 0, bestStyle: 'A' })).toBe('A');
  });
});

describe('save data', () => {
  it('loadSave with corrupt JSON returns defaults', () => {
    const s = new MemoryStorage();
    s.setItem(SAVE_KEY, '{not json');
    expect(loadSave(s)).toEqual(defaultSave());
    expect(loadSave(new MemoryStorage())).toEqual(defaultSave());
  });

  it('loadSave keeps the valid fields of a damaged save', () => {
    const s = new MemoryStorage();
    s.setItem(
      SAVE_KEY,
      JSON.stringify({
        version: 1,
        settings: { difficulty: 'ninja', preset: 'ultra', master: 'loud', music: 0.25, sfx: 7 },
        best: { 'whispering-oaks': { timeTicks: 'fast', rank: 'S', golden: [] } },
      }),
    );
    const save = loadSave(s);
    const d = defaultSave().settings;
    expect(save.settings).toEqual({
      difficulty: 'ninja',
      layout: d.layout,
      preset: d.preset,
      master: d.master,
      music: 0.25,
      sfx: 1,
    });
    expect(save.best).toEqual({});
  });

  it('save round-trips', () => {
    const s = new MemoryStorage();
    const save: SaveData = {
      version: 1,
      settings: {
        layout: 'linux',
        difficulty: 'story',
        preset: 'medium',
        master: 0.5,
        music: 0.3,
        sfx: 0.9,
      },
      best: {
        'whispering-oaks': {
          timeTicks: 40000,
          rank: 'A',
          scrolls: [true, false, true, false, true],
        },
      },
    };
    writeSave(s, save);
    expect(loadSave(s)).toEqual(save);
  });

  it("loads an old save's golden flags as scrolls", () => {
    const s = new MemoryStorage();
    const flags = [true, false, true, false, true];
    s.setItem(
      SAVE_KEY,
      JSON.stringify({
        version: 1,
        settings: defaultSave().settings,
        best: { 'whispering-oaks': { timeTicks: 40000, rank: 'A', golden: flags } },
      }),
    );
    const save = loadSave(s);
    expect(save.best['whispering-oaks']).toEqual({
      timeTicks: 40000,
      rank: 'A',
      scrolls: flags,
    });
    writeSave(s, save);
    const written: unknown = JSON.parse(s.getItem(SAVE_KEY) ?? '{}');
    expect(written).toMatchObject({ best: { 'whispering-oaks': { scrolls: flags } } });
    expect(JSON.stringify(written)).not.toContain('golden');
  });

  it('writeSave survives a storage that refuses writes', () => {
    const s = new MemoryStorage();
    s.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(() => writeSave(s, defaultSave())).not.toThrow();
  });
});

describe('promptText', () => {
  it('gives different glyphs for keyboard and gamepad', () => {
    for (const id of PROMPT_IDS) {
      const k = promptText(id, 'keyboard');
      const g = promptText(id, 'gamepad');
      expect(k.length).toBeGreaterThan(0);
      expect(g.length).toBeGreaterThan(0);
      expect(k).not.toBe(g);
    }
    expect(promptText('jump', 'keyboard')).toContain('Space');
    expect(promptText('jump', 'gamepad')).toContain('Ⓐ');
  });

  it('covers every prompt the level places', async () => {
    const { whisperingOaks } = await import('../src/levels/whispering-oaks');
    for (const t of whisperingOaks.triggers.filter((t) => t.kind === 'prompt')) {
      expect(promptText(t.value, 'keyboard'), t.value).not.toBe('');
    }
    expect(promptText('nope', 'keyboard')).toBe('');
  });

  it('names the bomb buttons and the shuriken', () => {
    expect(promptText('bomb', 'keyboard')).toBe(
      'Press E to choose a bomb; hold I to aim, release to throw',
    );
    expect(promptText('bomb', 'gamepad')).toBe(
      'Press D-pad ▼ to choose a bomb; hold RT to aim, release to throw',
    );
    expect(promptText('heavy', 'gamepad')).toBe(
      'Press Ⓨ to kick; hold Left stick ▼ as you press it to bash',
    );
    expect(promptText('heavy', 'keyboard')).toBe(
      'Press K to kick; hold S / ↓ as you press it to bash',
    );
    expect(promptText('shuriken', 'keyboard')).toMatch(/^Press .+ to throw a shuriken$/);
  });
});

describe('run results', () => {
  it('returns a fall below the level to the checkpoint', () => {
    const sim = new Sim(arena(), 'normal', 1);
    sim.player.body.y = sim.level.bounds.minY - 1;
    expect(new Pad(sim).run(RESPAWN_FADE_TICKS + 4)).toContain('respawn');
    expect(sim.player.body.y).toBe(sim.checkpoint.y);
    expect(sim.deaths).toBe(1);
  });
  it('a KO counts a death; restarting from a checkpoint does not', () => {
    const sim = new Sim(arena(), 'normal', 1);
    const pad = new Pad(sim);
    sim.player.takeHit(999, { x: 0, y: 0 });
    pad.run(KO_LIE_TICKS + RESPAWN_FADE_TICKS + 4);
    expect(sim.deaths).toBe(1);
    sim.restartFromCheckpoint();
    const events = pad.run(RESPAWN_FADE_TICKS + 4);
    expect(events).toContain('respawn');
    expect(sim.deaths).toBe(1);
  });

  it('style keeps the best rank reached', () => {
    const m = new StyleMeter();
    for (let i = 0; i < 12; i++) m.onHit(i % 2 ? 'a' : 'b', 10);
    const best = m.rank;
    expect(best).not.toBe('D');
    m.onHurt();
    m.onHurt();
    m.onHurt();
    expect(m.bestRank).toBe(best);
  });

  it('runResults reads the run from the sim', () => {
    const sim = new Sim(arena(), 'normal', 1);
    new Pad(sim).run(240);
    const r = runResults(sim);
    expect(r.timeTicks).toBe(240);
    expect(r.parTicks).toBe(DEFAULT_PAR_TICKS);
    expect(r).toMatchObject({
      berries: 0,
      scrolls: 0,
      scrollsTotal: 0,
      deaths: 0,
      bestCombo: 0,
    });
    expect(r.rank).toMatch(/^[DCBAS]$/);
  });

  it('results carry the stats', () => {
    const level = {
      ...arena([
        { kind: 'beetle' as const, x: 20, y: 0 },
        { kind: 'beetle' as const, x: 25, y: 0 },
      ]),
      pickups: [
        { kind: 'acorn' as const, x: 0.3, y: 0.3 },
        { kind: 'acorn' as const, x: 30, y: 0.3 },
      ],
      triggers: [
        {
          id: 'boss',
          kind: 'bossStart' as const,
          box: { minX: 35, maxX: 36, minY: 0, maxY: 3 },
          value: 'badger',
        },
      ],
    };
    const sim = new Sim(level, 'normal', 1);
    const pad = new Pad(sim);
    pad.step();
    pad.step(['shuriken']);
    pad.run(10);
    const first = sim.actors[0];
    if (!first) throw new Error('no beetle');
    first.health = 0;
    pad.run(5);
    const r = runResults(sim);
    expect(r.acorns).toBe(1);
    expect(r.acornsTotal).toBe(2);
    expect(r.stats.thrown.shuriken).toBe(1);
    expect(r.stats).toMatchObject({
      parries: 0,
      restarts: 0,
      defeated: 1,
      enemiesTotal: 3,
      hasNunchaku: false,
    });
  });
});
