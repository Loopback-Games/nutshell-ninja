import {
  BufferAttribute,
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  BackSide,
  ExtrudeGeometry,
  Group,
  Color,
  IcosahedronGeometry,
  LatheGeometry,
  InstancedMesh,
  Object3D,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector2,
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
import { creekDepth, creekPlants, creekSurface } from './creek';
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
  creekVista?: Texture | undefined;
  /** Tall narrow walls at these x render as tree trunks instead of rock. */
  barkAt?: (x: number) => boolean;
}

// A hollow trunk's foot: the lane runs through a slot this far either side of z = 0.
const HOLLOW_LANE_Z = 0.5;
// The flared foot blends into the plain trunk this far above the gap.
const HOLLOW_FLARE_H = 3;
// How far the foot's flare reaches past the trunk at the ground.
const HOLLOW_FLARE = 1.6;

/** The arched mouth's half-width and the height of its top above the gap's floor. */
function mouthArch(r: number, floor: number, minY: number) {
  // Narrower than the trunk, so bark frames it; its top stays under Hazel's standing height.
  const half = Math.max(0.35, r * 0.6);
  const top = minY + 0.15;
  const spring = floor + 0.2 * (top - floor);
  /** The top of the mouth at `dx` from the trunk's center; -Infinity outside it. */
  const at = (dx: number) =>
    Math.abs(dx) >= half
      ? -Infinity
      : spring + (top - spring) * Math.sqrt(1 - (dx / half) ** 2);
  return { half, top, spring, at };
}

/**
 * A trunk's foot flared down to the ground, with the lane's slot and an arched mouth cut out of
 * it. The back of the foot stays, behind the lane.
 */
/** The foot's radius at height fraction `t`: the trunk's, flared out toward the ground. */
function footRadius(r: number, t: number): number {
  const k = 4;
  const flare = (Math.exp(-t * k) - Math.exp(-k)) / (1 - Math.exp(-k));
  return r * 1.08 + HOLLOW_FLARE * flare;
}

/** Depth scale for a point `d` out from the axis: the flare spreads along the lane, not toward the camera. */
function footDepth(r: number, d: number): number {
  return d > 0 ? (r * 1.08 + (d - r * 1.08) * 0.3) / d : 1;
}

function hollowFoot(cx: number, r: number, floor: number, minY: number): BufferGeometry {
  const arch = mouthArch(r, floor, minY);
  const y0 = floor - 0.1;
  const y1 = minY + HOLLOW_FLARE_H;
  const pts: Vector2[] = [];
  for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    pts.push(new Vector2(footRadius(r, t), y0 + t * (y1 - y0)));
  }
  const g = new LatheGeometry(pts, 112);
  const pos = g.getAttribute('position');
  // Root ridges: the flare swells and dips around the trunk, fading out with height and kept off
  // the front, where the mouth is.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = (pos.getY(i) - y0) / (y1 - y0);
    const phi = Math.atan2(x, z);
    const away = MathUtils.smoothstep(Math.abs(phi), 0.5, 1.1);
    const ridge = (0.16 * Math.sin(5 * phi + 0.7) + 0.08 * Math.sin(9 * phi + 2.1)) * away;
    const scale = 1 + ridge * (1 - t) ** 2;
    pos.setX(i, x * scale);
    pos.setZ(i, z * footDepth(r, Math.hypot(x, z) * scale));
  }
  g.translate(cx, 0, 0);
  const index = g.getIndex();
  if (!index) return g;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const slot = Math.abs(z) < HOLLOW_LANE_Z && y < arch.top + 0.15;
    const mouth = z > 0 && y < arch.at(x - cx);
    if (!slot && !mouth) keep.push(a, b, c);
  }
  g.setIndex(keep);
  return g;
}

/** A rolled bark lip around the mouth, on the foot's front face; it also hides the cut's edge. */
function mouthRim(cx: number, r: number, floor: number, minY: number): BufferGeometry {
  const { half, top, spring } = mouthArch(r, floor, minY);
  const y0 = floor - 0.1;
  const y1 = minY + HOLLOW_FLARE_H;
  const onFace = (dx: number, y: number) => {
    const d = footRadius(r, (y - y0) / (y1 - y0));
    const z = Math.sqrt(Math.max(0, d * d - dx * dx)) * footDepth(r, d);
    return new Vector3(cx + dx, y, z - 0.02);
  };
  const pts: Vector3[] = [onFace(half, floor + 0.05)];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    pts.push(onFace(half * Math.cos(a), spring + (top - spring) * Math.sin(a)));
  }
  pts.push(onFace(-half, floor + 0.05));
  return new TubeGeometry(new CatmullRomCurve3(pts), 64, 0.12, 8);
}

/** The dark depths of a hollow trunk, a backdrop just behind the lane, a little larger than the mouth. */
function mouthInside(cx: number, r: number, floor: number, minY: number): BufferGeometry {
  const { half, top, spring } = mouthArch(r, floor, minY);
  const s = new Shape();
  s.moveTo(cx + half + 0.1, floor - 0.1);
  s.lineTo(cx + half + 0.1, spring);
  s.absellipse(cx, spring, half + 0.1, top - spring + 0.1, 0, Math.PI, false, 0);
  s.lineTo(cx - half - 0.1, floor - 0.1);
  s.closePath();
  const g = new ShapeGeometry(s, 24);
  g.translate(0, 0, -HOLLOW_LANE_Z + 0.05);
  return g;
}

/**
 * A round bark trunk over a wall collider. If it starts above the ground, its foot flares down to
 * the ground with a hollow the lane runs through: an arched mouth, dark inside.
 */
function trunk(
  c: Extract<Collider, { kind: 'solid' }>,
  floor: number | null,
  bark: MeshStandardMaterial,
  hollow: MeshStandardMaterial,
  hollowFace: MeshStandardMaterial,
  grass: MeshStandardMaterial,
): Group {
  const g = new Group();
  const { minX, maxX, minY, maxY } = c.box;
  const cx = (minX + maxX) / 2;
  const r = (maxX - minX) / 2 + 0.04;
  const raised = floor !== null && minY > floor + 0.05;
  const bottom = floor === null ? minY : raised ? minY + HOLLOW_FLARE_H : Math.max(minY, floor);
  const h = maxY - bottom;
  const body = new CylinderGeometry(r, r * 1.08, h, 20, Math.max(1, Math.round(h)));
  body.translate(cx, bottom + h / 2, 0);
  g.add(shaded(body, bark, 0.4));
  const cap = new CylinderGeometry(r + 0.06, r + 0.06, LIP, 20);
  cap.translate(cx, maxY + LIP_RISE - LIP / 2, 0);
  g.add(shaded(cap, grass, 0.5));
  if (floor === null || !raised) return g;
  // Bark outside; through the mouth, the inside of the foot's back wall, dark.
  const foot = shaded(hollowFoot(cx, r, floor, minY), bark, 0.4);
  g.add(foot, new Mesh(foot.geometry, hollow));
  g.add(shaded(mouthRim(cx, r, floor, minY), bark, 0.4));
  const depths = shaded(mouthInside(cx, r, floor, minY), hollow, 0.4);
  depths.material = hollowFace;
  g.add(depths);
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
  // The inside of a hollow trunk's foot: the same bark, dark, drawn on the faces seen from within.
  const hollow = material(textures.bark, '#3a2a22', 0.95);
  hollow.side = BackSide;
  const hollowFace = material(textures.bark, '#3a2a22', 0.95);
  const water = creekSurface(opts.creekVista);
  root.userData.water = water;
  const deep = creekDepth();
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
        const t = trunk(c, floorUnder(colliders, c, cx, minY), bark, hollow, hollowFace, grass);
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
      const cuts = Math.ceil((maxX - minX) * 6);
      const surf = new PlaneGeometry(maxX - minX, front, cuts, 1);
      surf.rotateX(-Math.PI / 2);
      surf.translate((minX + maxX) / 2, maxY - 0.12, (GROUND_FRONT_Z + BANK_Z) / 2);
      const m = new Mesh(surf, water);
      m.receiveShadow = true;
      m.userData.kind = 'water';
      g.add(m, creekPlants(minX, maxX, maxY - 0.12));
      // The cut-away front of the stream: deep water down to the bed.
      const faceGeo = new PlaneGeometry(maxX - minX, maxY - 0.12 - minY, cuts, 1);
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
