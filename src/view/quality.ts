export type Preset = 'high' | 'medium' | 'low';

export interface QualitySettings {
  renderScale: number;
  shadowMapSize: number;
  gtao: 'full' | 'half' | 'off';
  bloom: 'full' | 'half' | 'off';
  particleMul: number;
  outlines: boolean;
  /** Keep ambient occlusion through the boss fight; off fades it out while the arena is locked. */
  bossAo: boolean;
}

export const QUALITY: Record<Preset, QualitySettings> = {
  high: {
    renderScale: 1,
    shadowMapSize: 2048,
    gtao: 'full',
    bloom: 'full',
    particleMul: 1,
    outlines: true,
    bossAo: true,
  },
  medium: {
    renderScale: 0.75,
    shadowMapSize: 1024,
    gtao: 'half',
    bloom: 'half',
    particleMul: 0.6,
    outlines: true,
    bossAo: false,
  },
  low: {
    renderScale: 0.6,
    shadowMapSize: 1024,
    gtao: 'off',
    bloom: 'off',
    particleMul: 0.3,
    outlines: false,
    bossAo: false,
  },
};

/** A default preset from the GPU name; software or unknown renderers get `low`. */
export function presetForRenderer(rendererString: string): Preset {
  if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) return 'low';
  if (/NVIDIA|Radeon RX|Apple M/.test(rendererString)) return 'high';
  if (/Intel|Iris|UHD/.test(rendererString)) return 'medium';
  return 'low';
}

export function isPreset(v: unknown): v is Preset {
  return v === 'high' || v === 'medium' || v === 'low';
}
