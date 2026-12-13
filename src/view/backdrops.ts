import {
  ClampToEdgeWrapping,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type PerspectiveCamera,
  type Texture,
} from 'three';
import { FX_LAYER } from './post';

export type BackdropLayer = 'sky' | 'far' | 'mid' | 'near';

interface LayerSpec {
  name: BackdropLayer;
  z: number;
  /** 0 = pinned to the camera (infinitely far), 1 = moves with the world. */
  parallax: number;
  /** Layer height as a fraction of the visible height at its depth. */
  heightFrac: number;
  /** Bottom edge, as a fraction of the visible height below the camera's eye line. */
  bottomFrac: number;
  fog: boolean;
}

export const LAYERS: readonly LayerSpec[] = [
  { name: 'sky', z: -80, parallax: 0.02, heightFrac: 1.3, bottomFrac: 0.65, fog: false },
  { name: 'far', z: -55, parallax: 0.1, heightFrac: 0.62, bottomFrac: 0.3, fog: true },
  { name: 'mid', z: -35, parallax: 0.25, heightFrac: 0.85, bottomFrac: 0.42, fog: true },
  { name: 'near', z: -18, parallax: 0.5, heightFrac: 0.75, bottomFrac: 0.62, fog: true },
];

/**
 * Painted layers behind the play lane. Each plane stays centered on the camera and scrolls its
 * texture by `parallax` of the camera's travel, so the layers tile forever and move at their own
 * depth's pace.
 */
export class Backdrops {
  readonly root = new Group();
  private readonly layers: Array<{
    spec: LayerSpec;
    mesh: Mesh;
    tex: Texture;
    aspect: number;
  }> = [];

  constructor(tex: Record<BackdropLayer, Texture>) {
    this.root.name = 'backdrops';
    const geo = new PlaneGeometry(1, 1);
    LAYERS.forEach((spec, i) => {
      const t = tex[spec.name];
      t.colorSpace = SRGBColorSpace;
      t.wrapS = RepeatWrapping;
      t.wrapT = ClampToEdgeWrapping;
      const img = t.image as { width?: number; height?: number } | undefined;
      const aspect = img?.width && img.height ? img.width / img.height : 3;
      const mat = new MeshBasicMaterial({
        map: t,
        transparent: spec.name !== 'sky',
        depthWrite: false,
        fog: spec.fog,
      });
      // Painted layers already contain aerial perspective. Use a shorter fog path
      // so the distant tree line retains the painting's internal detail.
      if (spec.fog)
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace(
            '#include <fog_vertex>',
            `
          #include <fog_vertex>
          #ifdef USE_FOG
            vFogDepth *= 0.46;
          #endif
        `,
          );
        };
      const mesh = new Mesh(geo, mat);
      mesh.layers.set(FX_LAYER);
      mesh.renderOrder = -10 + i;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.layers.push({ spec, mesh, tex: t, aspect });
    });
  }

  update(cam: PerspectiveCamera): void {
    const tanHalf = Math.tan(((cam.fov / 2) * Math.PI) / 180);
    for (const { spec, mesh, tex, aspect } of this.layers) {
      const dist = cam.position.z - spec.z;
      const visH = 2 * dist * tanHalf;
      const visW = visH * cam.aspect;
      const h = visH * spec.heightFrac;
      const w = visW * 1.25;
      const tileW = h * aspect;
      mesh.scale.set(w, h, 1);
      const eye = cam.position.y;
      // Vertical: far layers ride with the camera; near ones lag a little.
      const y = eye * (1 - spec.parallax * 0.5) - visH * spec.bottomFrac + h / 2;
      mesh.position.set(cam.position.x, y, spec.z);
      tex.repeat.set(w / tileW, 1);
      tex.offset.x = ((cam.position.x * spec.parallax) / tileW - w / tileW / 2) % 1;
    }
  }
}
