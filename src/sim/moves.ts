import type { AnimKey } from '../view/clip-map';
import type { Box } from './collision';
import type { Vec2 } from './level';

export type Weapon = 'katana' | 'nunchaku';
export type MoveName =
  | 'light1'
  | 'light2'
  | 'light3'
  | 'kick'
  | 'roundhouse'
  | 'heavy'
  | 'launcher'
  | 'air1'
  | 'air2'
  | 'airKick'
  | 'slam'
  | 'dash';

export interface HitWindow {
  /** Inclusive move ticks. */
  from: number;
  to: number;
  /** Relative to the feet, facing +X. */
  box: Box;
}

export interface MoveDef {
  name: MoveName;
  anim: AnimKey;
  totalTicks: number;
  /** From this tick a buffered follow-up, jump, dodge or run may cancel the move. */
  cancelFrom: number;
  hits: HitWindow[];
  damage: number;
  /** Facing +X; mirrored for the attacker's facing. */
  knockback: Vec2;
  /** Knocks targets away from her on both sides, not just ahead (a spin). */
  pushesAway?: boolean;
  hitstopTicks: number;
  launches: boolean;
  /** Only startable in the air. */
  air: boolean;
  next?: Partial<Record<'light' | 'heavy', MoveName>>;
}

const box = (minX: number, maxX: number, minY: number, maxY: number): Box => ({
  minX,
  maxX,
  minY,
  maxY,
});

const KATANA: Record<MoveName, MoveDef> = {
  light1: {
    name: 'light1',
    anim: 'light1',
    totalTicks: 34,
    cancelFrom: 18,
    hits: [{ from: 8, to: 14, box: box(0.05, 0.95, 0.1, 0.85) }],
    damage: 2,
    knockback: { x: 2, y: 0 },
    hitstopTicks: 5,
    launches: false,
    air: false,
    next: { light: 'light2', heavy: 'kick' },
  },
  light2: {
    name: 'light2',
    anim: 'light2',
    totalTicks: 36,
    cancelFrom: 20,
    hits: [{ from: 9, to: 15, box: box(0.05, 0.95, 0.1, 0.85) }],
    damage: 2,
    knockback: { x: 2.5, y: 0 },
    hitstopTicks: 5,
    launches: false,
    air: false,
    next: { light: 'light3', heavy: 'kick' },
  },
  light3: {
    name: 'light3',
    anim: 'light3',
    totalTicks: 50,
    cancelFrom: 34,
    hits: [{ from: 12, to: 20, box: box(0, 1.1, 0.05, 0.95) }],
    damage: 3,
    knockback: { x: 7, y: 3 },
    hitstopTicks: 7,
    launches: false,
    air: false,
    next: { heavy: 'kick' },
  },
  kick: {
    name: 'kick',
    anim: 'kick',
    totalTicks: 40,
    cancelFrom: 22,
    hits: [{ from: 11, to: 17, box: box(0.05, 1.1, 0.2, 1.0) }],
    damage: 2,
    knockback: { x: 3, y: 1 },
    hitstopTicks: 6,
    launches: false,
    air: false,
    next: { heavy: 'roundhouse', light: 'light1' },
  },
  /** A full spin: the heel sweeps behind her as well as in front. */
  roundhouse: {
    name: 'roundhouse',
    anim: 'roundhouse',
    totalTicks: 56,
    cancelFrom: 40,
    hits: [{ from: 16, to: 28, box: box(-0.65, 1.2, 0.2, 1.1) }],
    damage: 4,
    knockback: { x: 7, y: 3 },
    pushesAway: true,
    hitstopTicks: 8,
    launches: false,
    air: false,
  },
  heavy: {
    name: 'heavy',
    anim: 'heavy',
    totalTicks: 66,
    cancelFrom: 48,
    hits: [{ from: 24, to: 32, box: box(-0.1, 1.25, 0, 1.1) }],
    damage: 5,
    knockback: { x: 9, y: 4 },
    hitstopTicks: 10,
    launches: false,
    air: false,
  },
  launcher: {
    name: 'launcher',
    anim: 'launcher',
    totalTicks: 52,
    cancelFrom: 30,
    hits: [{ from: 12, to: 20, box: box(0, 0.95, 0, 1.4) }],
    damage: 3,
    knockback: { x: 1, y: 13 },
    hitstopTicks: 7,
    launches: true,
    air: false,
  },
  air1: {
    name: 'air1',
    anim: 'air1',
    totalTicks: 30,
    cancelFrom: 30,
    hits: [{ from: 7, to: 13, box: box(-0.1, 1.0, -0.3, 0.9) }],
    damage: 2,
    knockback: { x: 1.5, y: 5 },
    hitstopTicks: 5,
    launches: false,
    air: true,
    next: { light: 'air2', heavy: 'airKick' },
  },
  air2: {
    name: 'air2',
    anim: 'air2',
    totalTicks: 30,
    cancelFrom: 30,
    hits: [{ from: 8, to: 15, box: box(-0.1, 1.0, -0.3, 0.9) }],
    damage: 2,
    knockback: { x: 2, y: 5 },
    hitstopTicks: 5,
    launches: false,
    air: true,
    next: { light: 'air1', heavy: 'airKick' },
  },
  airKick: {
    name: 'airKick',
    anim: 'airKick',
    totalTicks: 30,
    cancelFrom: 30,
    hits: [{ from: 8, to: 15, box: box(-0.1, 1.05, -0.3, 0.9) }],
    damage: 2,
    knockback: { x: 2.5, y: 5 },
    hitstopTicks: 5,
    launches: false,
    air: true,
    next: { light: 'air1' },
  },
  slam: {
    name: 'slam',
    anim: 'slam',
    totalTicks: 56,
    cancelFrom: 56,
    hits: [{ from: 6, to: 40, box: box(-0.5, 0.9, -0.5, 0.6) }],
    damage: 4,
    knockback: { x: 4, y: -14 },
    hitstopTicks: 8,
    launches: false,
    air: true,
  },
  dash: {
    name: 'dash',
    anim: 'dash',
    totalTicks: 44,
    cancelFrom: 44,
    hits: [{ from: 6, to: 20, box: box(0, 1.0, 0.05, 0.9) }],
    damage: 3,
    knockback: { x: 4, y: 1 },
    hitstopTicks: 6,
    launches: false,
    air: false,
  },
};

/** Faster, wider and weaker: ticks × 0.8, damage × 0.75 (min 1), hitbox width × 1.3. */
function nunchakuOf(m: MoveDef): MoveDef {
  const t = (n: number) => Math.round(n * 0.8);
  return {
    ...m,
    totalTicks: t(m.totalTicks),
    cancelFrom: t(m.cancelFrom),
    hits: m.hits.map((h) => ({
      from: t(h.from),
      to: t(h.to),
      box: { ...h.box, maxX: h.box.minX + (h.box.maxX - h.box.minX) * 1.3 },
    })),
    damage: Math.max(1, Math.round(m.damage * 0.75)),
  };
}

const mapMoves = (f: (m: MoveDef) => MoveDef): Record<MoveName, MoveDef> => ({
  light1: f(KATANA.light1),
  light2: f(KATANA.light2),
  light3: f(KATANA.light3),
  kick: f(KATANA.kick),
  roundhouse: f(KATANA.roundhouse),
  heavy: f(KATANA.heavy),
  launcher: f(KATANA.launcher),
  air1: f(KATANA.air1),
  air2: f(KATANA.air2),
  airKick: f(KATANA.airKick),
  slam: f(KATANA.slam),
  dash: f(KATANA.dash),
});

export const MOVES: Record<Weapon, Record<MoveName, MoveDef>> = {
  katana: KATANA,
  nunchaku: mapMoves(nunchakuOf),
};
