import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  SkinnedMesh,
  Vector3,
  type Object3D,
} from 'three';
import { FX_LAYER } from './post';

/**
 * Inverted-hull outline: a back-face-only copy sharing the geometry (and skeleton), pushed out
 * along its normals by `thickness` world units. A plain mesh gets it as a child; a skinned mesh
 * as a sibling bound to the same skeleton. Hulls sit on FX_LAYER: ambient occlusion would only
 * re-skin them for nothing and fatten the occluded silhouette.
 */
export function addOutline(
  mesh: Mesh | SkinnedMesh,
  thickness = 0.012,
  color = 0x2a1a12,
): Object3D {
  mesh.updateWorldMatrix(true, false);
  const scale = mesh.getWorldScale(new Vector3()).x || 1;
  const mat = new MeshBasicMaterial({ color: new Color(color), side: BackSide });
  const objectThickness = thickness / scale;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = { value: objectThickness };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uOutline;\nvoid main() {')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifndef USE_SKINNING
  vec3 outlineNormal = vec3( normal );
#endif`,
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
#ifdef USE_SKINNING
  transformed += normalize( objectNormal ) * uOutline;
#else
  transformed += normalize( outlineNormal ) * uOutline;
#endif`,
      );
  };
  mat.customProgramCacheKey = () => 'outline';

  if (mesh instanceof SkinnedMesh) {
    const o = new SkinnedMesh(mesh.geometry, mat);
    o.name = `${mesh.name}_outline`;
    o.bindMode = mesh.bindMode;
    o.bind(mesh.skeleton, mesh.bindMatrix);
    o.position.copy(mesh.position);
    o.quaternion.copy(mesh.quaternion);
    o.scale.copy(mesh.scale);
    o.frustumCulled = mesh.frustumCulled;
    o.castShadow = false;
    o.receiveShadow = false;
    o.layers.set(FX_LAYER);
    (mesh.parent ?? mesh).add(o);
    return o;
  }
  const o = new Mesh(mesh.geometry, mat);
  o.name = `${mesh.name}_outline`;
  o.castShadow = false;
  o.layers.set(FX_LAYER);
  mesh.add(o);
  return o;
}
