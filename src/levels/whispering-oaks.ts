import type { Box, Collider } from '../sim/collision';
import { oneway, solid, type LevelDef, type Vec2 } from '../sim/level';
import { Rng } from '../sim/rng';
import { scatterForest, scatterMood } from './scatter';

/**
 * Whispering Oaks: the forest slice. Meadow tutorial, root tunnels, a canopy climb, a creek on
 * floating logs, a mixed gauntlet, and the badger's clearing. Ground is y = 0 unless noted.
 */

const hazard = (
  effect: 'water' | 'thorns',
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
) => ({ kind: 'hazard', effect, box: { minX, maxX, minY, maxY } }) satisfies Collider;

const tunnel = { left: 66, right: 100, top: 7 };

const colliders: Collider[] = [
  solid(-2, 0, 30, -6), // left wall
  solid(420, 422, 30, -6), // right wall

  // Meadow 0–60: a step, a double-jump ledge, a thorn ditch to glide over.
  solid(0, 36, 0, -6),
  solid(13, 27, 1.2, -2),
  oneway(17, 20, 4.8), // scroll perch above the step
  solid(27, 36, 4.2, -2),
  solid(36, 44, -1.5, -6), // ditch floor
  hazard('thorns', 36, 44, -1.5, -0.9),
  solid(44, 222, 0, -6),

  // Roots 60–130: a low tunnel with a slide-under, then one-ways up out of the roots.
  solid(tunnel.left, tunnel.right, tunnel.top, 2.8),
  solid(72, 75, 2.8, 0.7), // slide-under
  oneway(102, 106, 2),
  oneway(108, 112, 4),
  oneway(113, 116, 6.5), // scroll perch

  // Canopy 130–210: slide through the hollow trunks into a wall-jump shaft, then branch to branch.
  solid(146, 147, 14, 0.7), // trunk B
  solid(150, 152, 10.5, 0.7), // trunk A
  oneway(155, 160, 11),
  oneway(163, 168, 12),
  oneway(171, 176, 12.5), // nunchaku branch
  oneway(179, 184, 12),
  oneway(186, 189, 15.5), // scroll branch
  oneway(188, 194, 11.5),
  solid(197, 199, 10, -6), // trunk C blocks the ground path

  // Creek 210–280: logs over the water, with a high road for the scroll.
  solid(222, 268, -3, -6),
  hazard('water', 222, 268, -3, -0.4),
  oneway(225, 229, 0.3),
  oneway(232, 236, 0.3),
  oneway(239, 243, 0.6),
  oneway(244, 247, 3),
  oneway(249, 252, 5.5), // scroll perch
  oneway(246, 250, 0.3),
  oneway(253, 257, 0.3),
  oneway(260, 264, 0.6),

  // Gauntlet 280–360: a rise, a stump, and an upper path.
  solid(268, 420, 0, -6),
  solid(300, 310, 1.5, -2),
  oneway(311, 316, 4),
  oneway(318, 323, 6.5), // scroll perch
  solid(328, 330, 2, -2), // stump
];

/** Pickups, standing a little above their surface. */
const at = (x: number, surface: number, lift = 0.5): Vec2 => ({ x, y: surface + lift });
const berries = (from: number, to: number, surface: number, step = 1.2) => {
  const out: LevelDef['pickups'] = [];
  for (let x = from; x <= to; x += step) out.push({ kind: 'berry', ...at(x, surface) });
  return out;
};

const prompt = (value: string, minX: number, maxX: number, minY = -1, maxY = 6) => ({
  id: `prompt-${value}`,
  kind: 'prompt' as const,
  box: { minX, maxX, minY, maxY } satisfies Box,
  value,
});

const edge = (fx: number, fy: number, tx: number, ty: number) => ({
  from: { x: fx, y: fy },
  to: { x: tx, y: ty },
});

const sections: LevelDef['sections'] = [
  { id: 'meadow', fromX: 0, toX: 60, mood: 'meadow' },
  { id: 'roots', fromX: 60, toX: 130, mood: 'roots' },
  { id: 'canopy', fromX: 130, toX: 210, mood: 'canopy' },
  { id: 'creek', fromX: 210, toX: 280, mood: 'creek' },
  { id: 'gauntlet', fromX: 280, toX: 360, mood: 'gauntlet' },
  { id: 'boss', fromX: 360, toX: 420, mood: 'boss' },
];

const DENSITY: Record<string, number> = {
  meadow: 1.1,
  roots: 0.8,
  canopy: 1,
  creek: 0.9,
  gauntlet: 1.25,
  boss: 0.6,
};

// Open windows between groves at the overlooks, along the river, and in the arena.
const overlooks: [number, number][] = [
  [0, 18],
  [28, 40],
  [65, 100],
  [109, 118],
  [218, 235],
  [241, 265],
  [285, 308],
  [322, 332],
  [377, 405],
];

/** A hidden garden above the tunnel. Keep the tall plants behind the running lane. */
function rooftopGarden(): LevelDef['dressing'] {
  const { left, right, top } = tunnel;
  const center = (left + right) / 2;
  const rng = new Rng(8721);
  const items: LevelDef['dressing'] = [];
  function plant(kind: string, x: number, z: number, scale: number) {
    items.push({ kind, x, y: top, z, scale, seed: rng.int(1, 1 << 30) });
  }
  plant('cottage', center, -4, 1);
  // Leave a clearing in front of the cottage and gaps framing the distant lanterns.
  for (let x = left + 0.8; x < right - 0.6; x += rng.range(0.65, 1.35)) {
    plant('bush', x, rng.range(-6.5, -5.4), rng.range(0.85, 2.05));
    if (Math.abs(x - center) > 1.7) {
      plant('fern', x, rng.range(-4.8, -2.1), rng.range(0.9, 1.65));
      if (rng.next() < 0.36) plant('rock', x, -4, rng.range(0.5, 1.15));
    }
  }
  for (const dx of [-15, -11, -5.5, -2.1, 2.4, 6.5, 10.8, 15.2]) {
    const x = center + dx;
    plant('glowMushroom', x, -1.8, rng.range(1.15, 1.9));
    plant('mushroom', x + 0.5, -1.6, rng.range(0.9, 1.45));
    if (Math.abs(dx) > 4) plant('bigMushroom', x - 0.46, -3.5, rng.range(1.25, 2.5));
  }
  for (let x = left + 0.4; x < right - 0.3; x += rng.range(0.45, 1.3)) {
    plant('flower', x, rng.range(-1.55, -1), rng.range(0.6, 1.15));
    plant('grassTuft', x, rng.range(1, 1.35), rng.range(0.38, 0.68));
  }
  return items;
}

export const whisperingOaks: LevelDef = {
  id: 'whispering-oaks',
  name: 'Whispering Oaks',
  bounds: { minX: 0, maxX: 420, minY: -10, maxY: 30 },
  spawn: { x: 3, y: 0 },
  colliders,
  checkpoints: [
    { id: 'roots', x: 62, y: 0 },
    { id: 'canopy', x: 133, y: 0 },
    { id: 'gauntlet', x: 283, y: 0 },
  ],
  pickups: [
    // Meadow
    ...berries(5, 10, 0),
    ...berries(14, 25, 1.2, 1.5),
    ...berries(28, 34, 4.2),
    { kind: 'scroll', ...at(18.5, 4.8, 0.6) },
    { kind: 'acorn', ...at(47, 0) },
    // Roots
    ...berries(64, 70, 0),
    ...berries(78, 96, 0, 2),
    ...berries(103, 105, 2, 1),
    ...berries(109, 111, 4, 1),
    { kind: 'scroll', ...at(114.5, 6.5, 0.6) },
    { kind: 'shurikens', ...at(90, 0) },
    { kind: 'acorn', ...at(126, 0) },
    // Canopy
    ...berries(136, 143, 0),
    ...berries(156, 159, 11, 1),
    ...berries(164, 167, 12, 1),
    ...berries(180, 183, 12, 1),
    { kind: 'nunchaku', ...at(173.5, 12.5, 0.6) },
    { kind: 'scroll', ...at(187.5, 15.5, 0.6) },
    { kind: 'bombChestnut', ...at(190, 11.5) },
    { kind: 'acorn', ...at(204, 0) },
    // Creek
    ...berries(226, 228, 0.3, 1),
    ...berries(233, 235, 0.3, 1),
    ...berries(254, 256, 0.3, 1),
    ...berries(261, 263, 0.6, 1),
    { kind: 'scroll', ...at(250.5, 5.5, 0.6) },
    { kind: 'bombPuffball', ...at(245.5, 3) },
    { kind: 'acorn', ...at(272, 0) },
    // Gauntlet
    ...berries(286, 296, 0, 2),
    ...berries(302, 308, 1.5, 1.5),
    { kind: 'scroll', ...at(320.5, 6.5, 0.6) },
    { kind: 'bombPinecone', ...at(313.5, 4) },
    { kind: 'shurikens', ...at(326, 0) },
    { kind: 'acorn', ...at(352, 0) },
    // Boss
    { kind: 'acorn', ...at(366, 0) },
    { kind: 'bombChestnut', ...at(369, 0) },
  ],
  enemies: [
    // Meadow: the first beetles, where shuriken and bombs are taught.
    { kind: 'beetle', x: 55, y: 0 },
    { kind: 'beetle', x: 58.5, y: 0 },
    // Roots
    { kind: 'beetle', x: 86, y: 0 },
    { kind: 'hornet', x: 107, y: 7 },
    { kind: 'hornet', x: 119, y: 4 },
    { kind: 'beetle', x: 124, y: 0 },
    // Canopy
    {
      kind: 'crow',
      x: 165.5,
      y: 12,
      perch: [
        { x: 165.5, y: 12 },
        { x: 181.5, y: 12 },
      ],
    },
    { kind: 'crow', x: 192, y: 11.5, perch: [{ x: 192, y: 11.5 }] },
    { kind: 'beetle', x: 170, y: 0 },
    // Creek: hornet cover fire over the logs.
    { kind: 'hornet', x: 240, y: 4 },
    { kind: 'hornet', x: 258, y: 4 },
    // Gauntlet: mixed waves.
    { kind: 'beetle', x: 292, y: 0 },
    { kind: 'beetle', x: 297, y: 0 },
    { kind: 'hornet', x: 306, y: 5 },
    { kind: 'beetle', x: 305, y: 1.5 },
    {
      kind: 'crow',
      x: 329,
      y: 2,
      perch: [
        { x: 329, y: 2 },
        { x: 348, y: 0 },
      ],
    },
    { kind: 'beetle', x: 336, y: 0 },
    { kind: 'hornet', x: 340, y: 4 },
    { kind: 'beetle', x: 346, y: 0 },
  ],
  triggers: [
    prompt('move', 1, 6),
    prompt('jump', 8, 12),
    prompt('doubleJump', 22, 26),
    prompt('glide', 31, 35),
    prompt('light', 44, 46),
    prompt('heavy', 46, 48),
    prompt('dodge', 48, 50),
    prompt('block', 50, 52),
    prompt('shuriken', 52, 53.5),
    prompt('bomb', 53.5, 55),
    {
      id: 'arena-lock',
      kind: 'arenaLock',
      box: { minX: 379, maxX: 380, minY: -1, maxY: 8 },
      value: 'clearing',
    },
    {
      id: 'boss-start',
      kind: 'bossStart',
      box: { minX: 382, maxX: 383, minY: -1, maxY: 8 },
      value: 'bramble-badger',
    },
  ],
  route: [
    // Meadow
    edge(3, 0, 11, 0),
    edge(11, 0, 14, 1.2),
    edge(15, 1.2, 18.5, 4.8),
    edge(18.5, 4.8, 24, 1.2),
    edge(24, 1.2, 29, 4.2),
    edge(30, 4.2, 34, 4.2),
    edge(34, 4.2, 46, 0),
    edge(46, 0, 58, 0),
    // Roots
    edge(58, 0, 70, 0),
    edge(70, 0, 77, 0),
    edge(77, 0, 89, 0),
    edge(89, 0, 101, 0),
    edge(101, 0, 104, 2),
    edge(104, 2, 110, 4),
    edge(110, 4, 114.5, 6.5),
    edge(114.5, 6.5, 124, 0),
    edge(124, 0, 136, 0),
    // Canopy
    edge(136, 0, 145, 0),
    edge(145, 0, 148.5, 0), // slide through hollow trunk B
    edge(148.5, 0, 151, 10.5),
    edge(151, 10.5, 157, 11),
    edge(157, 11, 165, 12),
    edge(165, 12, 173, 12.5),
    edge(173, 12.5, 181, 12),
    edge(181, 12, 187.5, 15.5),
    edge(187.5, 15.5, 191, 11.5),
    edge(191, 11.5, 198, 10),
    edge(198, 10, 205, 0),
    // Creek
    edge(205, 0, 214, 0),
    edge(214, 0, 221, 0),
    edge(221, 0, 227, 0.3),
    edge(227, 0.3, 234, 0.3),
    edge(234, 0.3, 241, 0.6),
    edge(241, 0.6, 245.5, 3),
    edge(245.5, 3, 250.5, 5.5),
    edge(250.5, 5.5, 255, 0.3),
    edge(241, 0.6, 248, 0.3),
    edge(248, 0.3, 255, 0.3),
    edge(255, 0.3, 262, 0.6),
    edge(262, 0.6, 270, 0),
    // Gauntlet
    edge(270, 0, 282, 0),
    edge(282, 0, 294, 0),
    edge(294, 0, 302, 1.5),
    edge(306, 1.5, 313.5, 4),
    edge(313.5, 4, 320.5, 6.5),
    edge(320.5, 6.5, 332, 0),
    edge(308, 1.5, 318, 0),
    edge(318, 0, 329, 2),
    edge(329, 2, 340, 0),
    edge(340, 0, 352, 0),
    // Boss
    edge(352, 0, 364, 0),
    edge(364, 0, 376, 0),
    edge(376, 0, 388, 0),
  ],
  sections,
  arena: { minX: 376, maxX: 406, minY: 0, maxY: 14 },
  dressing: sections
    .flatMap((s, i) => [
      ...scatterMood(colliders, s, 200 + i),
      ...scatterForest(colliders, {
        fromX: s.fromX,
        toX: s.toX,
        seed: 100 + i,
        density: DENSITY[s.mood] ?? 1,
      }).filter(
        (item) =>
          item.kind !== 'tree' ||
          !overlooks.some(([left, right]) => item.x > left && item.x < right),
      ),
    ])
    .concat(rooftopGarden()),
};
