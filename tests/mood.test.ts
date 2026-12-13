import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../src/sim/level';
import { MOOD_BLEND, MOODS, moodAt } from '../src/view/mood';

const sections: LevelDef['sections'] = [
  { id: 'a', fromX: 0, toX: 60, mood: 'meadow' },
  { id: 'b', fromX: 60, toX: 130, mood: 'roots' },
];

describe('moodAt', () => {
  it('is the section mood away from any boundary', () => {
    expect(moodAt(sections, 30)).toEqual(MOODS.meadow);
    expect(moodAt(sections, 95)).toEqual(MOODS.roots);
  });

  it('blends halfway at a boundary', () => {
    const m = moodAt(sections, 60);
    expect(m.keyIntensity).toBeCloseTo(
      (MOODS.meadow.keyIntensity + MOODS.roots.keyIntensity) / 2,
    );
    expect(m.fireflies).toBeCloseTo((MOODS.meadow.fireflies + MOODS.roots.fireflies) / 2);
    // Colors blend per channel.
    const half = (a: number, b: number, shift: number) =>
      Math.round((((a >> shift) & 255) + ((b >> shift) & 255)) / 2);
    expect((m.fog >> 16) & 255).toBeCloseTo(half(MOODS.meadow.fog, MOODS.roots.fog, 16), -0.5);
  });

  it('finishes the blend MOOD_BLEND / 2 past the boundary', () => {
    expect(moodAt(sections, 60 + MOOD_BLEND / 2)).toEqual(MOODS.roots);
    expect(moodAt(sections, 60 - MOOD_BLEND / 2)).toEqual(MOODS.meadow);
  });

  it('clamps beyond the level', () => {
    expect(moodAt(sections, -50)).toEqual(MOODS.meadow);
    expect(moodAt(sections, 500)).toEqual(MOODS.roots);
  });

  it('roots are darker than the meadow and glow with fireflies', () => {
    expect(MOODS.roots.keyIntensity).toBeLessThan(MOODS.meadow.keyIntensity);
    expect(MOODS.roots.fireflies).toBeGreaterThan(MOODS.meadow.fireflies);
    expect(MOODS.canopy.rays).toBeGreaterThan(MOODS.meadow.rays);
  });
});
