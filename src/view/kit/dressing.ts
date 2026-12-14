import {
  Color,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { LevelDef } from '../../sim/level';
import { Rng } from '../../sim/rng';
import { makeBramble } from './bramble';
import { MushroomCottage } from './cottage';
import {
  floraGeometry,
  floraMaterial,
  makeBigMushroom,
  makeGlowMushroom,
  type FloraKind,
} from './flora';

import { makeLog } from './log';
import { rockGeometry } from './rock';
import { kitMaterial } from './shared';
import { makeTree } from './tree';

const PETALS = ['#ffd15a', '#ff9d9a', '#d4a5ff', '#fffdfa', '#fffdfa'];
const FLORA: readonly FloraKind[] = ['fern', 'mushroom', 'bush', 'grassTuft', 'flower'];

type DressingItem = LevelDef['dressing'][number];

function isFlora(kind: string): kind is FloraKind {
  return (FLORA as readonly string[]).includes(kind);
}

class Dressing extends Group {
  readonly cottages: MushroomCottage[] = [];

  update(x: number, y: number, dt: number) {
    for (const cottage of this.cottages) cottage.update(x, y, dt);
  }
}

/**
 * Scenery from level data. Small repeated kinds (flora, rocks) become one InstancedMesh per kind
 * with per-instance rotation, scale and tint; trees, logs and big mushrooms are built one by one.
 */
export function buildDressing(
  items: LevelDef['dressing'],
  rng: Rng,
  sections: LevelDef['sections'] = [],
): Dressing {
  const root = new Dressing();
  root.name = 'dressing';
  const autumn = (x: number) =>
    sections.some((s) => s.mood === 'gauntlet' && x >= s.fromX && x < s.toX);
  const groups = new Map<string, DressingItem[]>();
  for (const it of items) {
    const list = groups.get(it.kind) ?? [];
    list.push(it);
    groups.set(it.kind, list);
  }

  for (const [kind, list] of groups) {
    if (isFlora(kind) || kind === 'rock') {
      const geo: BufferGeometry = isFlora(kind)
        ? floraGeometry(new Rng(rng.int(1, 1 << 30)), kind)
        : rockGeometry(new Rng(rng.int(1, 1 << 30)), 1);
      const mat: Material = isFlora(kind)
        ? floraMaterial(kind)
        : kitMaterial('rock', { color: '#c9c3b8', map: 'stone' });
      // Cull distant thickets as a group instead of drawing the whole forest.
      if (kind === 'bush' || kind === 'grassTuft' || kind === 'flower' || kind === 'fern') {
        const strips = new Map<number, DressingItem[]>();
        for (const item of list) {
          const strip = Math.floor(item.x / 24);
          const items = strips.get(strip) ?? [];
          items.push(item);
          strips.set(strip, items);
        }
        for (const strip of strips.values()) root.add(instanced(kind, geo, mat, strip, autumn));
      } else root.add(instanced(kind, geo, mat, list));
      continue;
    }
    for (const it of list) {
      const r = new Rng(it.seed);
      let obj: Object3D;
      if (kind === 'tree') {
        obj = makeTree(r, {
          height: 9 * it.scale,
          trunkRadius: 0.55 * it.scale,
          lean: r.range(-0.27, 0.27),
          autumn: autumn(it.x),
        });
      } else if (kind === 'cottage') {
        const cottage = new MushroomCottage();
        root.cottages.push(cottage);
        obj = cottage;
      } else if (kind === 'log') {
        const radius = 0.32 * it.scale;
        obj = makeLog(r, 3 * it.scale, radius);
        obj.position.y = radius;
        const g = new Group();
        g.add(obj);
        obj = g;
      } else if (kind === 'bigMushroom') {
        obj = makeBigMushroom(r, it.scale);
      } else if (kind === 'glowMushroom') {
        obj = makeGlowMushroom(r, it.scale);
      } else if (kind === 'bramble') {
        obj = makeBramble(r, it.scale);
      } else {
        continue;
      }
      obj.position.set(it.x, it.y, it.z);
      if (kind !== 'tree' && kind !== 'cottage') obj.rotation.y = r.range(-0.4, 0.4);
      obj.userData.kind = kind;
      root.add(obj);
    }
  }
  return root;
}

function instanced(
  kind: string,
  geo: BufferGeometry,
  mat: Material,
  list: DressingItem[],
  autumn?: (x: number) => boolean,
): InstancedMesh {
  const mesh = new InstancedMesh(geo, mat, list.length);
  mesh.name = kind;
  mesh.userData.kind = kind;
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const c = new Color();
  list.forEach((it, i) => {
    const r = new Rng(it.seed);
    const s = it.scale * r.range(0.85, 1.15);
    if (kind === 'bush') {
      q.setFromEuler(e.set(-0.2, r.range(-0.44, 0.44), r.range(-0.19, 0.19)));
      m.compose(
        new Vector3(it.x, it.y - 0.14 * s, it.z),
        q,
        new Vector3(1.38 * s, 0.96 * s, s),
      );
      mesh.setMatrixAt(i, m);
      c.set(autumn?.(it.x) ? '#ff7c54' : '#89c4ba').multiplyScalar(r.range(0.55, 1.15));
      mesh.setColorAt(i, c);
      return;
    }
    if (kind === 'flower') {
      // Keep the face of the bloom visible, with a mix of nodding and upright stems.
      q.setFromEuler(e.set(r.range(-0.35, 0.26), r.range(-1.3, 1.3), r.range(-0.48, 0.48)));
      m.compose(new Vector3(it.x, it.y, it.z), q, new Vector3(s, s * r.range(0.63, 1.06), s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(PETALS[r.int(0, PETALS.length)] ?? '#ffffff'));
      return;
    }
    q.setFromEuler(e.set(0, r.range(0, Math.PI * 2), 0));
    m.compose(new Vector3(it.x, it.y, it.z), q, new Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
    const k = r.range(0.82, 1.2);
    mesh.setColorAt(i, c.setRGB(k * r.range(0.74, 1.24), k, k * r.range(0.8, 1.4)));
  });
  mesh.castShadow = kind === 'rock';
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
