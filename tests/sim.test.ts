import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim';
import { simHash } from '../src/sim/hash';
import { nextFrame, EMPTY_FRAME, ACTION_BIT } from '../src/sim/input';
import { Rng } from '../src/sim/rng';
import { sandbox } from '../src/levels/sandbox';

function scripted(seed: number, n: number): number[] {
  const r = new Rng(seed);
  const masks: number[] = [];
  let m = 0;
  for (let i = 0; i < n; i++) {
    if (r.next() < 0.05) {
      m = 0;
      if (r.next() < 0.7) m |= ACTION_BIT.right;
      else if (r.next() < 0.5) m |= ACTION_BIT.left;
      if (r.next() < 0.3) m |= ACTION_BIT.jump;
      if (r.next() < 0.05) m |= ACTION_BIT.dodge;
      if (r.next() < 0.05) m |= ACTION_BIT.down;
    }
    masks.push(m);
  }
  return masks;
}

function runSim(seed: number, masks: number[], every: number): string[] {
  const sim = new Sim(sandbox, 'normal', seed);
  const hashes: string[] = [];
  let prev = 0;
  for (let i = 0; i < masks.length; i++) {
    const held = masks[i]!;
    const axis = (held & ACTION_BIT.right ? 1 : 0) - (held & ACTION_BIT.left ? 1 : 0);
    sim.step(nextFrame(prev, held, axis));
    prev = held;
    if (i % every === 0) hashes.push(simHash(sim));
  }
  return hashes;
}

describe('sim', () => {
  it('sandbox spawns grounded', () => {
    const sim = new Sim(sandbox, 'normal', 1);
    for (let i = 0; i < 60; i++) sim.step(EMPTY_FRAME);
    expect(sim.player.body.grounded).toBe(true);
    expect(sim.tick).toBe(60);
  });

  it('determinism', () => {
    const masks = scripted(3, 3000);
    const a = runSim(7, masks, 100);
    const b = runSim(7, masks, 100);
    expect(a).toEqual(b);
    // The run actually went somewhere, so equal hashes mean something.
    expect(new Set(a).size).toBeGreaterThan(10);
  });

  it('hash changes when state changes', () => {
    const sim = new Sim(sandbox, 'normal', 1);
    const h0 = simHash(sim);
    sim.step(nextFrame(0, ACTION_BIT.right, 1));
    expect(simHash(sim)).not.toBe(h0);
  });

  it('emits jump and land events', () => {
    const sim = new Sim(sandbox, 'normal', 1);
    for (let i = 0; i < 30; i++) sim.step(EMPTY_FRAME);
    sim.drainEvents();
    sim.step(nextFrame(0, ACTION_BIT.jump, 0));
    const types: string[] = sim.drainEvents().map((e) => e.type);
    for (let i = 0; i < 120; i++) {
      sim.step(EMPTY_FRAME);
      types.push(...sim.drainEvents().map((e) => e.type));
    }
    expect(types).toContain('jump');
    expect(types).toContain('land');
  });

  it('sim is pure', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(join(__dirname, '../src/sim'));
    expect(files.length).toBeGreaterThan(5);
    const banned = [
      /from 'three/,
      /\bDate\b/,
      /performance\./,
      /Math\.random/,
      /\bdocument\b/,
      /\bwindow\b/,
    ];
    for (const f of files) {
      const code = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      for (const b of banned) expect(b.test(code), `${f} uses ${b}`).toBe(false);
    }
  });
});
