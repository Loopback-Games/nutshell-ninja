import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CharacterView } from '../src/view/character';
import { HAZEL_CLIPS, type AnimKey } from '../src/view/clip-map';

describe('CharacterView', () => {
  it('keeps the total tail bend bounded through idle, running and airtime', async () => {
    const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
    const view = new CharacterView(gltf, HAZEL_CLIPS);
    const bones = ['01', '02', '03', '04', '05'].map((id) => {
      const bone = gltf.scene.getObjectByName('tail_' + id);
      if (!bone) throw Error('Missing tail bone');
      return { bone, rest: bone.quaternion.clone().normalize() };
    });
    let max = 0;
    for (const key of ['idle', 'run', 'jump', 'fall'] as const) {
      view.play(key);
      for (let i = 0; i < 240; i++) {
        view.setPose(key === 'idle' ? 0 : i * 0.14, key === 'jump' ? i * 0.12 : 0, 1);
        view.update(1 / 60);
        max = Math.max(
          max,
          bones.reduce(
            (sum, { bone, rest }) => sum + rest.angleTo(bone.quaternion.clone().normalize()),
            0,
          ),
        );
      }
    }
    expect(max).toBeLessThan(Math.PI / 18);
  });
  it('plays every anim key and the tail responds to acceleration', async () => {
    const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
    const view = new CharacterView(gltf, HAZEL_CLIPS);
    for (const key of Object.keys(HAZEL_CLIPS) as AnimKey[]) {
      view.play(key);
      for (let i = 0; i < 30; i++) view.update(1 / 60);
      expect(view.playing).toBe(key);
    }
    view.play('idle');
    view.setPose(0, 0, 1);
    for (let i = 0; i < 60; i++) view.update(1 / 60);
    const tip = gltf.scene.getObjectByName('tail_05')!;
    const still = tip.getWorldPosition(new Vector3()).sub(view.root.position);
    // Sudden acceleration to the right: the tail lags.
    for (let i = 0; i < 6; i++) {
      view.setPose((i + 1) * 0.2, 0, 1);
      view.update(1 / 60);
    }
    const moving = tip.getWorldPosition(new Vector3()).sub(view.root.position);
    expect(moving.distanceTo(still)).toBeGreaterThan(0.005);
  });
});
