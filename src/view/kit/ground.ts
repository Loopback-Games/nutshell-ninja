import {
  BufferAttribute,
  BoxGeometry,
  ConeGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  type BufferGeometry,
  type Object3D,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Collider } from '../../sim/collision';
import { Rng } from '../../sim/rng';
import { applyStylized } from '../materials';
import { makeLog } from './log';
import { worldUV } from './shared';

export type GroundTextures = Record<
  'dirt' | 'moss' | 'bark' | 'leaf_litter' | 'stone',
  Texture
>;

/** The terrain runs from just in front of the lane back into the forest. */
export const GROUND_FRONT_Z = 1.5;
export const GROUND_BACK_Z = -20;
const LIP = 0.22;
const LIP_RISE = 0.03;

function material(
  map: Texture,
  color: string,
  roughness = 0.9,
  vertexColors = false,
): MeshStandardMaterial {
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  const m = new MeshStandardMaterial({ map, color, roughness, vertexColors });
  applyStylized(m, { rimStrength: 0.1 });
  return m;
}

/** Darkens soil with depth below its top so the front face reads as earth, not a flat wall. */
function soilGradient(g: BufferGeometry, top: number): void {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 0.35 + 0.65 * Math.max(0, 1 - (top - pos.getY(i)) / 2.2);
    col.set([k, k * 0.95, k * 0.92], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
}

function shaded(g: BufferGeometry, m: MeshStandardMaterial, uvScale: number): Mesh {
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  worldUV(g, uvScale);
  const mesh = new Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Turns level colliders into dressed terrain: solids become rounded soil blocks with a grassy
 * lip, one-ways become logs, slopes become ramps, and hazards become water or bramble.
 */
export function buildGround(
  colliders: readonly Collider[],
  textures: GroundTextures,
): Object3D {
  const root = new Group();
  root.name = 'ground';
  const soil = material(textures.dirt, '#8f6a56', 0.9, true);
  const grass = material(textures.moss, '#d8f0b0', 0.95);
  const litter = material(textures.leaf_litter, '#f2e2c8', 0.95);
  const cliff = material(textures.stone, '#b8a896', 0.85);
  const water = new MeshStandardMaterial({
    color: '#4fa8c9',
    roughness: 0.08,
    transparent: true,
    opacity: 0.78,
  });
  const thorn = new MeshStandardMaterial({ color: '#3b2a24', roughness: 0.6 });
  const depth = GROUND_FRONT_Z - GROUND_BACK_Z;
  const zMid = (GROUND_FRONT_Z + GROUND_BACK_Z) / 2;
  const rng = new Rng(0x9e3779b9);

  for (const c of colliders) {
    const g = new Group();
    g.userData.collider = c.kind;
    if (c.kind === 'solid') {
      const { minX, maxX, minY, maxY } = c.box;
      const w = maxX - minX;
      const h = maxY - minY;
      const cx = (minX + maxX) / 2;
      const block = new RoundedBoxGeometry(w, h, depth, 2, Math.min(0.2, w / 4, h / 4));
      block.translate(cx, (minY + maxY) / 2, zMid);
      // Tall, narrow solids (walls, shafts) show their sides, which read better as rock.
      const isWall = h > 6 && w < 4;
      if (!isWall) soilGradient(block, maxY);
      g.add(shaded(block, isWall ? cliff : soil, 0.3));
      const lip = new RoundedBoxGeometry(w + 0.12, LIP, depth + 0.12, 2, 0.09);
      lip.translate(cx, maxY + LIP_RISE - LIP / 2, zMid);
      g.add(shaded(lip, grass, 0.5));
      g.userData.top = maxY;
    } else if (c.kind === 'oneway') {
      const { minX, maxX, maxY } = c.box;
      const r = 0.2;
      const log = makeLog(rng, maxX - minX + 0.3, r);
      log.position.set((minX + maxX) / 2, maxY - r, 0);
      g.add(log);
      g.userData.top = maxY;
    } else if (c.kind === 'slope') {
      const bottom = Math.min(c.y0, c.y1) - 4;
      const s = new Shape();
      s.moveTo(c.x0, bottom);
      s.lineTo(c.x1, bottom);
      s.lineTo(c.x1, c.y1);
      s.lineTo(c.x0, c.y0);
      s.closePath();
      const ramp = new ExtrudeGeometry(s, { depth, bevelEnabled: false });
      ramp.translate(0, 0, GROUND_BACK_Z);
      soilGradient(ramp, Math.max(c.y0, c.y1));
      g.add(shaded(ramp, soil, 0.35));
      const len = Math.hypot(c.x1 - c.x0, c.y1 - c.y0);
      const lip = new BoxGeometry(len + 0.1, LIP, depth + 0.12);
      lip.rotateZ(Math.atan2(c.y1 - c.y0, c.x1 - c.x0));
      lip.translate((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2 + LIP_RISE - LIP / 2, zMid);
      g.add(shaded(lip, litter, 0.5));
      g.userData.top = Math.max(c.y0, c.y1);
    } else if (c.effect === 'water') {
      const { minX, maxX, maxY } = c.box;
      const surf = new PlaneGeometry(maxX - minX, depth, 1, 1);
      surf.rotateX(-Math.PI / 2);
      surf.translate((minX + maxX) / 2, maxY - 0.12, zMid);
      const m = new Mesh(surf, water);
      m.receiveShadow = true;
      m.userData.kind = 'water';
      g.add(m);
      g.userData.top = maxY;
    } else {
      const { minX, maxX, minY } = c.box;
      const n = Math.max(3, Math.round((maxX - minX) * 4));
      for (let i = 0; i < n; i++) {
        const h = rng.range(0.25, 0.55);
        const spike = new ConeGeometry(0.06, h, 5);
        spike.rotateZ(rng.range(-0.6, 0.6));
        spike.translate(
          minX + ((i + 0.5) / n) * (maxX - minX),
          minY + h / 2,
          rng.range(-0.6, 0.4),
        );
        const m = new Mesh(spike, thorn);
        m.castShadow = true;
        g.add(m);
      }
      g.userData.top = c.box.maxY;
    }
    root.add(g);
  }
  return root;
}
