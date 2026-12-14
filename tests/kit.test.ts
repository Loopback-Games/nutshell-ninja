import {
  Box3,
  InstancedMesh,
  Mesh,
  Raycaster,
  Texture,
  Vector3,
  type Object3D,
  type Vector2,
} from 'three';
import { describe, expect, it } from 'vitest';
import { sandbox } from '../src/levels/sandbox';
import { groundAt, scatterForest, scatterMood } from '../src/levels/scatter';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import { oneway, solid, type LevelDef } from '../src/sim/level';
import { Rng } from '../src/sim/rng';
import { buildDressing } from '../src/view/kit/dressing';
import { makeFlora } from '../src/view/kit/flora';
import { buildGround, GROUND_BACK_Z, type GroundTextures } from '../src/view/kit/ground';
import { makeLog } from '../src/view/kit/log';
import { makeRock } from '../src/view/kit/rock';
import { makeTree } from '../src/view/kit/tree';

function positions(root: Object3D): number[] {
  const out: number[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o instanceof Mesh) {
      const a = o.geometry.getAttribute('position');
      out.push(a.count);
      for (let i = 0; i < a.count; i += 7) {
        const v = new Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
        out.push(Math.round(v.x * 1e4), Math.round(v.y * 1e4), Math.round(v.z * 1e4));
      }
    }
  });
  return out;
}

const textures = (): GroundTextures => ({
  dirt: new Texture(),
  moss: new Texture(),
  bark: new Texture(),
  leaf_litter: new Texture(),
  stone: new Texture(),
});

describe('forest kit', () => {
  it('kit is deterministic', () => {
    const o = { height: 9, trunkRadius: 0.6, lean: 0.1 };
    const a = positions(makeTree(new Rng(3), o));
    const b = positions(makeTree(new Rng(3), o));
    const c = positions(makeTree(new Rng(4), o));
    expect(a.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('trees are about as tall as asked and stand on y=0', () => {
    const box = new Box3().setFromObject(
      makeTree(new Rng(5), { height: 9, trunkRadius: 0.6, lean: 0 }),
    );
    expect(box.min.y).toBeLessThan(0.05);
    expect(box.max.y).toBeGreaterThan(9 * 0.85);
    expect(box.max.y).toBeLessThan(9 * 1.25);
  });

  it('every flora kind, rock and log builds', () => {
    for (const k of ['fern', 'mushroom', 'bush', 'grassTuft', 'flower'] as const) {
      const box = new Box3().setFromObject(makeFlora(new Rng(1), k));
      expect(box.isEmpty(), k).toBe(false);
      expect(box.min.y, k).toBeGreaterThan(-0.2);
    }
    expect(new Box3().setFromObject(makeRock(new Rng(1), 1)).isEmpty()).toBe(false);
    const log = new Box3().setFromObject(makeLog(new Rng(1), 3, 0.3));
    expect(log.max.x - log.min.x).toBeCloseTo(3, 0);
  });

  it('ground covers colliders', () => {
    const ground = buildGround(sandbox.colliders, textures());
    const box = new Box3().setFromObject(ground);
    for (const c of sandbox.colliders) {
      if (c.kind !== 'solid') continue;
      expect(box.min.x).toBeLessThanOrEqual(c.box.minX + 1e-6);
      expect(box.max.x).toBeGreaterThanOrEqual(c.box.maxX - 1e-6);
      expect(box.min.y).toBeLessThanOrEqual(c.box.minY + 1e-6);
      expect(box.max.y).toBeGreaterThanOrEqual(c.box.maxY - 1e-6);
    }
    expect(box.max.z).toBeGreaterThan(0.5);
  });

  it('the ground surface sits on the collider tops', () => {
    const ground = buildGround(sandbox.colliders, textures());
    ground.updateMatrixWorld(true);
    // Every solid's top is matched by a walkable surface within a few centimeters.
    const solids = ground.children.filter((o) => o.userData.collider === 'solid');
    expect(solids.length).toBe(sandbox.colliders.filter((c) => c.kind === 'solid').length);
    for (const s of solids) {
      const b = new Box3().setFromObject(s);
      const top = s.userData.top as number;
      expect(Math.abs(b.max.y - top)).toBeLessThan(0.08);
    }
  });

  it('batches dense dressing into strips that can be culled independently', () => {
    const items: LevelDef['dressing'] = Array.from({ length: 500 }, (_, i) => ({
      kind: 'fern',
      x: i * 0.3,
      y: 0,
      z: -2,
      scale: 1,
      seed: i,
    }));
    const root = buildDressing(items, new Rng(1));
    const inst: InstancedMesh[] = [];
    root.traverse((o) => {
      if (o instanceof InstancedMesh) inst.push(o);
    });
    expect(inst).toHaveLength(7);
    expect(inst.reduce((n, batch) => n + batch.count, 0)).toBe(500);
    expect(new Set(inst.map((batch) => batch.geometry)).size).toBe(1);
    for (const batch of inst) {
      const box = new Box3().setFromObject(batch);
      expect(box.max.x - box.min.x).toBeLessThan(26);
    }
  });

  it('dressing groups kinds and builds trees individually', () => {
    const items: LevelDef['dressing'] = [
      { kind: 'fern', x: 0, y: 0, z: -2, scale: 1, seed: 1 },
      { kind: 'mushroom', x: 1, y: 0, z: -2, scale: 1, seed: 2 },
      { kind: 'mushroom', x: 2, y: 0, z: -2, scale: 1, seed: 3 },
      { kind: 'rock', x: 3, y: 0, z: -3, scale: 1, seed: 4 },
      { kind: 'tree', x: 4, y: 0, z: -6, scale: 1, seed: 5 },
      { kind: 'log', x: 6, y: 0, z: -3, scale: 1, seed: 6 },
    ];
    const root = buildDressing(items, new Rng(1));
    const inst = root.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh);
    expect(inst.map((m) => `${m.userData.kind}:${m.count}`).sort()).toEqual([
      'fern:1',
      'mushroom:2',
      'rock:1',
    ]);
    expect(root.children.filter((o) => o.userData.kind === 'tree')).toHaveLength(1);
  });

  it('glowing mushrooms and brambles build from dressing', () => {
    const items: LevelDef['dressing'] = [
      { kind: 'glowMushroom', x: 0, y: 0, z: -2, scale: 1, seed: 1 },
      { kind: 'bramble', x: 2, y: 0, z: -3, scale: 1, seed: 2 },
    ];
    const root = buildDressing(items, new Rng(1));
    for (const kind of ['glowMushroom', 'bramble']) {
      const obj = root.children.find((o) => o.userData.kind === kind);
      expect(obj, kind).toBeDefined();
      if (obj) expect(new Box3().setFromObject(obj).isEmpty(), kind).toBe(false);
    }
  });

  it('trunk walls render as bark with roots down to the ground', () => {
    const colliders = [solid(-10, 10, 0), solid(2, 3, 12, 1.2)];
    const ground = buildGround(colliders, textures(), { barkAt: (x) => x > 0 });
    const trunk = ground.children.find((o) => o.userData.trunk === true);
    if (!trunk) throw new Error('no trunk');
    const box = new Box3().setFromObject(trunk);
    // Roots reach the ground under a trunk that starts above it.
    expect(box.min.y).toBeLessThan(0.05);
    expect(box.max.y).toBeGreaterThan(11.9);
  });

  function slideTrunk(width: number) {
    const colliders = [solid(-10, 10, 0), solid(3 - width / 2, 3 + width / 2, 12, 0.7)];
    const ground = buildGround(colliders, textures(), { barkAt: () => true });
    const trunk = ground.children.find((o) => o.userData.trunk === true);
    if (!trunk) throw new Error('no trunk');
    trunk.updateMatrixWorld(true);
    return trunk;
  }

  it.each([1, 2])('the grain wraps continuously around a %i-unit hollow trunk', (width) => {
    const trunk = slideTrunk(width);
    // Follow the painted grain across both shoulders, below and above the old foot seam.
    const ray = new Raycaster();
    for (const y of [3.5, 3.9]) {
      let previous: Vector2 | undefined;
      for (let i = -19; i <= 19; i++) {
        const x = 3 + (i / 40) * width;
        ray.set(new Vector3(x, y, 5), new Vector3(0, 0, -1));
        const uv = ray.intersectObject(trunk)[0]?.uv;
        if (!uv) throw new Error(`missing bark at ${x}, ${y}`);
        if (previous) expect(uv.distanceTo(previous)).toBeLessThan(0.1);
        previous = uv;
      }
    }
  });

  it.each([1, 2])('a %i-unit trunk has a slide-high hollow and a clear lane', (width) => {
    const trunk = slideTrunk(width);
    const ray = new Raycaster();
    // Looking in from the camera through the arched mouth: the hollow's back wall, behind the
    // lane. Full height in the middle, lower toward the arch's sides.
    const mouth: Array<[number, number[]]> = [
      [2.6, [0.1, 0.3]],
      [2.8, [0.1, 0.4, 0.55]],
      [3, [0.1, 0.4, 0.65]],
      [3.2, [0.1, 0.4, 0.55]],
      [3.4, [0.1, 0.3]],
    ];
    for (const [x, ys] of mouth) {
      for (const y of ys) {
        ray.set(new Vector3(x, y, 5), new Vector3(0, 0, -1));
        const hit = ray.intersectObject(trunk, true)[0];
        expect(hit, `${x}, ${y}`).toBeDefined();
        if (hit) expect(hit.point.z, `${x}, ${y}`).toBeLessThan(-0.3);
      }
    }
    ray.set(new Vector3(3, 0.9, 5), new Vector3(0, 0, -1));
    expect(ray.intersectObject(trunk)[0]?.point.z).toBeGreaterThan(0);
    // Keep the full width of the lane clear.
    for (const z of [-0.45, 0, 0.45]) {
      for (const y of [0.1, 0.4, 0.65]) {
        ray.set(new Vector3(-1, y, z), new Vector3(1, 0, 0));
        ray.far = 6;
        expect(ray.intersectObject(trunk, true), `lane ${y}, ${z}`).toEqual([]);
      }
    }
  });

  it('scatter keeps out of water', () => {
    const colliders: LevelDef['colliders'] = [
      solid(0, 40, 0),
      solid(10, 30, -3, -6),
      { kind: 'hazard', effect: 'water', box: { minX: 10, maxX: 30, minY: -3, maxY: -0.4 } },
    ];
    const items = [
      ...scatterForest(colliders, { fromX: 0, toX: 40, seed: 3, density: 2 }),
      ...scatterMood(colliders, { id: 'c', fromX: 0, toX: 40, mood: 'creek' }, 3),
    ];
    expect(items.length).toBeGreaterThan(20);
    // Nothing in the stream; behind it, the far bank is planted at bank height.
    expect(items.filter((i) => i.x > 10 && i.x < 30 && i.z > -6.5)).toEqual([]);
    const behind = items.filter((i) => i.x > 10 && i.x < 30);
    expect(behind.length).toBeGreaterThan(0);
    for (const i of behind) expect(i.y).toBe(0);
  });

  it('mood scatter: glowing mushrooms in the roots, brambles at the boss', () => {
    const colliders = [solid(0, 60, 0)];
    const kinds = (mood: LevelDef['sections'][number]['mood']) =>
      new Set(
        scatterMood(colliders, { id: mood, fromX: 0, toX: 60, mood }, 1).map((i) => i.kind),
      );
    expect(kinds('roots').has('glowMushroom')).toBe(true);
    expect(kinds('boss').has('bramble')).toBe(true);
    expect(kinds('meadow').has('flower')).toBe(true);
  });

  it('plants on the floor under an overhang, not on its roof', () => {
    const colliders = [solid(0, 40, 0), solid(10, 20, 7, 2.8)];
    expect(groundAt(colliders, 15)).toBe(0);
    expect(groundAt(colliders, 5)).toBe(0);
  });

  it('the owl greets Hazel on the rooftop and sleeps when she passes underneath', () => {
    const garden = whisperingOaks.dressing.filter((item) => item.kind === 'cottage');
    const root = buildDressing(garden, new Rng(1));
    const heart = root.getObjectByName('owl greeting');
    if (!heart) throw new Error('missing owl greeting');

    root.update(83, 0, 1);
    expect(heart.visible).toBe(false);
    root.update(83, 7, 1);
    expect(heart.visible).toBe(true);
    root.update(98, 7, 1);
    expect(heart.visible).toBe(false);
  });

  it('an overhang is shallow, with a back wall down to the floor', () => {
    const ceiling = solid(10, 20, 7, 2.8);
    const ground = buildGround([solid(0, 40, 0), ceiling], textures());
    const g = ground.children.find((o) => o.userData.overhang === true);
    if (!g) throw new Error('no overhang');
    const box = new Box3().setFromObject(g);
    expect(box.min.z).toBeGreaterThan(GROUND_BACK_Z + 5);
    // The back wall closes the tunnel down to the floor.
    expect(box.min.y).toBeLessThan(0.05);
  });

  it('water has a far bank behind it', () => {
    const colliders: LevelDef['colliders'] = [
      solid(0, 10, 0),
      solid(10, 30, -3, -6),
      { kind: 'hazard', effect: 'water', box: { minX: 10, maxX: 30, minY: -3, maxY: -0.4 } },
      solid(30, 40, 0),
    ];
    const ground = buildGround(colliders, textures());
    const bank = ground.children.find((o) => o.userData.bank === true);
    if (!bank) throw new Error('no bank');
    const box = new Box3().setFromObject(bank);
    expect(box.max.y).toBeCloseTo(0, 1);
    expect(box.min.x).toBeLessThanOrEqual(10);
    expect(box.max.x).toBeGreaterThanOrEqual(30);
    expect(box.max.z).toBeLessThan(-4);
    const planting = ground.getObjectByName('creek plants');
    if (!planting) throw Error('missing creek plants');
    const bed = new Box3().setFromObject(planting);
    expect(bed.max.z).toBeLessThan(-1.8);
    expect(bed.min.z).toBeGreaterThan(-6.3);
    expect(bed.min.y).toBeLessThan(-0.52);
    expect(bed.max.y).toBeGreaterThan(0);
  });

  it('canopy branches get tall oaks behind them', () => {
    const colliders = [solid(0, 60, 0), oneway(20, 25, 12)];
    const items = scatterMood(colliders, { id: 'c', fromX: 0, toX: 60, mood: 'canopy' }, 1);
    const oaks = items.filter((i) => i.kind === 'tree' && Math.abs(i.x - 22.5) < 3);
    expect(oaks.length).toBeGreaterThan(0);
    // Tall enough that the crown surrounds the branch.
    for (const o of oaks) expect(9 * o.scale).toBeGreaterThan(12.5);
  });
});
