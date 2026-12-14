import {
  BufferAttribute,
  Color,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type BufferGeometry,
  type Texture,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../../sim/rng';
import { applyStylized } from '../materials';

export type KitTextureName =
  'bark' | 'moss' | 'dirt' | 'leaf_litter' | 'stone' | 'mushroom_cap' | 'wood_end' | 'oak';

const textures: Partial<Record<KitTextureName, Texture>> = {};

/** Registers the painted textures; materials made afterwards use them. */
export function setKitTextures(t: Partial<Record<KitTextureName, Texture>>): void {
  for (const [k, tex] of Object.entries(t) as Array<[KitTextureName, Texture]>) {
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    textures[k] = tex;
  }
}

export function kitTexture(name: KitTextureName): Texture | null {
  return textures[name] ?? null;
}

const cache = new Map<string, MeshStandardMaterial>();

/** A shared stylized material; `map` is used when that texture has been registered. */
export function kitMaterial(
  key: string,
  o: {
    color?: string;
    map?: KitTextureName;
    roughness?: number;
    vertexColors?: boolean;
    rim?: number;
  },
): MeshStandardMaterial {
  const map = o.map ? kitTexture(o.map) : null;
  const id = `${key}|${map ? 'tex' : 'flat'}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const m = new MeshStandardMaterial({
    color: o.color ?? '#ffffff',
    roughness: o.roughness ?? 0.85,
    vertexColors: o.vertexColors ?? false,
  });
  if (map) m.map = map;
  applyStylized(m, { rimStrength: o.rim ?? 0.15 });
  cache.set(id, m);
  return m;
}

/** Smooth, seeded, low-frequency noise in two variables (a sum of a few sine products). */
export function makeNoise2(rng: Rng, octaves = 3): (a: number, b: number) => number {
  const terms = Array.from({ length: octaves }, (_, i) => ({
    fa: rng.int(1, 3 + i * 2),
    fb: rng.range(0.6, 1.6) * (i + 1),
    pa: rng.range(0, Math.PI * 2),
    pb: rng.range(0, Math.PI * 2),
    amp: 1 / (i + 1),
  }));
  const norm = terms.reduce((s, t) => s + t.amp, 0);
  return (a, b) =>
    terms.reduce(
      (s, t) => s + t.amp * Math.sin(t.fa * a + t.pa) * Math.sin(t.fb * b + t.pb),
      0,
    ) / norm;
}

/** Paints a whole geometry one color (for merged, vertex-colored kit pieces). */
export function paint(g: BufferGeometry, color: Color | string): BufferGeometry {
  const c = new Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(arr, 3));
  return g;
}

/** Shades a painted geometry from `bottom` to its own color with height (cartoon AO). */
export function heightShade(g: BufferGeometry, minY: number, maxY: number, dark = 0.6): void {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - minY) / Math.max(1e-6, maxY - minY)));
    const k = dark + (1 - dark) * t;
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
}

/** Merges position/normal/color geometry. Large static batches can keep shared vertices.
 * The indexed path consumes the input parts, including their unused attributes. */
export function mergeParts(parts: BufferGeometry[], { indexed = false } = {}): BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.index && !indexed ? p.toNonIndexed() : p;
    if (indexed && !g.index)
      g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(prepared);
  if (!merged) throw new Error('mergeParts: incompatible parts');
  return merged;
}

/** Welds a geometry's vertices by position and recomputes smooth normals. */
export function smooth(g: BufferGeometry): BufferGeometry {
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position') g.deleteAttribute(name);
  }
  const welded = mergeVertices(g, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/**
 * World-space planar UVs by dominant normal axis (a cheap triplanar): texel density is
 * `scale` repeats per unit and continues across separate pieces.
 */
export function worldUV(g: BufferGeometry, scale: number): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else if (ax >= az) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
}
