import {
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type PerspectiveCamera,
  type Texture,
} from 'three';
import type { LevelDef, SectionMood } from '../sim/level';
import { MOOD_BLEND } from './mood';
import { FX_LAYER } from './post';

type Atlas = 'valleys' | 'heights' | 'shops' | 'canal' | 'roofs' | 'market' | 'courtyard';
type Section = LevelDef['sections'][number];

// Rows are numbered from the bottom to match texture coordinates.
const ART: Record<SectionMood, [key: Atlas, row: number, rows: number]> = {
  meadow: ['valleys', 2, 3],
  roots: ['heights', 2, 3],
  canopy: ['heights', 1, 3],
  creek: ['valleys', 1, 3],
  gauntlet: ['heights', 0, 3],
  boss: ['valleys', 0, 3],
  shops: ['shops', 0, 1],
  canal: ['canal', 0, 1],
  roofs: ['roofs', 0, 1],
  market: ['market', 0, 1],
  courtyard: ['courtyard', 0, 1],
};

/** Crop a panorama to cover the screen. Keep a gutter inside its row even at the
 * top of a jump so mip filtering cannot bleed in the neighboring landscape. */
export function panoramaWindow(section: Section, cam: PerspectiveCamera, aspect: number) {
  const progress = MathUtils.clamp(
    (cam.position.x - section.fromX) / (section.toX - section.fromX),
    0,
    1,
  );
  const w = Math.min(0.99, (0.92 * cam.aspect) / aspect);
  const h = (w * aspect) / cam.aspect;
  const x =
    (1 - w) * (section.mood === 'courtyard' ? 0.45 + 0.48 * progress : 0.18 + 0.64 * progress);
  const y =
    (1 - h) *
    (section.mood === 'courtyard'
      ? 0.9
      : 0.33 + 0.42 * MathUtils.clamp(cam.position.y / 18, 0, 1));
  return { x, y, w, h };
}

/** Distant vistas slide more slowly than the modeled forest. Draw the incoming
 * view over the previous one with the same blend interval as the scene lighting. */
export class Backdrops {
  readonly root = new Group();
  private readonly views;

  constructor(atlases: Partial<Record<Atlas, Texture>>, sections: LevelDef['sections']) {
    this.root.name = 'backdrops';
    const geo = new PlaneGeometry(1, 1);
    this.views = [...sections]
      .sort((a, b) => a.fromX - b.fromX)
      .map((section, i) => {
        const [key, row, rows] = ART[section.mood];
        const map = atlases[key]?.clone();
        if (!map) throw new Error(`Missing panorama for ${section.mood}`);
        map.colorSpace = SRGBColorSpace;
        const img = map.image as { width: number; height: number };
        const mat = new MeshBasicMaterial({
          map,
          fog: false,
          transparent: true,
          depthWrite: false,
        });
        // Give the distant facades a little atmospheric perspective behind the actors.
        if (rows === 1) mat.defines = { LANE_PANORAMA: 1 };
        // A soft edge moves across the vista as we walk between sections.
        // Only a narrow strip mixes two landscapes at once.
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying float panoramaX;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `
          #include <begin_vertex>
          panoramaX = uv.x;
        `,
            );
          shader.fragmentShader =
            'varying float panoramaX;\n' +
            shader.fragmentShader.replace(
              '#include <map_fragment>',
              `
          #include <map_fragment>
          #ifdef LANE_PANORAMA
            float haze=1.0-smoothstep(0.24,0.85,vMapUv.y);
            vec3 farColor=texture2D(map,vMapUv,0.95*haze).rgb;
            diffuseColor.rgb=mix(farColor,vec3(0.15,0.155,0.235),0.21*haze);
          #endif
          diffuseColor.a = smoothstep(1.0, 1.35, panoramaX + opacity * 1.35);
        `,
            );
        };
        const mesh = new Mesh(geo, mat);
        mesh.layers.set(FX_LAYER);
        mesh.renderOrder = i - sections.length - 10;
        mesh.frustumCulled = false;
        this.root.add(mesh);
        return { section, row, rows, map, aspect: (rows * img.width) / img.height, mesh };
      });
  }

  /** The creek shader samples the same panorama and follows its UV transform. */
  get creekVista(): Texture | undefined {
    return this.views.find((v) => v.section.mood === 'creek' || v.section.mood === 'canal')
      ?.map;
  }

  update(cam: PerspectiveCamera): void {
    const distance = cam.position.z + 50;
    const height = 2 * distance * Math.tan(MathUtils.degToRad(cam.fov / 2));
    this.root.quaternion.copy(cam.quaternion);
    this.root.position.copy(cam.position);
    this.root.translateZ(-distance);
    this.root.scale.set(height * cam.aspect, height, 1);
    const half = MOOD_BLEND / 2;
    this.views.forEach(({ section, row, rows, map, aspect, mesh }, i) => {
      const next = this.views[i + 1];
      const x = cam.position.x;
      mesh.visible =
        (!i || x > section.fromX - half) && (!next || x < next.section.fromX + half);
      if (!mesh.visible) return;
      mesh.material.opacity = i
        ? MathUtils.smoothstep(x, section.fromX - half, section.fromX + half)
        : 1;
      const crop = panoramaWindow(section, cam, aspect);
      map.repeat.set(crop.w, crop.h / rows);
      map.offset.set(crop.x, (row + crop.y) / rows);
      map.updateMatrix();
    });
  }
}
