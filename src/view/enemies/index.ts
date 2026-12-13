import type { Object3D } from 'three';
import { Beetle } from '../../sim/enemies/beetle';
import type { Sim } from '../../sim/sim';
import { BeetleView } from './beetle';

interface Tracked {
  view: BeetleView;
  prevX: number;
  prevY: number;
  currX: number;
  currY: number;
}

/** Creates, interpolates and retires one view per sim actor. */
export class EnemyViews {
  private readonly tracked = new Map<number, Tracked>();

  constructor(
    private readonly parent: Object3D,
    private readonly outlines: boolean,
  ) {}

  /** Call after each sim step. */
  afterStep(sim: Sim): void {
    const alive = new Set<number>();
    for (const a of sim.actors) {
      alive.add(a.id);
      let t = this.tracked.get(a.id);
      if (!t) {
        if (!(a instanceof Beetle)) continue;
        const view = new BeetleView(a.id * 7919, this.outlines);
        this.parent.add(view.root);
        t = { view, prevX: a.body.x, prevY: a.body.y, currX: a.body.x, currY: a.body.y };
        this.tracked.set(a.id, t);
      }
      t.prevX = t.currX;
      t.prevY = t.currY;
      t.currX = a.body.x;
      t.currY = a.body.y;
    }
    for (const [id, t] of this.tracked) {
      if (alive.has(id)) continue;
      this.parent.remove(t.view.root);
      this.tracked.delete(id);
    }
  }

  flash(id: number): void {
    this.tracked.get(id)?.view.flash();
  }

  render(sim: Sim, alpha: number, dt: number): void {
    for (const a of sim.actors) {
      const t = this.tracked.get(a.id);
      if (!t || !(a instanceof Beetle)) continue;
      const x = t.prevX + (t.currX - t.prevX) * alpha;
      const y = t.prevY + (t.currY - t.prevY) * alpha;
      t.view.update(a, x, y, dt);
    }
  }
}
