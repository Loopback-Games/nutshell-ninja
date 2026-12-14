import { describe, expect, it } from 'vitest';
import { Bone, Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MOVES } from '../src/sim/moves';
import { Player } from '../src/sim/player';
import { animForPlayer } from '../src/view/anim-select';
import { CharacterView } from '../src/view/character';
import { HAZEL_CLIPS, type AnimKey } from '../src/view/clip-map';
import { HeldWeapons } from '../src/view/weapons';

describe('CharacterView', () => {
  it('reaches and holds contact for both weapons, even through an interrupted blend', async () => {
    const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
    const view = new CharacterView(gltf, HAZEL_CLIPS);
    const hand = gltf.scene.getObjectByName('mixamorigRightHand');
    if (!(hand instanceof Bone)) throw Error('Missing hand');
    const held = new HeldWeapons(hand, null);
    const player = new Player(0, 0);
    player.state = 'attack';
    // The strike is whatever reaches furthest ahead: a hand, or the katana's point.
    const reach = () => {
      held.update(0);
      return Math.max(
        held.grip.localToWorld(new Vector3(0, 0.58, 0)).x,
        ...['LeftHand', 'RightHand'].map((name) => {
          const hand = gltf.scene.getObjectByName('mixamorig' + name);
          if (!hand) throw Error('Missing hand');
          return hand.getWorldPosition(new Vector3()).x;
        }),
      );
    };
    for (const weapon of Object.values(MOVES)) {
      view.play('idle');
      view.update(0.15);
      view.play('run');
      view.update(0.025);
      player.move = weapon.light1;
      player.moveTick = 0;
      const start = animForPlayer(player);
      view.play(start.key, start);
      view.update(0.035);
      const ready = reach();
      player.moveTick = weapon.light1.hits[0]?.from ?? 0;
      const hit = animForPlayer(player);
      view.play(hit.key, hit);
      view.update(0);
      const contact = reach();
      expect(contact).toBeGreaterThan(ready + 0.2);
      view.update(0.18);
      expect(reach()).toBeCloseTo(contact, 5);
    }
  });

  it('keeps the tail and head above the floor throughout a dodge or slide', async () => {
    const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
    const view = new CharacterView(gltf, HAZEL_CLIPS);
    const bounds = new Box3();
    for (const key of ['dodge', 'slide'] as const) {
      for (let i = 0; i <= 16; i++) {
        view.play(key, { phase: i / 16, fade: 0 });
        view.update(1 / 60);
        expect(bounds.setFromObject(view.root, true).min.y, key).toBeGreaterThan(-0.045);
      }
    }
  });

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
