import {
  HalfFloatType,
  NoToneMapping,
  RawShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualitySettings } from './quality';

/** The look of the final grade; tuned against screenshots. */
export const GRADE = {
  exposure: 1.1,
  lift: new Vector3(0.004, 0.0, 0.01),
  gamma: new Vector3(1.0, 1.0, 1.0),
  gain: new Vector3(1.06, 1.0, 0.94),
  saturation: 1.25,
  shadowTint: new Vector3(0.9, 0.96, 1.1),
  highlightTint: new Vector3(1.08, 1.0, 0.9),
  splitStrength: 0.6,
  vignette: 0.18,
};

const gradeVertex = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const gradeFragment = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform float uSaturation;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uSplit;
uniform float uVignette;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
varying vec2 vUv;
void main() {
  vec4 src = texture2D( tDiffuse, vUv );
  vec3 c = max( src.rgb, 0.0 );
  // Lift / gamma / gain (CDL-style; HDR-safe).
  c = pow( max( c * uGain + uLift, 0.0 ), 1.0 / uGamma );
  // Saturation around Rec.709 luma.
  float luma = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( vec3( luma ), c, uSaturation );
  // Split tone: cool shadows, warm highlights.
  float t = smoothstep( 0.0, 1.0, luma / ( luma + 0.6 ) );
  c *= mix( vec3( 1.0 ), mix( uShadowTint, uHighlightTint, t ), uSplit );
  // Vignette.
  vec2 d = ( vUv - 0.5 ) * vec2( 1.0, 0.8 );
  c *= 1.0 - uVignette * smoothstep( 0.2, 0.75, length( d ) * 1.6 );
  c = AgXToneMapping( c );
  gl_FragColor = sRGBTransferOETF( vec4( c, src.a ) );
}`;

/**
 * Layer for sprites, other see-through effects and outline hulls. The main camera draws it;
 * the ambient occlusion pass does not, or it would shade each sprite's quad as a solid card.
 */
export const FX_LAYER = 1;

const AO_BLEND = 0.8;

/** RenderPass → GTAO → bloom → grade + AgX + sRGB, at the preset's render scale. */
export class PostStack {
  readonly composer: EffectComposer;
  private readonly gtao: GTAOPass | null = null;
  private readonly bloom: UnrealBloomPass | null = null;
  private readonly grade: ShaderPass;
  /** Follows the main camera every frame, minus FX_LAYER; GTAO renders through it. */
  readonly aoCamera: Camera | null = null;
  private last = { w: -1, h: -1, dpr: -1 };
  /**
   * The scene target, multisampled when outlines are on. The composer's other target is
   * single-sampled: the full-screen passes after the scene gain nothing from MSAA, and
   * each write into a multisampled target costs a resolve (~0.7 ms on an Intel UHD 730).
   */
  private readonly sceneTarget: WebGLRenderTarget;

  constructor(
    private readonly r: WebGLRenderer,
    scene: Scene,
    private readonly cam: Camera,
    private readonly q: QualitySettings,
  ) {
    cam.layers.enable(FX_LAYER);
    r.toneMapping = NoToneMapping;
    // Shadows are drawn once per frame in render(); left on auto, three.js would redraw
    // them for every renderer.render call, and the GTAO normal prepass is a second one.
    r.shadowMap.autoUpdate = false;
    this.composer = new EffectComposer(r, new WebGLRenderTarget(1, 1, { type: HalfFloatType }));
    // RenderPass draws into readBuffer, which starts as renderTarget2.
    this.composer.renderTarget2.dispose();
    this.sceneTarget = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      samples: q.outlines ? 4 : 0,
    });
    this.composer.renderTarget2 = this.sceneTarget;
    this.composer.readBuffer = this.sceneTarget;
    this.composer.addPass(new RenderPass(scene, cam));
    if (q.gtao !== 'off') {
      const ao = cam.clone();
      ao.layers.disable(FX_LAYER);
      this.aoCamera = ao;
      const gtao = new GTAOPass(scene, ao, 1, 1);
      gtao.blendIntensity = AO_BLEND;
      gtao.updateGtaoMaterial({ radius: 0.35, distanceFallOff: 1, thickness: 1 });
      this.gtao = gtao;
      this.composer.addPass(gtao);
    }
    if (q.bloom !== 'off') {
      this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.35, 0.4, 0.9);
      this.composer.addPass(this.bloom);
    }
    const material = new RawShaderMaterial({
      name: 'GradeOutput',
      uniforms: {
        tDiffuse: { value: null },
        toneMappingExposure: { value: GRADE.exposure },
        uLift: { value: GRADE.lift },
        uGamma: { value: GRADE.gamma },
        uGain: { value: GRADE.gain },
        uSaturation: { value: GRADE.saturation },
        uShadowTint: { value: GRADE.shadowTint },
        uHighlightTint: { value: GRADE.highlightTint },
        uSplit: { value: GRADE.splitStrength },
        uVignette: { value: GRADE.vignette },
      },
      vertexShader: gradeVertex,
      fragmentShader: gradeFragment,
    });
    this.grade = new ShaderPass(material);
    this.composer.addPass(this.grade);
  }

  /** Idempotent: the same size twice does nothing, so scales never compound. */
  /** The grade's exposure, for per-section moods. */
  setExposure(v: number): void {
    const u = this.grade.material.uniforms.toneMappingExposure;
    if (u) u.value = v;
  }

  setSize(cssW: number, cssH: number, dpr: number): void {
    if (this.last.w === cssW && this.last.h === cssH && this.last.dpr === dpr) return;
    this.last = { w: cssW, h: cssH, dpr };
    const ratio = dpr * this.q.renderScale;
    this.r.setPixelRatio(ratio);
    this.r.setSize(cssW, cssH, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(cssW, cssH);
    const { width, height } = this.targetSize();
    if (this.gtao && this.q.gtao === 'half') {
      this.gtao.setSize(
        Math.max(1, Math.floor(width / 2)),
        Math.max(1, Math.floor(height / 2)),
      );
    }
    if (this.bloom && this.q.bloom === 'half') {
      this.bloom.setSize(
        Math.max(1, Math.floor(width / 2)),
        Math.max(1, Math.floor(height / 2)),
      );
    }
  }

  targetSize(): { width: number; height: number } {
    return {
      width: this.composer.renderTarget1.width,
      height: this.composer.renderTarget1.height,
    };
  }

  /** Whether the ambient occlusion pass runs this frame. */
  get aoActive(): boolean {
    return this.gtao?.enabled ?? false;
  }

  /** Fades ambient occlusion in (1) or out (0); at 0 the pass is skipped and costs nothing. */
  setAoWeight(w: number): void {
    if (!this.gtao) return;
    this.gtao.blendIntensity = AO_BLEND * w;
    this.gtao.enabled = w > 0;
  }

  render(): void {
    const ao = this.aoCamera;
    if (ao) {
      ao.copy(this.cam, false);
      ao.layers.disable(FX_LAYER);
    }
    this.r.shadowMap.needsUpdate = true;
    this.composer.render();
    // An odd number of swaps (GTAO faded out) leaves the single-sampled target as the
    // scene target for the next frame; swap back so the scene keeps its multisampling.
    if (this.composer.readBuffer !== this.sceneTarget) this.composer.swapBuffers();
  }

  dispose(): void {
    this.gtao?.dispose();
    this.bloom?.dispose();
    this.grade.dispose();
    this.composer.dispose();
  }
}
