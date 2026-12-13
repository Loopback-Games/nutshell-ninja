import { ACTION_BIT, nextFrame, type Action } from '../../src/sim/input';
import { solid, type LevelDef } from '../../src/sim/level';
import type { Sim } from '../../src/sim/sim';

/** Steps the sim with held actions, deriving press edges from the previous tick. */
export class Pad {
  private prev = 0;
  constructor(private readonly sim: Sim) {}
  step(held: Action[] = []): string[] {
    const mask = held.reduce((m, a) => m | ACTION_BIT[a], 0);
    const axis = (mask & ACTION_BIT.right ? 1 : 0) - (mask & ACTION_BIT.left ? 1 : 0);
    this.sim.step(nextFrame(this.prev, mask, axis));
    this.prev = mask;
    return this.sim.drainEvents().map((e) => e.type);
  }
  run(ticks: number, held: (t: number) => Action[] = () => []): string[] {
    const out: string[] = [];
    for (let t = 0; t < ticks; t++) out.push(...this.step(held(t)));
    return out;
  }
}

/** A flat floor at y=0 from -20 to 40. */
export function arena(enemies: LevelDef['enemies'] = []): LevelDef {
  return {
    id: 'arena',
    name: 'Arena',
    bounds: { minX: -20, maxX: 40, minY: -5, maxY: 20 },
    spawn: { x: 0, y: 0 },
    colliders: [solid(-20, 40, 0)],
    checkpoints: [],
    pickups: [],
    enemies,
    triggers: [],
    route: [],
    sections: [{ id: 'a', fromX: -20, toX: 40, mood: 'meadow' }],
    dressing: [],
  };
}
