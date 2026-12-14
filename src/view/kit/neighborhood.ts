import {
  AdditiveBlending,
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { LevelDef } from '../../sim/level';
import { Rng } from '../../sim/rng';
import { taperTube } from '../enemies/toon';
import { applyStylized } from '../materials';
import { FX_LAYER } from '../post';
import { contactShadow } from './shade';
import { heightShade, kitTexture, mergeParts, paint } from './shared';

const beam = '#632e29';
const red = '#c14329';
const gold = '#ffa84b';
const tile = '#355575';

/** Project grain across the whole block so the pattern doesn't restart at every joint. */
function streetMaterial(paved: boolean) {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: paved ? 0.64 : 0.72 });
  const texture = kitTexture(paved ? 'stone' : 'oak');
  if (texture)
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrain = { value: texture };
      shader.vertexShader =
        'varying vec3 blockPos;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
      #ifdef USE_INSTANCING
        blockPos=(instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        blockPos=transformed;
      #endif`,
        );
      shader.fragmentShader =
        'varying vec3 blockPos;\nuniform sampler2D uGrain;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      vec2 p=vec2(blockPos.x+blockPos.z*0.23,blockPos.y-blockPos.z);
      float grain=texture2D(uGrain,p*vec2(0.36,0.28)).g;
      float fleck=texture2D(uGrain,p.yx*1.43).g;
      diffuseColor.rgb *= clamp(0.72 + 1.34*grain+0.65*fleck,0.68,1.36);
      #ifdef USE_INSTANCING
        // Cool shadows between pools of sunshine on the lane.
        float pool = sin(p.x*1.6+p.y*0.67)+0.52*cos(p.x*3.4-p.y+grain*4.0);
        float sun = smoothstep(-0.6,0.45,pool);
        vec3 tint=mix(vec3(0.37,0.46,0.67),vec3(1.16,1.05,0.94),sun);
        float top=smoothstep(-0.16,0.0,blockPos.y);
        diffuseColor.rgb *= mix(vec3(0.52,0.63,0.84),tint,top);
        diffuseColor.rgb *= 0.58+0.42*smoothstep(-3.8,-0.5,blockPos.z);
      #endif`,
        );
    };
  applyStylized(mat, { rimStrength: paved ? 0.025 : 0.075, wrap: paved ? 0.17 : 0.25 });
  return mat;
}

/** Stagger the joints and vary the glaze without baking thousands of individual meshes. */
function pave(root: Group, start: number, end: number, rng: Rng) {
  const stone = new RoundedBoxGeometry(1, 0.36, 0.68, 1, 0.052);
  paint(stone, '#ffffff');
  heightShade(stone, -0.18, 0.15, 0.46);
  const mat = streetMaterial(true);
  const matrix = new Matrix4();
  const color = new Color();
  for (let left = start; left < end; left += 16) {
    const right = Math.min(end, left + 16);
    const stones = new InstancedMesh(stone, mat, 320);
    let count = 0;
    for (let row = -5; row < 8; row++) {
      const wall = row < 0;
      const tone = wall
        ? '#5a5574'
        : row === 0
          ? left < 205
            ? '#df9f67'
            : '#aa8392'
          : left < 205
            ? '#d59e79'
            : '#6b6595';
      for (let x = left; x < right;) {
        let w = rng.range(0.78, 1.45);
        if (right - x < w + 0.46) w = right - x;
        const y = wall ? -0.14 + row * 0.46 : -0.18;
        const z = wall ? 0.99 : 1.15 - row * 0.68;
        matrix.makeScale(w - 0.009, wall ? 1.26 : 1, 0.99);
        matrix.setPosition(x + w / 2, y, z);
        stones.setMatrixAt(count, matrix);
        color.set(tone).multiplyScalar(rng.range(0.8, 1.14) * (wall ? 1 + row * 0.16 : 1));
        stones.setColorAt(count++, color);
        x += w;
      }
    }
    stones.count = count;
    stones.receiveShadow = true;
    root.add(stones);
  }
}

/** Shop facades, open balconies and lantern strings, batched by block for culling. */
export function buildNeighborhood(level: LevelDef) {
  const root = new Group();
  const rng = new Rng(325);
  const shadow = contactShadow(0.77);
  // Screen-facing warm falloff also works on the low preset without bloom.
  const haloGeo = new PlaneGeometry(1, 1, 14, 14);
  paint(haloGeo, '#ffffff');
  const pos = haloGeo.getAttribute('position');
  const glowColors = haloGeo.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const f = Math.max(0, 1 - 2 * Math.hypot(pos.getX(i), pos.getY(i))) ** 3;
    glowColors.setXYZ(i, 1.75 * f, 0.51 * f, 0.09 * f);
  }
  const haloMat = new MeshBasicMaterial({
    vertexColors: true,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  function halo(x: number, y: number, z: number, w: number, h: number, flat = false) {
    const mesh = new Mesh(haloGeo, haloMat);
    mesh.layers.set(FX_LAYER);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, 1);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    root.add(mesh);
  }
  function shade(x: number, z: number, size: number) {
    const mesh = shadow.clone();
    mesh.scale.set(size, 1, size * 0.72);
    mesh.position.set(x, 0.012, z);
    root.add(mesh);
  }
  const blocks = new Map<number, { frame: BufferGeometry[]; lights: BufferGeometry[] }>();
  function add(g: BufferGeometry, color: string, x: number, y: number, z: number, lit = false) {
    const id = Math.floor(x / 18);
    const block = blocks.get(id) ?? { frame: [], lights: [] };
    blocks.set(id, block);
    const parts = lit ? block.lights : block.frame;
    parts.push(paint(g.translate(x, y, z), color));
    if (!lit) {
      g.computeBoundingBox();
      const bounds = g.boundingBox;
      if (bounds) heightShade(g, bounds.min.y, bounds.max.y, 0.54);
    }
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    lit = false,
  ) {
    add(new BoxGeometry(w, h, d), color, x, y, z, lit);
  }
  function lantern(x: number, y: number, z: number) {
    halo(x, y, z + 0.25, x > 200 ? 2.1 : 1.43, x > 200 ? 2.5 : 1.72);
    if (y < 2) halo(x, 0.013, z + 0.29, 3.8, 3.7, true);
    // A hot paper center fading to vermilion at the ribs and caps.
    const paper = new SphereGeometry(0.24, 16, 16).scale(1, 1.32, 1);
    add(paper, '#ff6433', x, y, z, true);
    const pos = paper.getAttribute('position');
    const colors = paper.getAttribute('color');
    const tint = new Color();
    for (let i = 0; i < pos.count; i++) {
      const dy = pos.getY(i) - y;
      const light = Math.max(0, (pos.getZ(i) - z) / 0.24) ** 2;
      tint.setRGB(0.87 + light * 2, 0.04 + light * 0.53, 0.01 + light * 0.08);
      tint.multiplyScalar(0.88 + 0.12 * Math.cos(68 * dy));
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
    for (const side of [-1, 1]) {
      add(new CylinderGeometry(0.15, 0.15, 0.085, 10), beam, x, y + side * 0.29, z);
      add(new CylinderGeometry(0.21, 0.21, 0.028, 12), gold, x, y + side * 0.17, z, true);
    }
    for (let i = -1; i <= 1; i++)
      add(
        new CylinderGeometry(0.011, 0.021, 0.15, 6).rotateZ(i * 0.18),
        i === 0 ? gold : red,
        x + i * 0.027,
        y - 0.419,
        z,
      );
    add(new SphereGeometry(0.045, 10, 6), gold, x, y - 0.35, z, true);
  }

  // A curved apron of barrel tiles below a flat, walkable ridge.
  function roof(x: number, y: number, z: number, w: number) {
    box(x, y - 0.23, z - 1.6, w, 0.27, 3.2, beam);
    box(x, y - 0.26, z, w, 0.055, 0.08, gold);
    box(x, y - 0.09, z - 1.6, w, 0.18, 3.2, '#23364e');
    const n = Math.ceil(w / 0.29);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      const ridge = new CylinderGeometry(0.113, 0.113, 3.28, 10).rotateX(Math.PI / 2);
      const height = y - 0.09 + 0.12 * (2 * u) ** 8;
      add(ridge, i % 3 === 0 ? '#466785' : tile, x + w * u, height, z - 1.56);
      add(
        new CylinderGeometry(0.077, 0.077, 0.04, 10).rotateX(Math.PI / 2),
        '#64869a',
        x + w * u,
        height,
        z + 0.09,
      );
      if (i % 4 === 0) add(new SphereGeometry(0.037, 8, 5), gold, x + w * u, height, z + 0.11);
    }
  }

  function shop(x: number, h: number, z: number, w: number) {
    const floors = Math.max(1, Math.floor(h / 2.6));
    const cool = Math.floor(x) % 3 === 0;
    const plaster = cool ? '#8db4ae' : '#e1a275';
    const curtain = cool ? '#a13236' : '#256072';
    box(x, h / 2 - 0.15, z - 1.65, w - 0.16, h - 0.2, 3.3, plaster);
    box(x, 0.25, z, w, 0.5, 0.16, beam);
    const bays = Math.round(w / 2.2);
    const step = (w - 0.5) / bays;
    for (let i = 0; i <= bays; i++) {
      const post = x + (i - bays / 2) * step;
      box(post, h / 2, z, 0.19, h, 0.26, beam);
      if (i === bays) continue;
      for (let j = 0; j < floors; j++) {
        const y = ((j + 0.5) * h) / floors;
        const cx = post + step / 2;
        if (j === 0 && i === Math.floor(bays / 2)) {
          const top = Math.min(2.8, h / floors - 0.45);
          box(cx, top / 2, z + 0.1, step, top, 0.12, '#41232b');
          for (let k = -3; k <= 3; k++) {
            box(cx + (k * step) / 8, top / 2, z + 0.18, 0.06, top, 0.08, beam);
          }
          box(cx, top, z + 0.22, step + 0.2, 0.1, 0.45, beam);
          for (const side of [-1, 1]) {
            const center = cx + (side * step) / 4;
            box(center, top - 0.48, z + 0.36, step * 0.46, 0.94, 0.06, curtain);
            box(center, top - 0.84, z + 0.4, step * 0.46, 0.04, 0.04, gold);
            add(
              new BoxGeometry(0.24, 0.24, 0.04).rotateZ(Math.PI / 4),
              gold,
              center,
              top - 0.46,
              z + 0.41,
            );
          }
          continue;
        }
        box(cx, y, z + 0.03, step - 0.32, 1.55, 0.12, beam);
        const pane = new PlaneGeometry(step - 0.46, 1.37, 8, 8);
        add(pane, rng.next() < 0.5 ? '#ff992e' : '#ffc365', cx, y, z + 0.12, true);
        const coords = pane.getAttribute('uv');
        const colors = pane.getAttribute('color');
        for (let k = 0; k < coords.count; k++) {
          const d = Math.hypot(coords.getX(k) - 0.5, coords.getY(k) - 0.41);
          const hot = Math.max(0, 1 - 1.45 * d);
          colors.setXYZ(
            k,
            0.48 + 1.36 * hot,
            colors.getY(k) * (0.32 + 1.33 * hot),
            0.025 + 0.22 * hot * hot,
          );
        }
        for (const offset of [-1, 0, 1]) {
          box(cx + (offset * (step - 0.46)) / 4, y, z + 0.14, 0.045, 1.4, 0.04, beam);
          box(cx, y + offset * 0.34, z + 0.14, step - 0.4, 0.045, 0.04, beam);
        }
        box(cx, y - 0.82, z + 0.13, step, 0.11, 0.35, red);
      }
    }
    for (let i = 1; i <= floors; i++) roof(x, (h * i) / floors, z + 0.46, w);
    for (const side of [-1, 1]) lantern(x + side * (w / 2 - 0.42), h - 0.74, z + 0.32);
  }

  function blossom(x: number, y: number, z: number, r: number, color: string) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      add(
        new SphereGeometry(1, 6, 4).scale(0.43 * r, 0.59 * r, 0.22 * r).rotateZ(a),
        color,
        x - Math.sin(a) * r * 0.55,
        y + Math.cos(a) * r * 0.55,
        z,
      );
    }
    add(new SphereGeometry(0.31 * r, 7, 4), '#ffc55b', x, y, z + 0.24 * r);
  }

  function pot(x: number, z: number, s: number) {
    shade(x, z, s * 1.55);
    const shape = [
      [0.01, 0],
      [0.26, 0],
      [0.37, 0.22],
      [0.34, 0.39],
      [0.275, 0.46],
      [0.31, 0.5],
      [0.25, 0.53],
      [0.01, 0.47],
    ];
    add(
      new LatheGeometry(
        shape.map(([r = 0, h = 0]) => new Vector2(r * s, h * s)),
        16,
      ),
      rng.next() < 0.5 ? '#217687' : '#bd5338',
      x,
      0,
      z,
    );
    add(new CylinderGeometry(0.36 * s, 0.36 * s, 0.034 * s, 16), '#fac275', x, 0.33 * s, z);
    for (let i = 0; i < 18; i++) {
      const angle = i * 2.4;
      const radius = rng.range(0.14, 0.41) * s;
      const h = rng.range(0.18, 0.45) * s;
      const dx = radius * Math.cos(angle),
        dz = radius * Math.sin(angle);
      const leaf = new SphereGeometry(1, 7, 5)
        .scale(0.135 * s, h, 0.036 * s)
        .rotateZ((-radius * 2.2) / s)
        .rotateY(-angle);
      add(leaf, i % 3 === 0 ? '#a7bc42' : '#309764', x + dx, 0.57 * s + h * 0.45, z + dz);
      if (i % 2 === 1)
        blossom(
          x + dx * 1.41,
          0.54 * s + h,
          z + dz * 1.41,
          0.127 * s,
          i % 3 ? '#ff5677' : '#fff6c4',
        );
    }
  }

  function crate(x: number, z: number) {
    shade(x, z, 2.3);
    for (let i = 0; i < 3; i++) box(x, 0.1 + i * 0.195, z, 1.32, 0.175, 0.93, '#bb7040');
    for (const side of [-1, 1])
      box(x + side * 0.54, 0.31, z + 0.49, 0.12, 0.62, 0.1, '#8f482f');
    for (let tier = 0; tier < 2; tier++)
      for (let i = 0; i < 5 - tier; i++)
        for (let j = 0; j < 3 - tier; j++) {
          add(
            new SphereGeometry(0.136, 10, 7),
            rng.next() < 0.4 ? '#ffb426' : '#ef5422',
            x + 0.25 * (i - 2 + tier / 2),
            0.62 + tier * 0.19,
            z + 0.26 * (j - 1 + tier / 2),
          );
        }
  }

  function dock(left: number, right: number, h: number) {
    const n = Math.ceil((right - left) / 0.4);
    const step = (right - left) / n;
    for (let i = 0; i < n; i++) {
      add(
        new RoundedBoxGeometry(step - 0.012, 0.16, 2.44, 1, 0.03),
        i % 3 === 0 ? '#eea756' : '#bd7547',
        left + (i + 0.5) * step,
        h - 0.08,
        -0.34,
      );
    }
    box((left + right) / 2, h - 0.24, 0.45, right - left, 0.22, 0.26, beam);
    const rope = new CatmullRomCurve3([
      new Vector3(0.33, 0.41, 0),
      new Vector3((right - left) / 2, 0.1, 0),
      new Vector3(right - left - 0.33, 0.41, 0),
    ]);
    add(new TubeGeometry(rope, 18, 0.032, 7), '#f9c37c', left, h, -1.31);
    for (const x of [left + 0.33, right - 0.33]) {
      add(
        new BoxGeometry(0.15, 1.24, 0.18).rotateZ(x < left + 1 ? -0.73 : 0.73),
        '#864632',
        x + (x < left + 1 ? 0.42 : -0.42),
        h - 0.62,
        0.46,
      );
      for (const z of [-1.31, 0.56]) {
        const top = z > 0 ? h - 0.16 : h + 0.61;
        add(new CylinderGeometry(0.146, 0.19, top + 2, 12), '#945133', x, top / 2 - 1, z);
        for (let j = 0; j < 3; j++)
          add(
            new CylinderGeometry(0.17, 0.17, 0.057, 12),
            '#f7c97e',
            x,
            top - 0.11 - j * 0.061,
            z,
          );
      }
    }
  }

  // Only the water uses the forest terrain kit. Every landing follows its collider.
  const terrain = level.colliders.filter((c) => c.kind === 'hazard');
  for (const c of level.colliders) {
    if (c.kind === 'slope') continue;
    const { minX, maxX, minY, maxY } = c.box;
    const x = (minX + maxX) / 2,
      w = maxX - minX;
    if (c.kind === 'solid') {
      if (minY === 0) shop(x, maxY, 0.65, w);
      else if (maxY === 0) {
        pave(root, minX, maxX, rng);
        box(x, -3.13, -1.2, w, 5.74, 5.01, '#262237');
        box(x, -0.37, 1.36, w, 0.055, 0.03, '#aa734d');
      } else if (maxY > 0) {
        shop(x, 6.6, 0.88, w);
        box(x, -3, -1, w, 6, 4, beam);
        const edge = x < 0 ? maxX : minX;
        for (let i = 0; i < 9; i++) box(edge, 1.33, -2.24 + i * 0.35, 0.11, 2.66, 0.26, beam);
        lantern(edge, 2.33, 1.32);
      }
      continue;
    }
    if (c.kind !== 'oneway') continue;
    if (x > 76 && x < 126 && maxY < 2) {
      dock(minX, maxX, maxY);
      continue;
    }
    roof(x, maxY, 0.58, w);
    for (const post of [minX + 0.36, maxX - 0.36]) {
      box(post, maxY * 0.5 - 0.46, -2, 0.2, maxY + 0.92, 0.24, red);
      for (const h of [0.16, 0.42, maxY - 0.76]) box(post, h, -2, 0.24, 0.067, 0.28, gold);
      box(post, maxY - 0.5, -2, 0.33, 0.24, 0.33, gold);
      add(new BoxGeometry(0.15, 0.15, 1.96).rotateX(-0.54), beam, post, maxY - 0.83, -1.22);
      if (maxY > 2.2) lantern(post, maxY - 0.73, -0.46);
    }
  }

  for (const x of [
    1.3, 8.7, 17, 25, 40.4, 57.9, 65.4, 74.4, 127, 136, 152, 165.5, 178, 192.5, 206.5, 215, 225,
    233.6, 244.3, 253.4, 264, 271, 280, 305, 313,
  ]) {
    if (x > 210 && x < 270) crate(x, -1.95);
    else pot(x, -2.1, 1.13);
    pot(x + 0.84, -1.69, rng.range(0.55, 0.86));
  }

  // Trailing vines break up the cutaway edge. Keep foliage below the play surface.
  for (let x = 0.3; x < 319; x += rng.range(3.2, 7.4)) {
    if (x > 75 && x < 127) continue;
    const vines = rng.int(2, 7);
    const hue = rng.next() < 0.5 ? '#359077' : '#7eab42';
    for (let j = 0; j < vines; j++) {
      const base = x + 0.21 * j;
      const n = rng.int(3, 16);
      const offset = rng.range(-0.14, 0.12);
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        const dx = base + side * 0.056 + 0.08 * Math.sin(i * 0.53 + j);
        const dy = -0.29 + offset - i * 0.072;
        const size = rng.range(0.82, 1.19) - (i / n) * 0.54;
        const leaf = new SphereGeometry(1, 7, 4)
          .scale(0.083 * size, 0.142 * size, 0.04)
          .rotateZ(side * rng.range(0.34, 1.14));
        add(leaf, rng.next() < 0.57 ? '#236055' : hue, dx, dy, 1.56 + 0.03 * j);
        if (rng.next() < 0.105) blossom(dx, dy, 1.76, rng.range(0.06, 0.106), '#ffb4bc');
      }
    }
  }

  // The cherry boughs are behind the play lane, so even the tallest jumps stay clear.
  for (const [x, y, dir] of [
    [0, 3.2, 1],
    [74, 3.5, -1],
    [129, 3.4, 1],
    [278, 4.3, -1],
    [287, 3.7, 1],
    [305, 4.96, -1],
  ] as const) {
    const z = -4.4;
    const branch = new CatmullRomCurve3([
      new Vector3(0, -y - 0.8, 0),
      new Vector3(0.18 * dir, -1, 0),
      new Vector3(1.28 * dir, 0.39, 0),
      new Vector3(2.82 * dir, 0.8, 0),
      new Vector3(3.73 * dir, 1.45, 0),
    ]);
    add(
      taperTube(branch, (t) => 0.24 * (1 - t) ** 0.78),
      '#572832',
      x,
      y,
      z,
    );
    for (let j = 0; j < 10; j++) {
      const start = branch.getPoint(0.42 + 0.056 * j);
      const end = start
        .clone()
        .add(
          new Vector3(dir * rng.range(-1.22, 0.88), rng.range(0.41, 1.8), rng.range(-0.7, 0.5)),
        );
      const twig = new CatmullRomCurve3([
        start,
        start
          .clone()
          .lerp(end, 0.7)
          .add(new Vector3(0.2, 0, 0)),
        end,
      ]);
      add(
        taperTube(twig, (t) => 0.086 * (1 - t), { tubular: 10, radial: 6 }),
        '#64323a',
        x,
        y,
        z,
      );
      for (let k = 0; k < 16; k++) {
        const dx = rng.range(-0.72, 0.72),
          dy = rng.range(-0.25, 0.25) - dx * dx * 0.36;
        const shade = dy > 0 ? '#ffd7dc' : dy < -0.15 ? '#cc5082' : '#ff89a9';
        const bx = x + end.x + dx,
          by = y + end.y + dy,
          bz = z + end.z + rng.range(-0.23, 0.23);
        add(
          new SphereGeometry(rng.range(0.14, 0.29), 8, 6).scale(1, 0.72, 1),
          shade,
          bx,
          by,
          bz,
        );
        if (k % 2 === 0) blossom(bx, by - 0.072, bz + 0.22, rng.range(0.08, 0.16), '#ffccda');
      }
    }
  }

  // Catenaries frame the shopping streets. Leave the canal and skyline open.
  for (const [start, h] of [
    [0, 5.1],
    [41, 5.6],
    [205, 6.1],
    [235, 5.3],
    [264, 6.3],
  ] as const) {
    const z = -3.3;
    const points = [];
    for (let i = 0; i <= 12; i++) {
      const y = h - 1.14 * Math.sin((i * Math.PI) / 12);
      points.push(new Vector3(i, y, 0));
      if (i % 3 === 1) lantern(start + i, y - 0.33, z);
    }
    for (const x of [start, start + 12]) {
      box(x, h / 2, z, 0.16, h + 0.35, 0.16, beam);
      box(x, h + 0.17, z, 0.22, 0.12, 0.22, gold);
    }
    add(new TubeGeometry(new CatmullRomCurve3(points), 24, 0.023, 5), beam, start, 0, z);
  }

  // Low lacquer rails and lamps keep the center of the courtyard clear for Sable.
  for (let i = 0; i <= 12; i++) {
    const x = 275 + i * 3.5;
    box(x, 0.46, -3.16, 0.25, 0.94, 0.25, red);
    box(x, 0.92, -3.16, 0.33, 0.09, 0.33, gold);
    if (i % 2 === 0) lantern(x, 1.29, -3.16);
  }
  for (const y of [0.29, 0.66]) box(296, y, -3.16, 42, 0.105, 0.13, red);
  const center = 282;
  for (const side of [-1, 1]) {
    box(center + side * 2.1, 2.36, -4.8, 0.42, 4.72, 0.42, red);
    lantern(center + side * 2.66, 3.96, -4.8);
  }
  roof(center, 4.74, -3.8, 6.4);
  roof(center, 5.24, -3.8, 4.8);
  box(center, 4.12, -4.8, 0.18, 0.75, 0.18, beam);
  const bell = [
    [0.01, 1.93],
    [1.07, 1.93],
    [1.07, 2.05],
    [0.9, 2.13],
    [0.73, 2.54],
    [0.68, 3.43],
    [0.5, 3.76],
    [0.17, 3.87],
    [0.01, 3.9],
  ];
  add(
    new LatheGeometry(
      bell.map(([r, h]) => new Vector2(r, h)),
      32,
    ),
    '#ba7531',
    center,
    0,
    -4.8,
  );
  for (const y of [2.33, 2.45, 3.38])
    add(
      new CylinderGeometry(y > 3 ? 0.71 : 0.82, y > 3 ? 0.71 : 0.84, 0.062, 32),
      gold,
      center,
      y,
      -4.8,
    );
  const material = streetMaterial(false);
  const glow = new MeshBasicMaterial({ vertexColors: true });
  for (const { frame, lights } of blocks.values()) {
    if (frame.length) {
      const mesh = new Mesh(mergeParts(frame, { indexed: true }), material);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    if (lights.length) root.add(new Mesh(mergeParts(lights, { indexed: true }), glow));
  }
  return { root, terrain };
}
