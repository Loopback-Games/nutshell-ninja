import { oneway, slope, solid, type LevelDef } from '../sim/level';
import { scatterForest } from './scatter';

const T30 = Math.tan((30 * Math.PI) / 180) * 6; // rise of a 6-unit 30° slope

/** A movement test bed: ledges, a one-way, a slope, a pit, and a wall-jump shaft. */
const colliders: LevelDef['colliders'] = [
  solid(-12, -10, 20, -4), // left wall
  solid(-10, 18, 0),
  solid(8, 12, 2), // 2-unit ledge
  oneway(14, 17, 2.5),
  slope(18, 0, 24, T30),
  solid(24, 28, T30),
  solid(28, 35, 0), // pit floor, 3.46 below the plateaus
  solid(35, 62, T30),
  solid(44, 45, 12, T30), // wall-jump shaft
  solid(48, 49, 12, T30),
  oneway(44, 49, 12),
  solid(62, 64, 20, -4), // right wall
];

export const sandbox: LevelDef = {
  id: 'sandbox',
  name: 'Sandbox',
  bounds: { minX: -10, maxX: 62, minY: -10, maxY: 20 },
  spawn: { x: 0, y: 0 },
  colliders,
  checkpoints: [{ id: 'cp1', x: 4, y: 0 }],
  pickups: [
    { kind: 'acorn', x: 1.5, y: 0.5 },
    { kind: 'acorn', x: 2.2, y: 0.5 },
    { kind: 'goldenAcorn', x: 10, y: 2.7 },
    { kind: 'berry', x: 15.5, y: 3 },
    { kind: 'nunchaku', x: 6.5, y: 0.6 },
    { kind: 'bombPinecone', x: 3, y: 0.4 },
  ],
  enemies: [
    { kind: 'beetle', x: 5, y: 0 },
    { kind: 'beetle', x: 39, y: T30 },
    { kind: 'beetle', x: 56, y: T30 },
    { kind: 'hornet', x: 15, y: 3.5 },
    {
      kind: 'crow',
      x: 25,
      y: T30,
      perch: [
        { x: 25, y: T30 },
        { x: 10, y: 2 },
      ],
    },
  ],
  triggers: [],
  route: [
    { from: { x: 0, y: 0 }, to: { x: 10, y: 2 } },
    { from: { x: 10, y: 2 }, to: { x: 15.5, y: 2.5 } },
    { from: { x: 16.5, y: 2.5 }, to: { x: 22, y: (4 / 6) * T30 } },
    { from: { x: 22, y: (4 / 6) * T30 }, to: { x: 26, y: T30 } },
    { from: { x: 30, y: 0 }, to: { x: 38, y: T30 } },
    { from: { x: 46.5, y: T30 }, to: { x: 48.5, y: 12 } },
  ],
  sections: [{ id: 'all', fromX: -10, toX: 62, mood: 'meadow' }],
  dressing: scatterForest(colliders, { fromX: -14, toX: 68, seed: 42 }),
};
