import { describe, expect, it } from 'vitest';
import { frameStats } from '../src/view/perf';
import { presetForRenderer, QUALITY } from '../src/view/quality';

describe('presetForRenderer', () => {
  const cases: Array<[string, string]> = [
    [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'high',
    ],
    ['ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11)', 'high'],
    ['Apple M2', 'high'],
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 730 (ADL-S GT1), OpenGL 4.6)', 'medium'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 'medium'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'low'],
    ['llvmpipe (LLVM 17.0.6, 256 bits)', 'low'],
    ['Some Unknown GPU', 'low'],
    ['', 'low'],
  ];
  for (const [name, preset] of cases) {
    it(`${name || '(empty)'} → ${preset}`, () => expect(presetForRenderer(name)).toBe(preset));
  }

  it('presets match the table', () => {
    expect(QUALITY.high).toEqual({
      renderScale: 1,
      shadowMapSize: 2048,
      gtao: 'full',
      bloom: 'full',
      particleMul: 1,
      outlines: true,
      bossAo: true,
    });
    expect(QUALITY.medium).toEqual({
      renderScale: 0.75,
      shadowMapSize: 1024,
      gtao: 'half',
      bloom: 'half',
      particleMul: 0.6,
      outlines: true,
      bossAo: false,
    });
    expect(QUALITY.low).toEqual({
      renderScale: 0.6,
      shadowMapSize: 1024,
      gtao: 'off',
      bloom: 'off',
      particleMul: 0.3,
      outlines: false,
      bossAo: false,
    });
  });
});

describe('frameStats', () => {
  it('frameStats percentiles', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1).reverse();
    const s = frameStats(samples);
    expect(s.p50).toBe(50);
    expect(s.p95).toBe(95);
    expect(s.p99).toBe(99);
    expect(s.fps).toBeCloseTo(1000 / 50.5, 6);
  });

  it('handles a constant frame time and no samples', () => {
    expect(frameStats([16, 16, 16])).toEqual({ p50: 16, p95: 16, p99: 16, fps: 62.5 });
    expect(frameStats([])).toEqual({ p50: 0, p95: 0, p99: 0, fps: 0 });
  });
});
