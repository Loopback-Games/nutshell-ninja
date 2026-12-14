import type { LevelDef } from '../sim/level';
import { lanternLane } from './lantern-lane';
import { sandbox } from './sandbox';
import { whisperingOaks } from './whispering-oaks';

export const CAMPAIGN = [whisperingOaks, lanternLane] as const;

/** Every level by id, for URLs and replay files. */
export const LEVELS: Readonly<Record<string, LevelDef>> = Object.fromEntries(
  [...CAMPAIGN, sandbox].map((level) => [level.id, level]),
);

export function levelById(id: string): LevelDef {
  return (Object.hasOwn(LEVELS, id) && LEVELS[id]) || CAMPAIGN[0];
}
