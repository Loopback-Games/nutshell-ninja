import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EVENT_SFX, SILENT_EVENTS, sfxFor } from '../src/audio/sfx';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import type { Action } from '../src/sim/input';
import { Sim } from '../src/sim/sim';
import { Pad } from './helpers/pad';

const covered = (t: string) => t in EVENT_SFX || SILENT_EVENTS.has(t);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('sound map', () => {
  it('every SimEvent type the sim emits has a sound or is listed as silent', () => {
    const types = new Set<string>();
    // Every literal emit and player cue in the sim…
    for (const f of sources('src/sim')) {
      for (const m of readFileSync(f, 'utf8').matchAll(/(?:emit|cues\.push)\('(\w+)'/g))
        types.add(m[1] ?? '');
    }
    // …and the ones built at run time (player states and cues), from a scripted run.
    const sim = new Sim(whisperingOaks, 'normal', 1);
    const pad = new Pad(sim);
    const script: Array<Action[]> = [
      ['right'],
      ['right', 'jump'],
      ['right'],
      ['jump'],
      ['light'],
      ['heavy'],
      ['dodge'],
      ['down', 'right'],
      ['swap'],
      ['shuriken'],
      ['bomb'],
      [],
    ];
    for (let t = 0; t < 4000; t++) {
      const held = script[Math.floor(t / 20) % script.length] ?? [];
      for (const e of pad.step(held)) types.add(e);
    }
    types.delete('');
    expect(types.size).toBeGreaterThan(20);
    const missing = [...types].filter((t) => !covered(t));
    expect(missing).toEqual([]);
  });

  it('refines by event data: heavy hits, pickup kinds', () => {
    const at = { x: 0, y: 0 };
    expect(sfxFor({ type: 'hit', ...at, data: { damage: 1 } })?.name).toBe('hit');
    expect(sfxFor({ type: 'hit', ...at, data: { damage: 4 } })?.name).toBe('heavyHit');
    const pickup = (kind: string) => sfxFor({ type: 'pickup', ...at, data: { kind } });
    expect(pickup('scroll')?.name).toBe('secret');
    // Level acorns and dropped acorns both heal.
    expect(pickup('acorn')?.name).toBe('heal');
    expect(pickup('berry')).toEqual({ name: 'collect', opts: {} });
    for (const ammo of ['shurikens', 'chestnut', 'bombChestnut', 'pinecone', 'puffball']) {
      expect(pickup(ammo), ammo).toEqual({ name: 'collect', opts: { pitch: 0.8 } });
    }
    expect(sfxFor({ type: 'bossDefeated', ...at })?.name).toBe('fanfare');
    expect(sfxFor({ type: 'fade', ...at })).toBeNull();
  });
});

describe('music director', () => {
  it('explores, fights near enemies with a linger, and switches to the boss', async () => {
    const { MusicDirector, COMBAT_LINGER_TICKS } = await import('../src/audio/music');
    const { arena } = await import('./helpers/pad');
    const sim = new Sim(arena([{ kind: 'beetle', x: 30, y: 0 }]), 'normal', 1);
    const d = new MusicDirector();
    expect(d.update(sim)).toBe('explore');
    const beetle = sim.actors[0];
    if (!beetle) throw new Error('no beetle');
    beetle.body.x = sim.player.body.x + 4;
    expect(d.update(sim)).toBe('combat');
    beetle.body.x = 35;
    sim.tick += COMBAT_LINGER_TICKS - 1;
    expect(d.update(sim)).toBe('combat');
    sim.tick += 2;
    expect(d.update(sim)).toBe('explore');
    const { Badger } = await import('../src/sim/boss/badger');
    sim.boss = new Badger(99, { minX: 0, maxX: 30, minY: 0, maxY: 14 }, sim.params);
    expect(d.update(sim)).toBe('boss');
    sim.bossDefeated = true;
    expect(d.update(sim)).toBe('explore');
  });
});
