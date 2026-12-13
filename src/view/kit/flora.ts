import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { Rng } from '../../sim/rng';
import { heightShade, kitMaterial, mergeParts, paint, smooth } from './shared';

export type FloraKind = 'fern' | 'mushroom' | 'bush' | 'grassTuft' | 'flower';

const FLOWER_COLORS = ['#f2c14e', '#f28fb0', '#b98ff2', '#ffffff', '#f2754e'];

/** One merged, vertex-colored geometry per plant, standing on y=0 (instancing-friendly). */
export function floraGeometry(rng: Rng, kind: FloraKind): BufferGeometry {
  switch (kind) {
    case 'fern':
      return fern(rng);
    case 'mushroom':
      return mushroom(rng);
    case 'bush':
      return bush(rng);
    case 'grassTuft':
      return grassTuft(rng);
    case 'flower':
      return flower(rng);
  }
}

// Wind moves the tips while the bases remain planted. Share time across all instances.
export const breezeTime = { value: 0 };

export function floraMaterial(kind: FloraKind): MeshStandardMaterial {
  if (kind === 'mushroom') {
    return kitMaterial('flora-glossy', { vertexColors: true, roughness: 0.35, rim: 0.2 });
  }
  const mat = kitMaterial('flora', { vertexColors: true, roughness: 0.8, rim: 0.07 });
  if (mat.side !== DoubleSide) {
    mat.side = DoubleSide;
    const base = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      shader.uniforms.uBreezeTime = breezeTime;
      shader.vertexShader =
        'uniform float uBreezeTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x*1.6+instanceMatrix[3].z;
          transformed.x += position.y*position.y*0.14*(sin(2.3*uBreezeTime+phase)+0.4*sin(4.1*uBreezeTime-phase));
        #endif
      `,
        );
    };
    mat.customProgramCacheKey = () => 'windblown-flora';
  }
  return mat;
}

export function makeFlora(rng: Rng, kind: FloraKind): Object3D {
  const m = new Mesh(floraGeometry(rng, kind), floraMaterial(kind));
  m.receiveShadow = true;
  m.userData.kind = kind;
  return m;
}

/** A curved frond: a tapered strip bent outward and down. */
function frond(rng: Rng, length: number, width: number, angle: number): BufferGeometry {
  const g = new PlaneGeometry(width, length, 2, 8);
  g.translate(0, length / 2, 0);
  const pos = g.getAttribute('position');
  const droop = rng.range(0.5, 0.9);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / length;
    const x = pos.getX(i) * (1 - t * 0.85) * (1 + 0.6 * Math.sin(t * Math.PI));
    // Rise then arch over: z is outward reach, y the height.
    const reach = t * length;
    const h = Math.sin(t * Math.PI * 0.75) * length * 0.55 - t * t * length * droop * 0.4;
    pos.setXYZ(i, x, Math.max(0, h - Math.abs(x) * 0.5), reach);
  }
  g.rotateY(angle);
  g.computeVertexNormals();
  return g;
}

function fern(rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = rng.int(6, 9);
  const green = new Color('#4f9a3a');
  for (let i = 0; i < n; i++) {
    const f = frond(rng, rng.range(0.55, 0.8), rng.range(0.16, 0.26), (i / n) * Math.PI * 2);
    paint(f, green.clone().offsetHSL(rng.range(-0.02, 0.03), 0, rng.range(-0.05, 0.08)));
    parts.push(f);
  }
  const g = mergeParts(parts);
  heightShade(g, 0, 0.45, 0.55);
  return g;
}

function mushroom(rng: Rng): BufferGeometry {
  const stemH = rng.range(0.16, 0.26);
  const capR = rng.range(0.13, 0.2);
  const stem = new CylinderGeometry(capR * 0.38, capR * 0.48, stemH, 10);
  stem.translate(0, stemH / 2, 0);
  paint(stem, '#f3e6cc');
  const cap = new SphereGeometry(capR, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.75, 1);
  cap.translate(0, stemH - 0.01, 0);
  const red = rng.next() < 0.75;
  paint(cap, red ? '#d8452e' : '#e8c79a');
  const parts = [stem, cap];
  const spots = rng.int(4, 7);
  for (let i = 0; i < spots; i++) {
    const a = rng.range(0, Math.PI * 2);
    const el = rng.range(0.25, 1.1);
    const s = new SphereGeometry(capR * rng.range(0.12, 0.2), 8, 6);
    s.scale(1, 0.35, 1);
    s.translate(
      Math.cos(a) * Math.cos(el) * capR * 0.98,
      stemH + Math.sin(el) * capR * 0.75,
      Math.sin(a) * Math.cos(el) * capR * 0.98,
    );
    paint(s, '#fff6e6');
    parts.push(s);
  }
  return mergeParts(parts);
}

function bush(rng: Rng): BufferGeometry {
  const blobs: BufferGeometry[] = [];
  const n = rng.int(4, 7);
  for (let i = 0; i < n; i++) {
    const r = rng.range(0.22, 0.38);
    const g = new IcosahedronGeometry(r, 2);
    g.translate(rng.range(-0.35, 0.35), r * rng.range(0.7, 1.2), rng.range(-0.2, 0.2));
    blobs.push(g);
  }
  const g = smooth(mergeParts(blobs));
  const leaves: BufferGeometry[] = [];
  const surface = g.getAttribute('position');
  const normals = g.getAttribute('normal');
  for (let i = 0; i < surface.count; i += 4) {
    if (normals.getY(i) < -0.3) continue;
    const leaf = new IcosahedronGeometry(1, 0);
    leaf.scale(0.054, 0.1, 0.025);
    leaf.translate(0, 0.035, 0);
    leaf.rotateX(Math.acos(normals.getY(i)) * 0.78);
    leaf.rotateY(Math.atan2(normals.getX(i), normals.getZ(i)));
    leaf.translate(surface.getX(i), surface.getY(i), surface.getZ(i));
    leaves.push(paint(leaf, new Color('#87bd3f').lerp(new Color('#167958'), rng.next())));
  }
  paint(g, new Color('#4e8f3c').offsetHSL(rng.range(-0.03, 0.03), 0, rng.range(-0.04, 0.04)));
  g.computeBoundingBox();
  const bush = mergeParts([g, ...leaves]);
  heightShade(bush, 0, g.boundingBox?.max.y ?? 0.8, 0.35);
  return bush;
}

function grassTuft(rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = rng.int(8, 13);
  for (let i = 0; i < n; i++) {
    const h = rng.range(0.18, 0.36);
    const blade = new ConeGeometry(0.02, h, 3, 2);
    blade.translate(0, h / 2, 0);
    blade.rotateZ(rng.range(-0.45, 0.45));
    blade.rotateY(rng.range(0, Math.PI * 2));
    blade.translate(rng.range(-0.08, 0.08), 0, rng.range(-0.08, 0.08));
    paint(
      blade,
      new Color('#7fb347').offsetHSL(rng.range(-0.04, 0.04), 0, rng.range(-0.06, 0.06)),
    );
    parts.push(blade);
  }
  const g = mergeParts(parts);
  heightShade(g, 0, 0.3, 0.45);
  return g;
}

function flower(rng: Rng): BufferGeometry {
  const h = rng.range(0.22, 0.38);
  const stem = new CylinderGeometry(0.008, 0.012, h, 5);
  stem.translate(0, h / 2, 0);
  paint(stem, '#5d9a3e');
  const parts: BufferGeometry[] = [stem];
  const petal = new Color(FLOWER_COLORS[rng.int(0, FLOWER_COLORS.length)]);
  const n = rng.int(5, 7);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const p = new SphereGeometry(0.048, 8, 6);
    p.scale(1.4, 0.35, 0.8);
    p.rotateZ(0.36);
    p.translate(0.052, 0, 0);
    p.rotateY(a);
    p.translate(0, h, 0);
    paint(p, petal);
    parts.push(p);
  }
  const centre = new SphereGeometry(0.033, 8, 6);
  centre.translate(0, h + 0.01, 0);
  paint(centre, '#f5b82e');
  parts.push(centre);
  for (const part of parts.slice(1)) {
    part.translate(0, -h, 0);
    part.rotateX(0.85);
    part.translate(0, h, 0);
  }
  return mergeParts(parts);
}

/** A hero toadstool (painted cap texture), `scale` ≈ 1 is knee-high to Hazel. */
export function makeBigMushroom(rng: Rng, scale: number): Object3D {
  const g = new Group();
  const stemH = 0.55 * scale;
  const capR = 0.42 * scale * rng.range(0.9, 1.1);
  const stem = new Mesh(
    new CylinderGeometry(capR * 0.32, capR * 0.42, stemH, 14),
    kitMaterial('mushroom-stem', { color: '#f3e6cc', roughness: 0.6 }),
  );
  stem.position.y = stemH / 2;
  const capGeo = new SphereGeometry(capR, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  capGeo.scale(1, 0.7, 1);
  const cap = new Mesh(
    capGeo,
    kitMaterial('mushroom-cap', {
      color: '#ffffff',
      map: 'mushroom_cap',
      roughness: 0.4,
      rim: 0.2,
    }),
  );
  cap.position.y = stemH - 0.02;
  for (const m of [stem, cap]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  g.add(stem, cap);
  g.userData.kind = 'bigMushroom';
  return g;
}

let glowCap: MeshStandardMaterial | null = null;

/**
 * A cluster of small mushrooms with softly glowing caps for the root tunnels. The caps are
 * emissive (bloom picks them up), so they read as light sources without a real light.
 */
export function makeGlowMushroom(rng: Rng, scale: number): Object3D {
  glowCap ??= new MeshStandardMaterial({
    color: '#bff5e6',
    emissive: new Color('#46e0c0'),
    emissiveIntensity: 1.6,
    roughness: 0.45,
  });
  const g = new Group();
  const n = rng.int(2, 5);
  for (let i = 0; i < n; i++) {
    const s = scale * rng.range(0.6, 1.1);
    const stemH = 0.32 * s;
    const capR = 0.14 * s;
    const stem = new Mesh(
      new CylinderGeometry(capR * 0.28, capR * 0.36, stemH, 8),
      kitMaterial('glow-stem', { color: '#e8f0dc', roughness: 0.6 }),
    );
    stem.position.y = stemH / 2;
    const capGeo = new SphereGeometry(capR, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    capGeo.scale(1, 0.75, 1);
    const cap = new Mesh(capGeo, glowCap);
    cap.position.y = stemH - 0.01;
    const m = new Group();
    m.add(stem, cap);
    m.position.set(rng.range(-0.22, 0.22) * scale, 0, rng.range(-0.18, 0.18) * scale);
    m.rotation.z = rng.range(-0.25, 0.25);
    g.add(m);
  }
  g.userData.kind = 'glowMushroom';
  return g;
}
