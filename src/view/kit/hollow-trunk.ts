import {
  BufferAttribute,
  Color,
  IcosahedronGeometry,
  MathUtils,
  Mesh,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import { Rng } from '../../sim/rng';
import { floraGeometry } from './flora';
import { contactShadow } from './shade';
import { heightShade, kitMaterial, mergeParts, paint } from './shared';

const { lerp, smoothstep } = MathUtils;
const LANE = 0.5;
const COLUMNS = 80;
const ROOT_ROWS = 24;
// Wrap a little past a half cylinder so the flanks stay round at the edges of the screen.
const SIDE_ANGLE = 1.93;

// Cross section of the living bark rolling into the hollow. Each row runs around
// the whole arch, from one buried tip to the other.
const LIP = [
  // outward, depth relative to bark, light
  [0.06, -0.42, 0.06],
  [0.01, -0.21, 0.16],
  [0, -0.09, 0.32],
  [0.015, -0.01, 0.86],
  [0.04, 0.052, 1.85],
  [0.085, 0.1, 2.55],
  [0.135, 0.098, 1.7],
  [0.19, 0.05, 0.96],
  [0.26, -0.01, 0.72],
  [0.32, 0, 1],
] as const;

/**
 * Sweep a single sheet of bark from inside the mouth, over the roots and up
 * the trunk. The side camera sees just past the widest part on either side.
 * Keep those edges in front of the lane until they clear the slide.
 */
export function makeHollowTrunk(
  cx: number,
  radius: number,
  floor: number,
  minY: number,
  maxY: number,
  bark: MeshStandardMaterial,
): Mesh {
  const base = floor - 0.09;
  const height = maxY - base;
  const gap = minY - base;
  const half = 0.35 + 0.43 * radius;
  const crown = gap + 0.17;
  const phase = cx * 1.73;
  const bodyRows = Math.ceil(height * 4);
  const rows = LIP.length - 1 + ROOT_ROWS + bodyRows;
  const g = new PlaneGeometry(1, 1, COLUMNS, rows);
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const color = new BufferAttribute(new Float32Array(pos.count * 3), 3);
  const flare = (h: number) => Math.exp(-1.2 * h);
  const width = (h: number) => radius * (1.08 - (0.08 * h) / height) + 1.23 * flare(h);

  for (let col = 0; col <= COLUMNS; col++) {
    const u = (2 * col) / COLUMNS - 1;
    const a = (u * Math.PI) / 2;
    const rise = Math.cos(a) * (1 + 0.17 * Math.sin(a) ** 2);
    const lean = 0.055 * Math.sin(phase) * rise ** 2;
    const swell = 1 + 0.23 * Math.sin(3 * a + phase);
    const rootTop = (crown + 1.35) * (1 - u * u);
    const side = SIDE_ANGLE * u;

    function vertex(row: number, angle: number, h: number, offset = 0, light = 1) {
      const i = (rows - row) * (COLUMNS + 1) + col;
      const foot = flare(h);
      const twist = angle + 0.075 * Math.sin(1.25 * h + phase);
      const flute = Math.cos(8 * twist + phase) + 0.38 * Math.cos(15 * twist - phase);
      const taper = smoothstep(height - h, 0, 1);
      const relief = (0.043 + 0.04 * foot) * flute * taper;
      const bow = Math.sin(1.8 * h + phase) * (0.03 + 0.09 * foot) * taper;
      const x = (width(h) + bow * Math.sin(angle)) * Math.sin(angle);
      const root = 1 - smoothstep(h, gap + 0.05, gap + 1.35);
      const depth = lerp(radius, 1.23, foot);
      const edge = root * Math.cos(SIDE_ANGLE);
      const curve = (Math.cos(angle) - edge) / (1 - edge);
      const z = LANE * root + (depth - LANE * root + relief) * curve;
      const ground = lerp(0.38, 1, smoothstep(h, 0.04, 0.58));
      const shade = light * ground * (1 + flute * 0.17);
      pos.setXYZ(i, cx + x, base + h, Math.max(z + offset, lerp(-radius, LANE, root)));
      // Cylindrical grain follows the buttresses as they fan out. Keep a single
      // projection even where the surface turns down and into the hollow.
      uv.setXY(
        i,
        (phase % 1) + angle * (radius + 0.23 * foot) * 0.55,
        (h + Math.min(0, offset)) * 0.41,
      );
      color.setXYZ(i, shade, shade * (0.85 + 0.15 * light), shade * (0.95 - 0.07 * light));
    }

    let lipAngle = 0;
    let lipHeight = 0;
    let row = 0;
    for (const [out, depth, light] of LIP) {
      const x = (half + out * swell) * Math.sin(a) + lean;
      lipHeight = (crown + out * swell) * rise * (1 + 0.05 * Math.sin(3 * a));
      lipAngle = Math.asin(MathUtils.clamp(x / width(lipHeight), -0.97, 0.97));
      vertex(row++, lipAngle, lipHeight, depth * swell, light);
    }
    // Open the arch out into the root flare, then straighten the rows as
    // they climb. Adjacent rows share vertices and smooth shading throughout.
    for (let j = 1; j <= ROOT_ROWS; j++) {
      const t = j / ROOT_ROWS;
      vertex(row++, lerp(lipAngle, side, t), lerp(lipHeight, rootTop, t));
    }
    for (let j = 1; j <= bodyRows; j++) {
      vertex(row++, side, lerp(rootTop, height, j / bodyRows));
    }
  }
  g.setAttribute('color', color);
  g.computeVertexNormals();
  const tree = new Mesh(g, bark);
  tree.receiveShadow = true;

  // The rear roots follow the front flare and curl into shadow behind the lane.
  const back = new PlaneGeometry(1, 1, 40, 16);
  const p = back.getAttribute('position');
  const tint = new BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) * Math.PI;
    const h = (p.getY(i) + 0.5) * (crown + 0.32) * Math.cos(a * 0.85);
    const shade = 0.045 + 0.45 * Math.sin(a) ** 6;
    p.setXYZ(i, cx + width(h) * 0.73 * Math.sin(a), base + h, -LANE - 0.035 * Math.cos(a));
    tint.setXYZ(i, shade, shade * 0.8, shade * 0.85);
  }
  back.setAttribute('color', tint);
  back.computeVertexNormals();
  tree.add(new Mesh(back, bark));
  const shadow = contactShadow(0.91);
  shadow.position.set(cx, floor + 0.038, -0.3);
  shadow.scale.set(2 * (radius + 1.55), 1, 3.6);
  tree.add(shadow, ...dressRoots(g, cx, floor, half, bodyRows));
  return tree;
}

/** Small colonies follow the bark itself so they stay attached on either trunk. */
function dressRoots(
  g: PlaneGeometry,
  cx: number,
  floor: number,
  half: number,
  bodyRows: number,
) {
  const rng = new Rng(cx * 731);
  const pos = g.getAttribute('position');
  const pads: BufferGeometry[] = [];
  const trim: BufferGeometry[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - cx;
    const h = pos.getY(i) - floor;
    const z = pos.getZ(i);
    if (h < 0 || h > 0.5 || z < 0.67 || Math.abs(x) < half + 0.1) continue;
    const patch = Math.sin(x * 8 + cx + 6 * h) + Math.cos(x * 14 - 3 * h);
    if (h > 0.18 + 0.14 * patch || rng.next() > 0.56) continue;
    const r = rng.range(0.025, 0.092);
    const pad = new IcosahedronGeometry(r, 1);
    pad.scale(1.5, 0.65, 0.55);
    pad.rotateZ(rng.range(-0.55, 0.55));
    paint(pad, new Color('#b6efeb').multiplyScalar(rng.range(0.75, 1.5)));
    heightShade(pad, -r, r, 0.07);
    pad.translate(cx + x, floor + h, z);
    pads.push(pad);
    if (rng.next() < 0.24) {
      const tuft = floraGeometry(rng, 'grassTuft');
      tuft.scale(0.5, 0.45, 0.46);
      tuft.translate(cx + x, floor + h, z + 0.03);
      trim.push(tuft);
    }
  }
  // Place the shelves in staggered clusters where the trunk begins to flare.
  const side = Math.sin(cx * 1.73) > 0 ? 1 : -1;
  const cluster: [across: number, row: number, radius: number][] =
    side > 0
      ? [
          [0.61, 0, 0.18],
          [0.47, -2, 0.1],
          [0.55, 0, 0.12],
        ]
      : [
          [0.51, 2, 0.23],
          [0.62, 2, 0.14],
          [0.43, 2, 0.115],
          [0.55, -3, 0.085],
        ];
  for (const [u, step, r] of cluster) {
    const col = Math.round(((1 + side * u) * COLUMNS) / 2);
    const i = (bodyRows - step) * (COLUMNS + 1) + col;
    const cap = shelf(i);
    cap.rotateZ(rng.range(-0.24, 0.24));
    cap.scale(r, r, r);
    cap.translate(pos.getX(i), pos.getY(i), pos.getZ(i) + 0.02);
    trim.push(cap);
  }
  const detail = new Mesh(
    mergeParts(trim),
    kitMaterial('root trim', { vertexColors: true, rim: 0.04 }),
  );
  detail.receiveShadow = true;
  if (!pads.length) return [detail];
  const moss = mergeParts(pads);
  const p = moss.getAttribute('position');
  const uv = new BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, p.getX(i), p.getY(i) - 0.6 * p.getZ(i));
  }
  moss.setAttribute('uv', uv);
  const carpet = new Mesh(
    moss,
    kitMaterial('root moss', { map: 'moss', vertexColors: true, rim: 0.025 }),
  );
  carpet.receiveShadow = true;
  return [detail, carpet];
}

/** Bracket fungus with a honey-colored edge and a shaded underside. */
function shelf(phase: number) {
  const cap = new SphereGeometry(1, 24, 14);
  const p = cap.getAttribute('position');
  const color = new BufferAttribute(new Float32Array(p.count * 3), 3);
  const umber = new Color('#843c23');
  const rust = new Color('#d86324');
  const honey = new Color('#ffdfa0');
  const tint = new Color();
  for (let j = 0; j < p.count; j++) {
    const y = p.getY(j);
    tint.copy(honey).lerp(y < 0 ? umber : rust, smoothstep(Math.abs(y), 0.12, 0.68));
    color.setXYZ(j, tint.r, tint.g, tint.b);
    p.setY(j, y * 0.33 + 0.09 * Math.sin(4 * p.getX(j) + phase));
  }
  cap.setAttribute('color', color);
  cap.computeVertexNormals();
  return cap;
}
