import type { Actor } from '../combat';
import type { EnemyKind } from '../level';
import { Beetle } from './beetle';

/** Builds the sim actor for a level's enemy entry; null for kinds not built yet. */
export function spawnEnemy(kind: EnemyKind, id: number, x: number, y: number): Actor | null {
  switch (kind) {
    case 'beetle':
      return new Beetle(id, x, y);
    case 'hornet':
    case 'crow':
      return null;
  }
}
