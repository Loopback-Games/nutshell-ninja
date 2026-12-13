import { Color, DirectionalLight, FogExp2, HemisphereLight, type Scene } from 'three';
import type { QualitySettings } from './quality';

const SHADOW_HALF = 12;
const FOG_COLOR = '#cfe3d8';

export interface Lighting {
  key: DirectionalLight;
  rim: DirectionalLight;
  hemi: HemisphereLight;
  /** Centers the key light's shadow frustum on the camera target, snapped to shadow texels. */
  follow(x: number, y: number): void;
}

/** Warm key with a fitted soft shadow, cool sky fill, cool back rim and depth fog. */
export function createLighting(scene: Scene, q: QualitySettings): Lighting {
  scene.fog = new FogExp2(FOG_COLOR, 0.012);
  scene.background = new Color(FOG_COLOR);

  const hemi = new HemisphereLight('#9cc8ff', '#5a4a32', 0.9);
  const key = new DirectionalLight('#ffd9a8', 2.6);
  const keyDir = { x: -6, y: 12, z: 8 };
  key.castShadow = true;
  key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
  Object.assign(key.shadow.camera, {
    left: -SHADOW_HALF,
    right: SHADOW_HALF,
    top: SHADOW_HALF,
    bottom: -SHADOW_HALF,
    near: 0.5,
    far: 60,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;

  const rim = new DirectionalLight('#bfe3ff', 1.4);
  rim.position.set(-4, 5, -10);

  scene.add(hemi, key, key.target, rim, rim.target);

  const texel = (SHADOW_HALF * 2) / q.shadowMapSize;
  return {
    key,
    rim,
    hemi,
    follow(x: number, y: number) {
      // The light looks along a fixed direction; snapping its target to texel steps in the
      // plane of motion keeps shadow edges from shimmering as the camera scrolls.
      const sx = Math.round(x / texel) * texel;
      const sy = Math.round(y / texel) * texel;
      key.target.position.set(sx, sy, 0);
      key.position.set(sx + keyDir.x, sy + keyDir.y, keyDir.z);
      rim.target.position.set(x, y, 0);
      rim.position.set(x - 4, y + 5, -10);
    },
  };
}
