import { Box3, Vector3, MeshStandardMaterial, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { DIFFICULTY } from '../src/sim/difficulty';
import { BADGER, Badger } from '../src/sim/boss/badger';
import {
  BADGER_CLIPS,
  BADGER_KEYS,
  BADGER_DRAW_SCALE,
  loadBadgerView,
  makeModelBadger,
} from '../src/view/enemies/badger';

const load = () => new GLTFLoader().loadAsync('/models/badger.glb');

function skinnedMaterials(root: import('three').Object3D): MeshStandardMaterial[] {
  const out: MeshStandardMaterial[] = [];
  root.traverse((o) => {
    if (o instanceof SkinnedMesh && o.material instanceof MeshStandardMaterial) {
      out.push(o.material);
    }
  });
  return out;
}

describe('badger model', () => {
  it('every pose names an existing clip and fits inside it', async () => {
    const gltf = await load();
    const byName = new Map(gltf.animations.map((a) => [a.name, a]));
    expect(byName.size).toBe(32);
    for (const key of BADGER_KEYS) {
      const r = BADGER_CLIPS[key];
      const clip = byName.get(r.clip);
      expect(clip, `${key} → ${r.clip}`).toBeDefined();
      expect(r.from, key).toBeGreaterThanOrEqual(0);
      expect(r.to, key).toBeGreaterThan(r.from);
      expect(r.to, key).toBeLessThanOrEqual((clip?.duration ?? 0) + 1e-3);
    }
  });

  it('holds the slam overhead until descent and strikes at the start of the claw', async () => {
    const model = await load();
    const v = makeModelBadger(model);
    const actor = new Badger(1, { minX: 0, maxX: 30, minY: 0, maxY: 14 }, DIFFICULTY.normal);
    const hands = () =>
      ['LeftHand', 'RightHand'].map((name) => {
        const hand = model.scene.getObjectByName('mixamorig' + name);
        if (!hand) throw Error('Missing hand');
        return hand.getWorldPosition(new Vector3());
      });
    v.setPose(0, 0, -1);
    actor.body.vy = 0;
    v.play('air', actor);
    v.update(0.1);
    expect(Math.min(...hands().map((h) => h.y))).toBeGreaterThan(1.15);
    actor.body.grounded = true;
    v.play('air', actor);
    v.update(0);
    expect(Math.min(...hands().map((h) => h.y))).toBeLessThan(0.3);
    v.play('tell', actor);
    v.update(0.1);
    const ready = Math.min(...hands().map((h) => h.x));
    v.play('claw', actor);
    v.update(0);
    expect(Math.min(...hands().map((h) => h.x))).toBeLessThan(ready - 0.35);
  });

  it('stands at boss size with its feet on the ground', async () => {
    const v = makeModelBadger(await load());
    v.play('idle');
    v.setPose(3, 0, 1);
    for (let i = 0; i < 30; i++) v.update(1 / 60);
    const box = new Box3().setFromObject(v.root, true);
    const tall = BADGER.height * BADGER_DRAW_SCALE;
    expect(box.min.y).toBeGreaterThan(-0.1);
    expect(box.min.y).toBeLessThan(0.15);
    expect(box.max.y).toBeGreaterThan(tall * 0.85);
    expect(box.max.y).toBeLessThan(tall * 1.15);
  });

  it('plays every pose, follows the sim and flashes when hit', async () => {
    const v = makeModelBadger(await load());
    for (const k of BADGER_KEYS) {
      v.play(k);
      for (let i = 0; i < 10; i++) v.update(1 / 60);
    }
    v.setPose(5, 2, -1);
    v.update(1 / 60);
    expect(v.root.position.x).toBe(5);
    expect(v.root.position.y).toBe(2);
    const mats = skinnedMaterials(v.root);
    expect(mats.length).toBeGreaterThan(0);
    v.flash();
    v.update(1 / 60);
    expect(mats.every((m) => m.emissiveIntensity > 0.5)).toBe(true);
    for (let i = 0; i < 12; i++) v.update(1 / 60);
    expect(mats.every((m) => m.emissiveIntensity < 0.5)).toBe(true);
  });

  it('the loader picks the model over the placeholder', async () => {
    const v = await loadBadgerView(false);
    expect(skinnedMaterials(v.root).length).toBeGreaterThan(0);
  });
});
