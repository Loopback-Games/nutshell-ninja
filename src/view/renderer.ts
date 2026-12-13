import { NoToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';

/**
 * The WebGL renderer with the project's color pipeline. Antialiasing and tone mapping belong to
 * the post stack (MSAA render target, AgX in the final grade pass).
 */
export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const r = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = NoToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = PCFShadowMap;
  return r;
}
