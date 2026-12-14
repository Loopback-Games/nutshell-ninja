import { AnimationClip, PerspectiveCamera, Vector3, VectorKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { reverseClip, stripRootMotion } from '../src/view/character';
import { animForPlayer, spinFor, weaponCueFor } from '../src/view/anim-select';
import { SideCamera } from '../src/view/camera';
import { MOVES } from '../src/sim/moves';
import { Player } from '../src/sim/player';

function movingHipsClip(): AnimationClip {
  const times = [0, 0.5, 1];
  const values = [0, 0.4, 0, 1, 0.5, 2, 2, 0.45, 4];
  return new AnimationClip('walk', 1, [
    new VectorKeyframeTrack('mixamorigHips.position', times, values),
    new VectorKeyframeTrack('mixamorigSpine.position', times, values.slice()),
  ]);
}

describe('stripRootMotion', () => {
  it('pins hips X/Z to the rest pose and keeps Y', () => {
    const rest = new Vector3(0.01, 0.41, 0.17);
    const out = stripRootMotion(movingHipsClip(), rest, 'xz');
    const v = out.tracks.find((t) => t.name === 'mixamorigHips.position')!.values;
    for (let i = 0; i < v.length; i += 3) {
      expect(v[i]).toBeCloseTo(rest.x, 6);
      expect(v[i + 2]).toBeCloseTo(rest.z, 6);
    }
    expect([v[1], v[4], v[7]]).toEqual([0.4, 0.5, 0.45].map((n) => expect.closeTo(n, 6)));
  });

  it('xyz also pins Y; other tracks and the source clip are untouched', () => {
    const src = movingHipsClip();
    const out = stripRootMotion(src, new Vector3(0, 0.41, 0), 'xyz');
    const v = out.tracks.find((t) => t.name === 'mixamorigHips.position')!.values;
    for (let i = 1; i < v.length; i += 3) expect(v[i]).toBeCloseTo(0.41, 6);
    expect(out.tracks.find((t) => t.name === 'mixamorigSpine.position')!.values[3]).toBe(1);
    expect(src.tracks[0]!.values[3]).toBe(1);
  });
});

describe('reverseClip', () => {
  it('mirrors key times and plays the values backwards, leaving the source alone', () => {
    const src = movingHipsClip();
    const out = reverseClip(src);
    const hips = out.tracks.find((t) => t.name === 'mixamorigHips.position');
    expect(Array.from(hips?.times ?? [])).toEqual([0, 0.5, 1]);
    expect(Array.from(hips?.values ?? [])).toEqual(
      [2, 0.45, 4, 1, 0.5, 2, 0, 0.4, 0].map((n) => expect.closeTo(n, 6)),
    );
    expect(src.tracks[0]?.values[0]).toBe(0);
  });
});

describe('animForPlayer', () => {
  const p = new Player(0, 0);
  const cases: Array<[Player['state'], number, string]> = [
    ['run', 0, 'run'],
    ['idle', 0, 'idle'],
    ['jump', 5, 'jump'],
    ['fall', -5, 'fall'],
    ['glide', -2, 'glide'],
    ['wallCling', -1, 'wallCling'],
    ['dodge', 0, 'dodge'],
    ['slide', 0, 'slide'],
  ];
  for (const [state, vy, key] of cases) {
    it(`${state} → ${key}`, () => {
      p.state = state;
      p.body.vy = vy;
      p.stateTicks = 10;
      expect(animForPlayer(p).key).toBe(key);
    });
  }

  it('double jump completes its flip even on an early fall', () => {
    p.state = 'doubleJump';
    p.stateTicks = 1;
    expect(animForPlayer(p).key).toBe('flip');
    expect(animForPlayer(p).phase).toBeLessThan(0.05);
    p.stateTicks = 20;
    expect(animForPlayer(p).phase).toBeGreaterThan(0.5);
    p.state = 'fall';
    expect(animForPlayer(p, { key: 'flip', ticks: 25 }).key).toBe('flip');
    expect(animForPlayer(p, { key: 'flip', ticks: 40 }).key).toBe('fall');
  });

  it('lands and parries briefly, yielding immediately to attacks', () => {
    const player = new Player(0, 0);
    player.state = 'idle';
    expect(animForPlayer(player, { key: 'land', ticks: 9 }).phase).toBe(0.5);
    expect(animForPlayer(player, { key: 'land', ticks: 18 }).key).toBe('idle');
    player.state = 'block';
    expect(animForPlayer(player, { key: 'parry', ticks: 2 }).key).toBe('parry');
    player.state = 'attack';
    player.move = MOVES.katana.dash;
    expect(animForPlayer(player, { key: 'parry', ticks: 3 }).key).toBe('dash');
  });

  it('attack shows the current move', () => {
    p.state = 'attack';
    p.move = MOVES.katana.heavy;
    p.stateTicks = 0;
    expect(animForPlayer(p)).toMatchObject({ key: 'heavy', phase: 0 });
    p.move = null;
  });

  it('a throw or an aimed bomb shows the throw pose', () => {
    p.state = 'run';
    p.stateTicks = 30;
    p.throwAnim = 20;
    expect(animForPlayer(p)).toMatchObject({ key: 'throw', phase: 0.2 });
    p.throwAnim = 5;
    expect(animForPlayer(p).phase).toBeCloseTo(0.8);
    p.throwAnim = 0;
    p.bombCharge = 10;
    expect(animForPlayer(p).key).toBe('throw');
    expect(animForPlayer(p).phase).toBe(0.2);
    p.bombCharge = -1;
    expect(animForPlayer(p).key).toBe('run');
  });
});

function ndc(cam: PerspectiveCamera, x: number, y: number): Vector3 {
  cam.updateMatrixWorld();
  return new Vector3(x, y, 0).project(cam);
}

describe('spinFor', () => {
  it('turns her once around through the roundhouse, and not otherwise', () => {
    const p = new Player(0, 0);
    expect(spinFor(p)).toBe(0);
    p.state = 'attack';
    p.move = MOVES.katana.kick;
    p.stateTicks = 20;
    expect(spinFor(p)).toBe(0);
    p.move = MOVES.katana.roundhouse;
    p.stateTicks = 0;
    expect(spinFor(p)).toBe(0);
    // Half way round as the kick lands, then all the way.
    p.stateTicks = 20;
    expect(Math.abs(spinFor(p))).toBeCloseTo(Math.PI, 0);
    p.stateTicks = 40;
    expect(Math.abs(spinFor(p))).toBeCloseTo(2 * Math.PI);
  });
});

describe('SideCamera', () => {
  it('survives repeated frame timestamps and resumes tracking', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    for (const dt of [1 / 60, 0, 0, 1 / 60]) side.follow({ x: 3, y: 0 }, 1, 0, dt);
    expect(Math.abs(ndc(cam, 3, 0.8).y)).toBeLessThan(1);
    expect(side.distance).toBe(12.5);
  });
  it('keeps a second focus, like the boss, in frame', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    side.lock({ minX: 376, maxX: 406, minY: -3.4, maxY: 20 });
    for (let i = 0; i < 600; i++) side.follow({ x: 380, y: 0 }, 1, 0, 1 / 60, { x: 402, y: 0 });
    for (const x of [380, 402]) {
      const p = ndc(cam, x, 0.8);
      expect(Math.abs(p.x)).toBeLessThan(0.95);
      expect(Math.abs(p.y)).toBeLessThan(0.95);
    }
  });

  it('keeps a grounded boss above the boss bar while the player is high in the air', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    side.lock({ minX: 376, maxX: 406, minY: -3.4, maxY: 20 });
    for (let i = 0; i < 600; i++) side.follow({ x: 384, y: 6 }, 1, 0, 1 / 60, { x: 390, y: 0 });
    // The boss bar covers the bottom tenth of the screen.
    expect(ndc(cam, 390, 0).y).toBeGreaterThan(-0.75);
    expect(ndc(cam, 384, 7).y).toBeLessThan(0.9);
  });

  it('frames the player alone at the usual distance', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    for (let i = 0; i < 600; i++) side.follow({ x: 50, y: 0 }, 1, 0, 1 / 60);
    expect(cam.position.z).toBeCloseTo(12.5, 3);
  });

  it('keeps the player in frame when the boss is too far to fit', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    for (let i = 0; i < 600; i++) side.follow({ x: 0, y: 0 }, 1, 0, 1 / 60, { x: 60, y: 0 });
    expect(Math.abs(ndc(cam, 0, 0.8).x)).toBeLessThan(0.9);
    expect(side.distance).toBeCloseTo(26, 3);
  });

  it('never loses the player after a respawn jump inside the arena', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    side.lock({ minX: 376, maxX: 406, minY: -3.4, maxY: 20 });
    for (let i = 0; i < 120; i++) side.follow({ x: 400, y: 0 }, 1, 0, 1 / 60, { x: 403, y: 0 });
    for (let i = 0; i < 240; i++) {
      side.follow({ x: 378, y: 0 }, 1, 0, 1 / 60, { x: 403, y: 0 });
      expect(Math.abs(ndc(cam, 378, 0.8).x)).toBeLessThan(0.95);
    }
  });
  it('camera lookahead and lock', () => {
    const cam = new PerspectiveCamera(30, 1, 0.1, 500);
    const side = new SideCamera(cam);
    const dt = 1 / 60;
    let x = 0;
    for (let i = 0; i < 120; i++) {
      x += 6 * dt;
      side.follow({ x, y: 0 }, 1, 0, dt);
    }
    expect(cam.position.x - x).toBeGreaterThan(1.9);
    expect(cam.position.x - x).toBeLessThan(2.1);

    side.lock({ minX: 100, maxX: 110, minY: -5, maxY: 20 });
    for (let i = 0; i < 240; i++) side.follow({ x: 104, y: 0 }, 1, 0, dt);
    expect(cam.position.x).toBeGreaterThanOrEqual(100);
    expect(cam.position.x).toBeLessThanOrEqual(110);
  });

  it('reset snaps to the next target instead of gliding there', () => {
    const cam = new PerspectiveCamera(30, 16 / 9, 0.1, 500);
    const side = new SideCamera(cam);
    side.lock({ minX: 376, maxX: 406, minY: -3.4, maxY: 20 });
    for (let i = 0; i < 300; i++) side.follow({ x: 390, y: 0 }, 1, 0, 1 / 60, { x: 400, y: 0 });
    side.reset();
    side.follow({ x: 3, y: 0 }, 1, 0, 1 / 60);
    expect(cam.position.x).toBeCloseTo(3, 0);
    expect(cam.position.z).toBeCloseTo(12.5, 3);
  });

  it('vertical dead zone ignores small hops', () => {
    const cam = new PerspectiveCamera(30, 1, 0.1, 500);
    const side = new SideCamera(cam);
    for (let i = 0; i < 300; i++) side.follow({ x: 0, y: 0 }, 1, 0, 1 / 60);
    const y0 = cam.position.y;
    for (let i = 0; i < 60; i++) side.follow({ x: 0, y: 0.8 }, 1, 0, 1 / 60);
    expect(cam.position.y).toBeCloseTo(y0, 3);
    for (let i = 0; i < 300; i++) side.follow({ x: 0, y: 4 }, 1, 0, 1 / 60);
    expect(cam.position.y).toBeGreaterThan(y0 + 2.5);
  });
});

describe('weaponCueFor', () => {
  it('trails weapon moves, not kicks, and thrusts only on the finisher', () => {
    const p = new Player(0, 0);
    expect(weaponCueFor(p)).toEqual({ swinging: false, thrust: 0 });
    p.state = 'attack';
    for (const [name, swinging, thrust] of [
      ['light1', true, 0],
      ['light2', true, 0],
      ['light3', true, 1],
      ['air1', true, 0],
      ['heavy', true, 0],
      ['kick', false, 0],
      ['roundhouse', false, 0],
      ['airKick', false, 0],
    ] as const) {
      p.move = MOVES.katana[name];
      expect(weaponCueFor(p), name).toEqual({ swinging, thrust });
    }
  });
});
