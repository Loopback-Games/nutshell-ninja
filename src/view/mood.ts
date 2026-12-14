import type { LevelDef, SectionMood } from '../sim/level';

/** How a section looks: light, fog, exposure and ambient motes. Colors are 0xRRGGBB. */
export interface Mood {
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimIntensity: number;
  /** God-ray opacity multiplier. */
  rays: number;
  exposure: number;
  /** Share of each ambient particle pool that is visible, 0–1. */
  leaves: number;
  pollen: number;
  fireflies: number;
}

export const MOODS: Record<SectionMood, Mood> = {
  // The streets move from afternoon to moonlight. Amber lanterns take over at dusk.
  shops: {
    fog: 0xf5c5ac,
    fogDensity: 0.009,
    hemiSky: 0xb6dcff,
    hemiGround: 0xad6860,
    hemiIntensity: 1.24,
    keyColor: 0xffda9e,
    keyIntensity: 2.9,
    rimIntensity: 1.8,
    rays: 0.38,
    exposure: 1.1,
    leaves: 0,
    pollen: 0.45,
    fireflies: 0,
  },
  canal: {
    fog: 0xb2cde6,
    fogDensity: 0.012,
    hemiSky: 0xafdaff,
    hemiGround: 0x4f9aaf,
    hemiIntensity: 1.12,
    keyColor: 0xffdeb2,
    keyIntensity: 2.8,
    rimIntensity: 1.8,
    rays: 0.55,
    exposure: 1.09,
    leaves: 0,
    pollen: 0.25,
    fireflies: 0.1,
  },
  roofs: {
    fog: 0xff996c,
    fogDensity: 0.012,
    hemiSky: 0xb8b2ff,
    hemiGround: 0xb65860,
    hemiIntensity: 1.12,
    keyColor: 0xffb166,
    keyIntensity: 3.12,
    rimIntensity: 2.15,
    rays: 0.35,
    exposure: 1.11,
    leaves: 0,
    pollen: 0.28,
    fireflies: 0.15,
  },
  market: {
    fog: 0x6452ad,
    fogDensity: 0.012,
    hemiSky: 0x888dff,
    hemiGround: 0xff8659,
    hemiIntensity: 1.12,
    keyColor: 0xffae68,
    keyIntensity: 2.25,
    rimIntensity: 2.55,
    rays: 0,
    exposure: 1.05,
    leaves: 0,
    pollen: 0,
    fireflies: 0.88,
  },
  courtyard: {
    fog: 0x3d4c99,
    fogDensity: 0.012,
    hemiSky: 0xaebdff,
    hemiGround: 0xd45387,
    hemiIntensity: 0.88,
    keyColor: 0xffbb87,
    keyIntensity: 1.94,
    rimIntensity: 3.1,
    rays: 0,
    exposure: 1.04,
    leaves: 0,
    pollen: 0.08,
    fireflies: 0.68,
  },
  // Bright, open, flowery morning.
  meadow: {
    fog: 0xd6ead8,
    fogDensity: 0.01,
    hemiSky: 0xa6d2ff,
    hemiGround: 0x6a5a36,
    hemiIntensity: 0.95,
    keyColor: 0xffdcae,
    keyIntensity: 2.8,
    rimIntensity: 1.4,
    rays: 0.7,
    exposure: 1.12,
    leaves: 0.5,
    pollen: 1,
    fireflies: 0,
  },
  // Dim and close under the roots; fireflies and glowing mushrooms carry the light.
  roots: {
    fog: 0x234583,
    fogDensity: 0.028,
    hemiSky: 0x73bcff,
    hemiGround: 0x504479,
    hemiIntensity: 0.98,
    keyColor: 0x98deff,
    keyIntensity: 1.2,
    rimIntensity: 1.0,
    rays: 0.25,
    exposure: 1.02,
    leaves: 0.15,
    pollen: 0.3,
    fireflies: 1,
  },
  // High in the trees: shafts of light through the leaves.
  canopy: {
    fog: 0xc8e0c8,
    fogDensity: 0.013,
    hemiSky: 0x9cc8ff,
    hemiGround: 0x4a5a32,
    hemiIntensity: 0.85,
    keyColor: 0xffe0a8,
    keyIntensity: 2.7,
    rimIntensity: 1.6,
    rays: 1.7,
    exposure: 1.1,
    leaves: 1,
    pollen: 0.7,
    fireflies: 0,
  },
  // Cool and airy over the water.
  creek: {
    fog: 0xc6e2e6,
    fogDensity: 0.012,
    hemiSky: 0xa8d8ff,
    hemiGround: 0x4a5a48,
    hemiIntensity: 1.0,
    keyColor: 0xffe4bc,
    keyIntensity: 2.5,
    rimIntensity: 1.6,
    rays: 0.8,
    exposure: 1.1,
    leaves: 0.5,
    pollen: 0.6,
    fireflies: 0.2,
  },
  // Late afternoon: warmer, denser, busier.
  gauntlet: {
    fog: 0xd4a692,
    fogDensity: 0.014,
    hemiSky: 0x9cb8e8,
    hemiGround: 0x5a4430,
    hemiIntensity: 0.85,
    keyColor: 0xffc488,
    keyIntensity: 2.6,
    rimIntensity: 1.5,
    rays: 0.9,
    exposure: 1.08,
    leaves: 1,
    pollen: 0.5,
    fireflies: 0,
  },
  // A dusky bramble clearing with a hard rim.
  boss: {
    fog: 0x865d84,
    fogDensity: 0.016,
    hemiSky: 0x8d9ad0,
    hemiGround: 0x4a2e2a,
    hemiIntensity: 0.75,
    keyColor: 0xffa86a,
    keyIntensity: 2.4,
    rimIntensity: 1.9,
    rays: 0.5,
    exposure: 1.05,
    leaves: 0.8,
    pollen: 0.2,
    fireflies: 0.5,
  },
};

/** Width of the cross-fade centered on each section boundary, in world units. */
export const MOOD_BLEND = 12;

const COLOR_KEYS = new Set<keyof Mood>(['fog', 'hemiSky', 'hemiGround', 'keyColor']);

function lerpColor(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (a >> shift) & 255;
    const cb = (b >> shift) & 255;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return out;
}

function lerpMood(a: Mood, b: Mood, t: number): Mood {
  const out = { ...a };
  for (const k of Object.keys(a) as Array<keyof Mood>) {
    out[k] = COLOR_KEYS.has(k) ? lerpColor(a[k], b[k], t) : a[k] + (b[k] - a[k]) * t;
  }
  return out;
}

/** The mood at x: the section's own, cross-faded with its neighbor near a boundary. */
export function moodAt(sections: LevelDef['sections'], x: number): Mood {
  const sorted = [...sections].sort((a, b) => a.fromX - b.fromX);
  const first = sorted[0];
  if (!first) return MOODS.meadow;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (!a || !b) continue;
    const t = (x - (b.fromX - MOOD_BLEND / 2)) / MOOD_BLEND;
    if (t <= 0) return MOODS[a.mood];
    if (t < 1) return lerpMood(MOODS[a.mood], MOODS[b.mood], t * t * (3 - 2 * t));
  }
  return MOODS[sorted[sorted.length - 1]?.mood ?? first.mood];
}
