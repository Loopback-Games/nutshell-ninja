import type { WebGLRenderer } from 'three';
import type { Preset } from './quality';

const WINDOW = 600;

function nearestRank(sorted: number[], pct: number): number {
  const i = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1),
  );
  return sorted[i] ?? 0;
}

/** Nearest-rank percentiles of frame times (ms) and the mean frame rate. */
export function frameStats(samplesMs: number[]): {
  p50: number;
  p95: number;
  p99: number;
  fps: number;
} {
  if (samplesMs.length === 0) return { p50: 0, p95: 0, p99: 0, fps: 0 };
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const mean = sorted.reduce((s, v) => s + v, 0) / sorted.length;
  return {
    p50: nearestRank(sorted, 50),
    p95: nearestRank(sorted, 95),
    p99: nearestRank(sorted, 99),
    fps: mean > 0 ? 1000 / mean : 0,
  };
}

/** The unmasked GPU name, or the masked one when the extension is unavailable. */
export function rendererName(r: WebGLRenderer): string {
  const gl = r.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name: unknown = ext
    ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' ? name : 'unknown';
}

/** `?perf` overlay: GPU, preset and frame-time percentiles over the last 600 frames. */
export class PerfOverlay {
  private readonly el: HTMLElement;
  private readonly samples: number[] = [];
  private frame = 0;

  constructor(
    parent: HTMLElement,
    private readonly gpu: string,
    private preset: Preset,
  ) {
    this.el = document.createElement('pre');
    this.el.className = 'perf';
    this.el.dataset.testid = 'perf';
    parent.append(this.el);
  }

  setPreset(p: Preset): void {
    this.preset = p;
  }

  push(frameMs: number): void {
    this.samples.push(frameMs);
    if (this.samples.length > WINDOW) this.samples.shift();
    if (++this.frame % 30 !== 0) return;
    const s = frameStats(this.samples);
    this.el.textContent = [
      this.gpu,
      `preset ${this.preset}`,
      `fps ${s.fps.toFixed(1)}  p50 ${s.p50.toFixed(1)}  p95 ${s.p95.toFixed(1)}  p99 ${s.p99.toFixed(1)} ms`,
      `frames ${this.samples.length}`,
    ].join('\n');
  }

  stats(): ReturnType<typeof frameStats> {
    return frameStats(this.samples);
  }
}
