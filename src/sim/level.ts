import type { Box, Collider } from './collision';

export interface Vec2 {
  x: number;
  y: number;
}

export type PickupKind =
  | 'berry'
  | 'scroll'
  | 'acorn'
  | 'bombChestnut'
  | 'bombPinecone'
  | 'bombPuffball'
  | 'shurikens'
  | 'nunchaku';

export type EnemyKind = 'beetle' | 'hornet' | 'crow' | 'cat' | 'raccoon' | 'pigeon';
/** Every kind of actor, including ones the sim spawns itself rather than the level. */
export type ActorKind = EnemyKind | 'badger' | 'skunk';

export type SectionMood =
  | 'meadow'
  | 'roots'
  | 'canopy'
  | 'creek'
  | 'gauntlet'
  | 'boss'
  | 'shops'
  | 'canal'
  | 'roofs'
  | 'market'
  | 'courtyard';

/** A level is plain data: the sim builds its world from it and the view dresses it. */
export interface LevelDef {
  id: string;
  name: string;
  bounds: Box;
  spawn: Vec2;
  colliders: Collider[];
  checkpoints: Array<{ id: string; x: number; y: number }>;
  pickups: Array<{ kind: PickupKind; x: number; y: number }>;
  enemies: Array<{ kind: EnemyKind; x: number; y: number; perch?: Vec2[] }>;
  triggers: Array<{
    id: string;
    box: Box;
    kind: 'prompt' | 'arenaLock' | 'bossStart' | 'music';
    value: string;
  }>;
  /** A good clear time, for the level rank. Defaults to DEFAULT_PAR_TICKS. */
  parTicks?: number;
  /** Standing spots the validator must be able to connect with real jumps. */
  route: Array<{ from: Vec2; to: Vec2 }>;
  sections: Array<{ id: string; fromX: number; toX: number; mood: SectionMood }>;
  /** The boss clearing: walls close at its edges when the arenaLock trigger fires. */
  arena?: Box;
  /** Visual-only scenery; z < 0 is behind the play lane, z > 0 in front. */
  dressing: Array<{
    kind: string;
    x: number;
    y: number;
    z: number;
    scale: number;
    seed: number;
  }>;
}

export function solid(minX: number, maxX: number, top: number, bottom = top - 4): Collider {
  return { kind: 'solid', box: { minX, maxX, minY: bottom, maxY: top } };
}

export function oneway(minX: number, maxX: number, top: number): Collider {
  return { kind: 'oneway', box: { minX, maxX, minY: top - 0.2, maxY: top } };
}

export function slope(x0: number, y0: number, x1: number, y1: number): Collider {
  return { kind: 'slope', x0, y0, x1, y1 };
}
