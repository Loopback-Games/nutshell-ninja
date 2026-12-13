import {
  BufferAttribute,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  Vector3,
  type BufferGeometry,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Collider } from '../../sim/collision';
import { bankHeight, BANK_Z, floorUnder, isOverhang } from '../../levels/scatter';
import { Rng } from '../../sim/rng';
import { applyStylized } from '../materials';
import { taperedTube } from './tree';
import { makeFringe, mossEdge } from './fringe';
import { makeLog } from './log';
import { kitMaterial, worldUV } from './shared';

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
  rim = 0.1,
): MeshStandardMaterial {
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  const m = new MeshStandardMaterial({ map, color, roughness, vertexColors });
  applyStylized(m, { rimStrength: rim });
  return m;
}

function sunlitMoss(map: Texture, dirt: Texture): MeshStandardMaterial {
  const m = material(map, '#bfea93', 0.95, false, 0.025);
  // A worn strip through the moss anchors the play lane. Sample in world space so
  // adjacent pieces share their light pools and the path stops at vertical edges.
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uSoil = { value: dirt };
    shader.vertexShader =
      'varying vec3 vTrail;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTrail = vec3(position.xz, normal.y);',
      );
    shader.fragmentShader =
      'uniform sampler2D uSoil;\nvarying vec3 vTrail;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec2 p = vTrail.xy;
        vec3 soil = texture2D(uSoil, p * 0.48).rgb;
        float grit = soil.r - 0.32 + diffuseColor.g * 0.75;
        float bend = 0.17*sin(1.6*p.x) + 0.12*cos(3.7*p.x);
        float edge = abs(p.y + 0.14 + bend) + grit + 0.06*sin(13.0*p.x);
        float path = (1.0 - smoothstep(0.24,1.22,edge)) * smoothstep(0.75,0.99,vTrail.z);
        vec3 turf = diffuseColor.rgb * vec3(0.8,0.95,1.0) + vec3(0.005,0.026,0.024);
        vec3 dust = vec3(0.081,0.057,0.021) + soil.rrg * vec3(0.87,0.54,0.44);
        float shade = sin(1.7*p.x + 1.1*p.y) + cos(2.6*p.y - 0.7*p.x)
          + 0.62*sin(5.0*p.x + sin(4.6*p.y)) + 0.28*cos(11.0*p.y + 6.0*p.x) + grit;
        vec3 sun = mix(vec3(0.25,0.48,0.77),vec3(1.62,1.37,0.9),smoothstep(-0.42,0.68,shade));
        float verge = smoothstep(0.6,4.0,abs(p.y));
        diffuseColor.rgb = mix(turf,dust,path*0.93) * sun * mix(vec3(1.0),vec3(0.38,0.55,0.7),verge);
      `,
      );
  };
  m.customProgramCacheKey = () => 'sunlit-moss';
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

/** Break up the exposed soil with trailing leaves and stones embedded in the bank. */
function dressBank(
  minX: number,
  maxX: number,
  top: number,
  depth: number,
  rng: Rng,
): InstancedMesh {
  const count = Math.ceil((maxX - minX) * 6);
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1, 1),
    kitMaterial('bank', { rim: 0.04 }),
    count,
  );
  const pose = new Object3D();
  const tint = new Color();
  let x = minX;
  let remaining = 0;
  let length = 0;
  const gold = new Color('#a7bd41');
  const sandstone = new Color('#8e6252');
  for (let i = 0; i < count; i++) {
    if (remaining === 0) {
      x = rng.range(minX, maxX);
      length = rng.next() < 0.45 ? rng.int(3, 11) : 0;
      remaining = length;
    }
    const leaf = remaining > 0;
    if (leaf) {
      const side = remaining % 2 ? 1 : -1;
      const t = length - remaining;
      const scale = rng.range(0.8, 1.2) * (1 - (0.45 * t) / length);
      x += rng.range(-0.03, 0.03);
      pose.position.set(x + side * 0.045, top - 0.1 - t * 0.073, GROUND_FRONT_Z + 0.075);
      pose.scale.set(0.066 * scale, 0.126 * scale, 0.033);
      pose.rotation.z = side * rng.range(0.4, 1.1);
      remaining--;
    } else {
      pose.position.set(
        x,
        top - rng.range(0.34, Math.max(0.34, Math.min(depth, 2.4))),
        GROUND_FRONT_Z - 0.065,
      );
      pose.scale.set(rng.range(0.09, 0.31), rng.range(0.05, 0.15), 0.1);
      pose.rotation.z = rng.range(-0.45, 0.45);
    }
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    tint.set(leaf ? '#267138' : '#482f38').lerp(leaf ? gold : sandstone, rng.next());
    mesh.setColorAt(i, tint);
  }
  mesh.receiveShadow = true;
  return mesh;
}

export interface GroundOptions {
  /** Tall narrow walls at these x render as tree trunks instead of rock. */
  barkAt?: (x: number) => boolean;
}

/** A tiling ripple normal map: a few crossing sine swells. */
function rippleNormals(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(n, n);
  const h = (x: number, y: number) => {
    const u = (x / n) * Math.PI * 2;
    const v = (y / n) * Math.PI * 2;
    return (
      Math.sin(u * 3 + v) * 0.5 + Math.sin(u - v * 4) * 0.35 + Math.sin(u * 5 + v * 2) * 0.2
    );
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      img.data[i] = Math.round((-dx / len) * 127 + 128);
      img.data[i + 1] = Math.round((-dy / len) * 127 + 128);
      img.data[i + 2] = Math.round((1 / len) * 127 + 128);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = NoColorSpace;
  t.repeat.set(6, 3);
  return t;
}

const ROOT_ANGLES = [1.05, 2.1, 4.2, 5.25];
const UP = new Vector3(0, 1, 0);

/** A round bark trunk over a wall collider; if it starts above the ground, roots prop it up. */
function trunk(
  c: Extract<Collider, { kind: 'solid' }>,
  floor: number | null,
  bark: MeshStandardMaterial,
  grass: MeshStandardMaterial,
  rng: Rng,
): Group {
  const g = new Group();
  const { minX, maxX, maxY } = c.box;
  const cx = (minX + maxX) / 2;
  const r = (maxX - minX) / 2 + 0.04;
  const bottom = floor === null ? c.box.minY : Math.max(c.box.minY, floor);
  const h = maxY - bottom;
  const body = new CylinderGeometry(r, r * 1.08, h, 20, Math.max(1, Math.round(h)));
  body.translate(cx, bottom + h / 2, 0);
  g.add(shaded(body, bark, 0.4));
  const cap = new CylinderGeometry(r + 0.06, r + 0.06, LIP, 20);
  cap.translate(cx, maxY + LIP_RISE - LIP / 2, 0);
  g.add(shaded(cap, grass, 0.5));
  if (floor !== null && c.box.minY > floor + 0.05) {
    // Roots splay from the trunk's foot to the ground in front of and behind the lane.
    for (const a of ROOT_ANGLES) {
      const from = new Vector3(
        cx + Math.cos(a) * r * 0.6,
        c.box.minY + 0.4,
        Math.sin(a) * r * 0.6,
      );
      const spread = r + rng.range(0.7, 1.1);
      const to = new Vector3(
        cx + Math.cos(a) * spread,
        floor - 0.1,
        Math.sin(a) * spread * 1.3,
      );
      const len = from.distanceTo(to);
      const leg = new CylinderGeometry(0.1, 0.24, len, 8);
      leg.applyQuaternion(
        new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize()),
      );
      leg.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
      g.add(shaded(leg, bark, 0.4));
    }
  }
  return g;
}

/** How far back a tunnel ceiling reaches; a root wall closes the tunnel there. */
const OVERHANG_BACK_Z = -7;

/**
 * A tunnel ceiling: a shallow slab of earth over the lane, a low shelf along the back of the
 * tunnel, and roots hanging from its underside.
 */
function overhang(
  c: Extract<Collider, { kind: 'solid' }>,
  floor: number,
  soil: MeshStandardMaterial,
  grass: MeshStandardMaterial,
  bark: MeshStandardMaterial,
  rng: Rng,
  buried: boolean,
): Group {
  const g = new Group();
  const { minX, maxX, minY, maxY } = c.box;
  const w = maxX - minX;
  const cx = (minX + maxX) / 2;
  const depth = GROUND_FRONT_Z - OVERHANG_BACK_Z;
  const zMid = (GROUND_FRONT_Z + OVERHANG_BACK_Z) / 2;
  const slab = new RoundedBoxGeometry(w, maxY - minY, depth, 2, 0.2);
  slab.translate(cx, (minY + maxY) / 2, zMid);
  soilGradient(slab, maxY);
  g.add(shaded(slab, soil, 0.3));
  // No grass where the top is buried in another solid (a slide-under hung from a ceiling).
  if (!buried) {
    const lip = new RoundedBoxGeometry(w + 0.12, LIP, depth + 0.12, 2, 0.09);
    lip.translate(cx, maxY + LIP_RISE - LIP / 2, zMid);
    g.add(shaded(lip, grass, 0.5));
  }
  const wallH = Math.min(0.42, minY - floor + 0.2);
  const wall = new RoundedBoxGeometry(w, wallH, 1, 2, 0.2);
  wall.translate(cx, floor - 0.1 + wallH / 2, OVERHANG_BACK_Z + 0.5);
  soilGradient(wall, minY);
  g.add(shaded(wall, soil, 0.3));
  // Hanging roots, kept short where the gap is low (a slide-under stays readable).
  const maxLen = Math.min(0.9, (minY - floor) * 0.3);
  const n = Math.round(w * 2.2);
  const roots: BufferGeometry[] = [];
  // Leave windows onto the illuminated caverns between the supporting roots.
  if (!buried) {
    for (let x = minX + 0.4; x < maxX; x += rng.range(4, 7)) {
      for (const side of [-1, 1]) {
        const z = OVERHANG_BACK_Z + 1;
        roots.push(
          taperedTube(
            new CatmullRomCurve3([
              new Vector3(x, floor - 0.2, z),
              new Vector3(x + side * 0.3, floor + 0.68, z + 0.4),
              new Vector3(x + side * 0.72, minY - 0.64, z),
              new Vector3(x + side * 2.3, minY + 0.45, z + 0.45),
            ]),
            rng.range(0.48, 0.82),
            14,
          ),
        );
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const len = rng.range(0.35, 1) * maxLen;
    const x = rng.range(minX + 0.2, maxX - 0.2);
    const z = rng.range(OVERHANG_BACK_Z + 1, buried ? -0.8 : 0.9);
    roots.push(
      taperedTube(
        new CatmullRomCurve3([
          new Vector3(x, minY + 0.08, z),
          new Vector3(x + 0.13 * len, minY - 0.4 * len, z + 0.1),
          new Vector3(x - 0.24 * len, minY - len, z),
        ]),
        rng.range(0.04, 0.1),
        6,
      ),
    );
  }
  // Thick roots weave over the cut face and turn back into it above the opening.
  const count = Math.ceil(w * 2.5);
  for (let i = 0; i < count; i++) {
    const x = minX + ((i + rng.range(0.1, 0.9)) * w) / count;
    const side = rng.range(-1, 1);
    const z = GROUND_FRONT_Z;
    const base = minY + rng.range(0.19, buried ? 0.75 : 1.65);
    roots.push(
      taperedTube(
        new CatmullRomCurve3([
          new Vector3(x + side * 0.62, Math.min(maxY, base + rng.range(1.85, 2.6)), z - 0.38),
          new Vector3(
            x + side * rng.range(-0.55, 0.7),
            base + rng.range(1.05, 1.6),
            z + rng.range(0, 0.18),
          ),
          new Vector3(
            x + side * rng.range(-0.15, 0.55),
            base + rng.range(0.32, 0.85),
            z + rng.range(0.03, 0.21),
          ),
          new Vector3(x, base, z + 0.1),
          new Vector3(x - side * 0.34, base - 0.12, z - 0.32),
        ]),
        rng.range(0.12, 0.39),
        18,
      ),
    );
  }
  const merged = roots.length > 0 ? mergeGeometries(roots) : null;
  if (merged) g.add(shaded(merged, bark, 0.5));
  for (const r of roots) r.dispose();
  return g;
}

/**
 * Turns level colliders into dressed terrain: solids become rounded soil blocks with a grassy
 * lip, one-ways become logs, slopes become ramps, and hazards become water or bramble.
 */
export function buildGround(
  colliders: readonly Collider[],
  textures: GroundTextures,
  opts: GroundOptions = {},
): Object3D {
  const root = new Group();
  root.name = 'ground';
  const fringe = makeFringe();
  const mossRng = new Rng(1362);
  const soil = material(textures.dirt, '#66828b', 0.9, true, 0);
  // Tunnel earth is seen from below at grazing angles, where a rim would glow; it gets none.
  const earth = material(textures.dirt, '#446397', 0.95, true, 0);
  const grass = sunlitMoss(textures.moss, textures.dirt);
  const litter = material(textures.leaf_litter, '#f2e2c8', 0.95);
  const cliff = material(textures.stone, '#b8a896', 0.85);
  const bark = material(textures.bark, '#c9a68a', 0.9);
  const ripples = rippleNormals();
  const water = new MeshPhysicalMaterial({
    color: '#1f9eab',
    specularIntensity: 0.45,
    roughness: 0.34,
    metalness: 0,
    transparent: true,
    opacity: 0.8,
  });
  if (ripples) {
    water.normalMap = ripples;
    water.normalScale.set(0.62, 0.62);
    // The normal map scrolls downstream. Use its UVs for narrow ribbons of
    // reflected sky and keep the foam anchored to the far bank.
    water.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        vec2 flow = vNormalMapUv;
        float wave = sin(flow.x*19.0+flow.y*16.0)+sin(flow.x*41.0-flow.y*55.0)
          +0.72*sin(flow.x*53.0+flow.y*97.0);
        float glint = smoothstep(1.98,2.66,wave);
        float foam = 1.0-smoothstep(0.0,0.23,abs(vBankDistance+wave*0.024));
        totalEmissiveRadiance += vec3(0.62,1.12,1.26)*(glint+foam*0.65);
      `,
      );
      shader.vertexShader =
        'varying float vBankDistance;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        vBankDistance = position.z - (${BANK_Z.toFixed(1)});
      `,
        );
      shader.fragmentShader = 'varying float vBankDistance;\n' + shader.fragmentShader;
    };
  }
  root.userData.water = water;
  const deep = new MeshStandardMaterial({
    color: '#11677a',
    roughness: 0.3,
    transparent: true,
    opacity: 0.92,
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
      if (isWall && opts.barkAt?.(cx)) {
        const t = trunk(c, floorUnder(colliders, c, cx, minY), bark, grass, rng);
        t.userData.collider = c.kind;
        t.userData.trunk = true;
        t.userData.top = maxY;
        root.add(t);
        block.dispose();
        continue;
      }
      if (!isWall && isOverhang(colliders, c, cx)) {
        const o = overhang(
          c,
          floorUnder(colliders, c, cx, minY) ?? minY - 3,
          earth,
          grass,
          bark,
          rng,
          colliders.some(
            (o) =>
              o !== c &&
              o.kind === 'solid' &&
              Math.abs(o.box.minY - maxY) < 1e-6 &&
              o.box.minX <= minX &&
              o.box.maxX >= maxX,
          ),
        );
        o.userData.collider = c.kind;
        o.userData.overhang = true;
        o.userData.top = maxY;
        root.add(o);
        block.dispose();
        continue;
      }
      if (!isWall) {
        soilGradient(block, maxY);
        g.add(dressBank(minX, maxX, maxY, h, new Rng(minX * 731 + maxY * 61)));
        g.add(mossEdge(minX + 0.12, maxX - 0.12, maxY, GROUND_FRONT_Z, mossRng));
        if (w >= 6 && h >= 3) g.add(fringe(minX + 0.5, maxX - 0.5, maxY));
      }
      g.add(shaded(block, isWall ? cliff : soil, 0.3));
      const lip = new RoundedBoxGeometry(w + 0.12, LIP, depth + 0.12, 2, 0.09);
      lip.translate(cx, maxY + LIP_RISE - LIP / 2, zMid);
      g.add(shaded(lip, grass, 0.5));
      g.userData.top = maxY;
    } else if (c.kind === 'oneway') {
      const { minX, maxX, maxY } = c.box;
      const r = 0.2;
      const log = makeLog(rng, maxX - minX + 0.3, r, true);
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
      const { minX, maxX, minY, maxY } = c.box;
      const front = GROUND_FRONT_Z - BANK_Z;
      const surf = new PlaneGeometry(maxX - minX, front, 1, 1);
      surf.rotateX(-Math.PI / 2);
      surf.translate((minX + maxX) / 2, maxY - 0.12, (GROUND_FRONT_Z + BANK_Z) / 2);
      const m = new Mesh(surf, water);
      m.receiveShadow = true;
      m.userData.kind = 'water';
      g.add(m);
      // The cut-away front of the stream: deep water down to the bed.
      const faceGeo = new PlaneGeometry(maxX - minX, maxY - 0.12 - minY);
      faceGeo.translate((minX + maxX) / 2, (maxY - 0.12 + minY) / 2, GROUND_FRONT_Z);
      g.add(new Mesh(faceGeo, deep));
      g.userData.top = maxY;
      // The far bank: level with the ground either side, behind the stream.
      const top = bankHeight(colliders, c);
      const back = BANK_Z - GROUND_BACK_Z;
      const bh = top - minY;
      const bankGeo = new RoundedBoxGeometry(maxX - minX + 0.4, bh, back, 2, 0.2);
      bankGeo.translate((minX + maxX) / 2, minY + bh / 2, (BANK_Z + GROUND_BACK_Z) / 2);
      soilGradient(bankGeo, top);
      const bank = new Group();
      bank.add(shaded(bankGeo, soil, 0.3));
      const lip = new RoundedBoxGeometry(maxX - minX + 0.52, LIP, back + 0.12, 2, 0.09);
      lip.translate((minX + maxX) / 2, top + LIP_RISE - LIP / 2, (BANK_Z + GROUND_BACK_Z) / 2);
      bank.add(shaded(lip, grass, 0.5));
      bank.userData.bank = true;
      root.add(bank);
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
