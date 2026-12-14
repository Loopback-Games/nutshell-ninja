import { describe, expect, it } from 'vitest';
import { Bone, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MOVES, type MoveName } from '../src/sim/moves';
import { Player } from '../src/sim/player';
import { animForPlayer, weaponCueFor } from '../src/view/anim-select';
import { CharacterView } from '../src/view/character';
import { HAZEL_CLIPS } from '../src/view/clip-map';
import { HeldWeapons } from '../src/view/weapons';

async function hazel() {
  const gltf = await new GLTFLoader().loadAsync('/models/hazel.glb');
  const view = new CharacterView(gltf, HAZEL_CLIPS);
  const hand = gltf.scene.getObjectByName('mixamorigRightHand');
  const forearm = gltf.scene.getObjectByName('mixamorigRightForeArm') ?? null;
  if (!(hand instanceof Bone)) throw new Error('no right hand');
  const held = new HeldWeapons(hand, forearm);
  view.setPose(0, 0, 1);
  view.update(1);
  const player = new Player(0, 0);
  /** Pose Hazel at a move's first active tick, as the game does, and settle the weapon. */
  const strike = (name: MoveName) => {
    player.state = 'attack';
    player.move = MOVES.katana[name];
    player.moveTick = player.move.hits[0]?.from ?? 0;
    const pose = animForPlayer(player);
    view.play(pose.key, { ...pose, fade: 0 });
    const cue = weaponCueFor(player);
    held.swinging = cue.swinging;
    held.thrust = cue.thrust;
    for (let i = 0; i < 12; i++) {
      view.update(0);
      held.update(1 / 60);
    }
  };
  const world = (name: string) => {
    const o = gltf.scene.getObjectByName(name);
    if (!o) throw new Error(`missing ${name}`);
    return o.getWorldPosition(new Vector3());
  };
  return { gltf, view, held, hand, strike, world };
}

describe('HeldWeapons', () => {
  it('the katana reaches ahead of her hand at the contact of each cut', async () => {
    const { held, strike, world } = await hazel();
    for (const name of ['light1', 'light2', 'light3'] as const) {
      strike(name);
      const tip = held.grip.localToWorld(new Vector3(0, 0.58, 0));
      const hand = world('mixamorigRightHand');
      expect(tip.x - hand.x, name).toBeGreaterThan(0.2);
    }
  });

  it('the thrust lays the blade along her forearm, pointing ahead', async () => {
    const { held, strike, world } = await hazel();
    strike('light3');
    const along = world('mixamorigRightHand').sub(world('mixamorigRightForeArm')).normalize();
    const blade = held.bladeDirection(new Vector3());
    expect(blade.dot(along)).toBeGreaterThan(0.95);
    expect(blade.x).toBeGreaterThan(0.7);
  });

  it('shows one weapon at a time and the nunchaku stick hangs when still', async () => {
    const { held, view } = await hazel();
    const katana = held.grip.getObjectByName('katana');
    const nunchaku = held.grip.getObjectByName('nunchaku');
    expect(katana?.visible).toBe(true);
    expect(nunchaku?.visible).toBe(false);
    held.show('nunchaku');
    expect(katana?.visible).toBe(false);
    expect(nunchaku?.visible).toBe(true);
    view.play('idle', { phase: 0, fade: 0 });
    for (let i = 0; i < 60; i++) {
      view.update(0);
      held.update(1 / 60);
    }
    const free = nunchaku?.children.at(-1);
    if (!free) throw new Error('no free stick');
    const pivot = free.getWorldPosition(new Vector3());
    const end = free.localToWorld(new Vector3(0, -0.2, 0));
    expect(end.y).toBeLessThan(pivot.y - 0.15);
  });

  it('draws the swing trail only while a weapon move is swinging', async () => {
    const { held, strike, view } = await hazel();
    strike('light1');
    expect(held.trail.visible).toBe(true);
    strike('kick');
    expect(held.trail.visible).toBe(false);
    view.play('idle', { fade: 0 });
    held.swinging = false;
    held.update(1 / 60);
    expect(held.trail.visible).toBe(false);
  });
});
