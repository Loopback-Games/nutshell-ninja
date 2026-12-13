import { describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HAZEL_CLIPS } from '../src/view/clip-map';

async function loadHazel() {
  return new GLTFLoader().loadAsync('/models/hazel.glb');
}

describe('Hazel clip map', () => {
  it('every range names an existing clip and fits inside it', async () => {
    const gltf = await loadHazel();
    const byName = new Map(gltf.animations.map((a) => [a.name, a]));
    expect(byName.size).toBe(46);
    for (const [key, r] of Object.entries(HAZEL_CLIPS)) {
      const clip = byName.get(r.clip);
      expect(clip, `${key} → ${r.clip}`).toBeDefined();
      expect(r.from, key).toBeGreaterThanOrEqual(0);
      expect(r.to, key).toBeGreaterThan(r.from);
      expect(r.to, key).toBeLessThanOrEqual(clip!.duration + 1e-3);
    }
  });

  it('the skeleton has the tail chain and a weapon hand', async () => {
    const gltf = await loadHazel();
    const names = new Set<string>();
    gltf.scene.traverse((o) => names.add(o.name));
    for (const n of ['tail_01', 'tail_02', 'tail_03', 'tail_04', 'tail_05']) {
      expect(names.has(n), n).toBe(true);
    }
    // GLTFLoader sanitizes ':' out of node names.
    expect([...names].some((n) => /mixamorig:?RightHand$/.test(n))).toBe(true);
  });
});
