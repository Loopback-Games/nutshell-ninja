import { Box3, InstancedMesh, Mesh, Texture, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sandbox } from '../src/levels/sandbox';
import type { LevelDef } from '../src/sim/level';
import { Rng } from '../src/sim/rng';
import { buildDressing } from '../src/view/kit/dressing';
import { makeFlora } from '../src/view/kit/flora';
import { buildGround, type GroundTextures } from '../src/view/kit/ground';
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

  it('dressing instancing', () => {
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
    expect(inst).toHaveLength(1);
    expect(inst[0]?.count).toBe(500);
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
});
