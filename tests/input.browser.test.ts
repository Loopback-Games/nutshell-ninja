import { describe, expect, it } from 'vitest';
import { ACTION_BIT } from '../src/sim/input';
import { InputSampler } from '../src/input/sampler';

type PadStub = {
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
  mapping: string;
};

function pad(pressed: number[] = [], axes: number[] = [0, 0, 0, 0]): PadStub {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: pressed.includes(i) ? 1 : 0,
  }));
  return { buttons, axes, mapping: 'standard' };
}

function key(type: 'keydown' | 'keyup', code: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { code }));
}

function sampler(pads: () => (PadStub | null)[] = () => []): InputSampler {
  return new InputSampler(window, pads as unknown as () => readonly (Gamepad | null)[]);
}

describe('InputSampler', () => {
  it('keydown Space sets pressed jump once', () => {
    const s = sampler();
    key('keydown', 'Space');
    expect(s.sample().pressed & ACTION_BIT.jump).toBeTruthy();
    expect(s.sample().pressed & ACTION_BIT.jump).toBe(0);
    key('keyup', 'Space');
    expect(s.sample().released & ACTION_BIT.jump).toBeTruthy();
    s.dispose();
  });

  it('two pads merge', () => {
    const s = sampler(() => [pad([0]), pad([2])]);
    const f = s.sample();
    expect(f.held & (ACTION_BIT.jump | ACTION_BIT.light)).toBe(
      ACTION_BIT.jump | ACTION_BIT.light,
    );
    expect(s.lastDevice).toBe('gamepad');
    s.dispose();
  });

  it('pad unplugged mid-hold releases', () => {
    let pads: (PadStub | null)[] = [pad([0])];
    const s = sampler(() => pads);
    s.sample();
    pads = [null];
    expect(s.sample().released & ACTION_BIT.jump).toBeTruthy();
    s.dispose();
  });

  it('stick drives axis and directions', () => {
    const s = sampler(() => [pad([], [0.8, 0.9, 0, 0])]);
    const f = s.sample();
    // Rescaled past the 0.25 dead zone: (0.8 - 0.25) / 0.75.
    expect(f.axisX).toBeCloseTo(0.55 / 0.75, 1);
    expect(f.held & ACTION_BIT.right).toBeTruthy();
    expect(f.held & ACTION_BIT.down).toBeTruthy();
    s.dispose();
  });

  it('rebaseline suppresses press', () => {
    const s = sampler();
    key('keydown', 'KeyJ');
    s.rebaseline();
    const f = s.sample();
    expect(f.pressed).toBe(0);
    expect(f.held & ACTION_BIT.light).toBeTruthy();
    key('keyup', 'KeyJ');
    s.dispose();
  });

  it('blur clears keys', () => {
    const s = sampler();
    key('keydown', 'KeyD');
    s.sample();
    window.dispatchEvent(new Event('blur'));
    expect(s.sample().released & ACTION_BIT.right).toBeTruthy();
    s.dispose();
  });
});
