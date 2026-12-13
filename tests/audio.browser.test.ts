import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_SFX, Sfx } from '../src/audio/sfx';
import { Music, CROSSFADE_S } from '../src/audio/music';
import { Rng } from '../src/sim/rng';

async function running(): Promise<AudioContext> {
  const ctx = new AudioContext();
  await ctx.resume();
  for (let i = 0; i < 40 && ctx.state !== 'running'; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  return ctx;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('audio', () => {
  it('sfx plays all names without throwing', async () => {
    const ctx = await running();
    expect(ctx.state).toBe('running');
    const sfx = new Sfx(ctx, ctx.destination);
    for (const name of ALL_SFX) {
      expect(() => sfx.play(name, { pan: -0.5, gain: 0.8, pitch: 1.2 }), name).not.toThrow();
    }
    expect(sfx.voices).toBeGreaterThan(0);
    await ctx.close();
  });

  it('music mode switch crossfades', async () => {
    const ctx = await running();
    const ramps: Array<{ value: number; end: number }> = [];
    const orig = AudioParam.prototype.linearRampToValueAtTime;
    vi.spyOn(AudioParam.prototype, 'linearRampToValueAtTime').mockImplementation(function (
      this: AudioParam,
      value: number,
      end: number,
    ) {
      ramps.push({ value, end });
      return orig.call(this, value, end);
    });
    const music = new Music(ctx, ctx.destination, new Rng(3));
    music.setMode('explore');
    music.update();
    ramps.length = 0;
    const now = ctx.currentTime;
    music.setMode('combat');
    music.update();
    // The old mode fades out and the new one in, both over the crossfade.
    const fadeOut = ramps.find((r) => r.value === 0);
    const fadeIn = ramps.find((r) => r.value === 1);
    expect(fadeOut?.end).toBeCloseTo(now + CROSSFADE_S, 1);
    expect(fadeIn?.end).toBeCloseTo(now + CROSSFADE_S, 1);
    expect(CROSSFADE_S).toBe(2);
    // Switching to the mode already playing schedules nothing new.
    ramps.length = 0;
    music.setMode('combat');
    expect(ramps).toEqual([]);
    expect(music.scheduledNotes).toBeGreaterThan(0);
    await ctx.close();
  });
});
