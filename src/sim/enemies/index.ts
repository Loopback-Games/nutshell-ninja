import type { Actor } from '../combat';
import type { EnemyKind, Vec2 } from '../level';
import { Beetle } from './beetle';
import { Crow } from './crow';
import { Hornet } from './hornet';

/** Builds the sim actor for a level's enemy entry. */
export function spawnEnemy(
  kind: EnemyKind,
  id: number,
  x: number,
  y: number,
  perch: readonly Vec2[] = [],
): Actor {
  switch (kind) {
    case 'beetle':
      return new Beetle(id, x, y);
    case 'hornet':
      return new Hornet(id, x, y);
    case 'crow':
      return new Crow(id, x, y, perch);
  }
}
