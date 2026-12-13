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

  it('the hornet sting is short and soft', async () => {
    const rate = 48000;
    const render = async (name: 'hornetBuzz' | 'crowCaw') => {
      const ctx = new OfflineAudioContext(1, rate, rate);
      new Sfx(ctx, ctx.destination).play(name);
      const out = (await ctx.startRendering()).getChannelData(0);
      let last = 0;
      let peak = 0;
      let energy = 0;
      out.forEach((v, i) => {
        const a = Math.abs(v);
        if (a > 1e-3) last = i;
        peak = Math.max(peak, a);
        energy += v * v;
      });
      return { seconds: last / rate, peak, energy };
    };
    const sting = await render('hornetBuzz');
    const caw = await render('crowCaw');
    expect(sting.seconds, 'length').toBeLessThanOrEqual(0.16);
    // Quieter than the crow's caw, the other enemy call.
    expect(sting.peak, 'peak').toBeLessThan(caw.peak);
    expect(sting.energy, 'energy').toBeLessThan(caw.energy * 0.35);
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
