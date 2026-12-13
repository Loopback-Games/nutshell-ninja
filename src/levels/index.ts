import type { LevelDef } from '../sim/level';
import { sandbox } from './sandbox';
import { whisperingOaks } from './whispering-oaks';

/** Every level by id, for URLs and replay files. */
export const LEVELS: Readonly<Record<string, LevelDef>> = {
  [whisperingOaks.id]: whisperingOaks,
  [sandbox.id]: sandbox,
};
