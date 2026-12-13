import { CollisionWorld, type Collider } from '../../src/sim/collision';
import { ACTION_BIT, nextFrame, type Action } from '../../src/sim/input';
import { Player } from '../../src/sim/player';

export const FLOOR: Collider = {
  kind: 'solid',
  box: { minX: -100, minY: -2, maxX: 100, maxY: 0 },
};

export interface Sample {
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: string;
  grounded: boolean;
  invulnerable: boolean;
  height: number;
}

export function mask(...actions: Action[]): number {
  return actions.reduce((m, a) => m | ACTION_BIT[a], 0);
}

/** Runs a player through `ticks` sim steps; `script(tick)` returns the held mask for that tick. */
export function run(
  colliders: Collider[],
  script: (tick: number, p: Player) => number,
  ticks: number,
  start: { x: number; y: number } = { x: 0, y: 0 },
): { player: Player; trace: Sample[] } {
  const world = new CollisionWorld(colliders);
  const player = new Player(start.x, start.y);
  const trace: Sample[] = [];
  let prev = 0;
  for (let t = 0; t < ticks; t++) {
    const held = script(t, player);
    const axis = (held & ACTION_BIT.right ? 1 : 0) - (held & ACTION_BIT.left ? 1 : 0);
    const f = nextFrame(prev, held, axis);
    prev = held;
    player.updateMovement(f, world);
    const b = player.body;
    trace.push({
      tick: t,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      state: player.state,
      grounded: b.grounded,
      invulnerable: player.invulnerable,
      height: b.height,
    });
  }
  return { player, trace };
}

export function peak(trace: Sample[]): number {
  return Math.max(...trace.map((s) => s.y));
}
