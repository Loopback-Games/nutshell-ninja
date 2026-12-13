import type { Weapon } from './moves';
import type { BombKind } from './throwables';

/** What Hazel can throw. */
export type ThrowKind = 'shuriken' | BombKind;

/** A puffball confuses rather than hurts, so it has no hit count. */
export type HitKind = Exclude<ThrowKind, 'puffball'>;

/**
 * The run's tallies for the results screen. They are bookkeeping only: nothing in the sim reads
 * them back, so they stay out of the replay hash.
 */
export class RunStats {
  readonly thrown: Record<ThrowKind, number> = {
    shuriken: 0,
    chestnut: 0,
    pinecone: 0,
    puffball: 0,
  };
  readonly hits: Record<HitKind, number> = { shuriken: 0, chestnut: 0, pinecone: 0 };
  readonly melee: Record<Weapon, number> = { katana: 0, nunchaku: 0 };
  parries = 0;
  restarts = 0;
  /** Level enemy indexes defeated at least once. */
  readonly defeated = new Set<number>();
  bossDefeated = false;
  private nextThrowId = 0;
  /** The kind of each throw, by throw id. */
  private readonly throwKinds: ThrowKind[] = [];
  private readonly hitThrows = new Set<number>();

  /** Counts a throw and returns its id, which every projectile it becomes carries. */
  recordThrow(kind: ThrowKind): number {
    this.thrown[kind]++;
    const id = this.nextThrowId++;
    this.throwKinds[id] = kind;
    return id;
  }

  /** Counts a throw as a hit the first time anything it became hits. */
  recordThrowHit(throwId: number): void {
    const kind = this.throwKinds[throwId];
    if (kind === undefined || kind === 'puffball' || this.hitThrows.has(throwId)) return;
    this.hitThrows.add(throwId);
    this.hits[kind]++;
  }

  recordMelee(weapon: Weapon): void {
    this.melee[weapon]++;
  }

  recordDefeat(levelIndex: number): void {
    this.defeated.add(levelIndex);
  }
}
