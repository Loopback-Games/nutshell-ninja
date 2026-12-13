import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import { simHash } from '../src/sim/hash';
import { parseReplay, ReplayPlayer, simForReplay, type ReplayFile } from '../src/sim/replay';
import type { Sim } from '../src/sim/sim';
import { bossBot, record, routeBot } from './helpers/bots';

/** Checkpoint 1 (roots) stands at x 62: the tutorial replay ends just past it. */
export const TUTORIAL_PAST_X = 63;
/** The victory moment main.ts waits before the results screen, plus a tick. */
const AFTER_VICTORY = 3 * 120 + 1;

const REPLAYS = {
  tutorial: {
    make: () =>
      record(
        whisperingOaks,
        { difficulty: 'normal', seed: 1 },
        routeBot(whisperingOaks),
        (s) => s.checkpoint.id === 'roots' && s.player.body.x > TUTORIAL_PAST_X,
        120 * 90,
      ),
    reached: (s: Sim) => s.checkpoint.id === 'roots' && s.player.body.x > TUTORIAL_PAST_X,
  },
  'boss-story': {
    make: () =>
      record(
        whisperingOaks,
        { difficulty: 'story', seed: 1, start: { x: 370, y: 0 } },
        bossBot(),
        (s) => s.finishTick !== null && s.tick - s.finishTick >= AFTER_VICTORY,
        120 * 400,
      ),
    reached: (s: Sim) => s.bossDefeated && s.finishTick !== null,
  },
} as const;

const path = (name: string) => `tests/replays/${name}.json`;

function play(file: ReplayFile): Sim {
  const level = LEVELS[file.level];
  if (!level) throw new Error(`unknown level ${file.level}`);
  const sim = simForReplay(level, file);
  const player = new ReplayPlayer(file);
  for (let f = player.next(); f; f = player.next()) {
    sim.step(f);
    sim.drainEvents();
  }
  return sim;
}

describe('replays', () => {
  // Regenerate with: WRITE_REPLAYS=1 npx vitest run tests/replays.test.ts
  it.runIf(process.env.WRITE_REPLAYS)('writes the replay files from the bots', () => {
    for (const [name, r] of Object.entries(REPLAYS)) {
      const { file, ok } = r.make();
      expect(ok, name).toBe(true);
      writeFileSync(path(name), `${JSON.stringify(file)}\n`);
    }
  });

  for (const [name, r] of Object.entries(REPLAYS)) {
    it(`${name} replay still reaches its goal with the recorded hash`, () => {
      const file = JSON.parse(readFileSync(path(name), 'utf8')) as ReplayFile;
      const sim = play(file);
      expect(r.reached(sim)).toBe(true);
      expect(simHash(sim)).toBe(file.hash);
    });
  }

  it('parseReplay accepts the committed files and rejects junk', () => {
    for (const name of Object.keys(REPLAYS)) {
      expect(parseReplay(JSON.parse(readFileSync(path(name), 'utf8')))).not.toBeNull();
    }
    const good = {
      version: 1,
      seed: 1,
      level: 'whispering-oaks',
      difficulty: 'normal',
      runs: [[0, 0, 5]],
    };
    expect(parseReplay(good)).toEqual(good);
    expect(parseReplay(null)).toBeNull();
    expect(parseReplay({ ...good, version: 2 })).toBeNull();
    expect(parseReplay({ ...good, difficulty: 'easy' })).toBeNull();
    expect(parseReplay({ ...good, runs: [[0, 0, -1]] })).toBeNull();
    expect(parseReplay({ ...good, runs: [[0, 'x', 1]] })).toBeNull();
    expect(parseReplay({ ...good, start: { x: 'a', y: 0 } })).toBeNull();
  });
});
