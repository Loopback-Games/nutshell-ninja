import { PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';

/** The WebGL renderer with the project's color pipeline. The look pass extends this. */
export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const r = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.outputColorSpace = SRGBColorSpace;
  r.shadowMap.enabled = true;
  r.shadowMap.type = PCFShadowMap;
  return r;
}
