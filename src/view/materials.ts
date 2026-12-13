import {
  Color,
  Mesh,
  MeshStandardMaterial,
  ShaderChunk,
  type Material,
  type MeshPhysicalMaterial,
  type Object3D,
} from 'three';

/** Only the direct diffuse term is wrapped: specular keeps the true N·L, or its GGX term blows up. */
const DIRECT_DIFFUSE =
  'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const WRAPPED_DIRECT_DIFFUSE = `float wrapNL = max( ( dot( geometryNormal, directLight.direction ) + STYLIZED_WRAP ) / ( 1.0 + STYLIZED_WRAP ), 0.0 );
	reflectedLight.directDiffuse += wrapNL * directLight.color * diffuseBRDF * ( 1.0 - F );`;

export interface StylizedOptions {
  wrap?: number;
  rimColor?: Color;
  rimPower?: number;
  rimStrength?: number;
}

/**
 * Soft "animated film" shading on a standard material: wrapped diffuse (light bleeds past the
 * terminator, like subsurface) and a fresnel rim.
 */
export function applyStylized(
  m: MeshStandardMaterial | MeshPhysicalMaterial,
  o: StylizedOptions = {},
): void {
  // Shared materials (eyes, kit) reach here once per object that uses them; patch once.
  if (m.userData.stylized === true) return;
  m.userData.stylized = true;
  const wrap = o.wrap ?? 0.35;
  const rimColor = o.rimColor ?? new Color('#fff1dc');
  const rimPower = o.rimPower ?? 3;
  const rimStrength = o.rimStrength ?? 0.35;
  if (!ShaderChunk.lights_physical_pars_fragment.includes(DIRECT_DIFFUSE)) {
    throw new Error('applyStylized: three lighting chunk changed; update the wrap patch');
  }
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader = `#define STYLIZED_WRAP ${wrap.toFixed(4)}\n${shader.fragmentShader}`
      .replace(
        '#include <lights_physical_pars_fragment>',
        ShaderChunk.lights_physical_pars_fragment.replace(
          DIRECT_DIFFUSE,
          WRAPPED_DIRECT_DIFFUSE,
        ),
      )
      .replace(
        'void main() {',
        `uniform vec3 uRimColor;
uniform float uRimPower;
uniform float uRimStrength;
void main() {`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  float rimNV = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
  outgoingLight += uRimColor * uRimStrength * pow( rimNV, uRimPower );
}
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `stylized:${wrap.toFixed(4)}`;
  m.needsUpdate = true;
}

/** Applies `applyStylized` to every standard or physical material under `root`, once each. */
export function stylizeTree(root: Object3D, o: StylizedOptions = {}): void {
  const seen = new Set<Material>();
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const mats: Material[] = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (m instanceof MeshStandardMaterial) applyStylized(m, o);
    }
  });
}
