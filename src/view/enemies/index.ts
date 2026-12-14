import { AlleyCat, Pigeon, Raccoon } from '../../sim/enemies/neighborhood';
import { NeighborView } from './neighborhood';
import type { Object3D } from 'three';
import { Badger } from '../../sim/boss/badger';
import { Skunk } from '../../sim/boss/skunk';
import type { Actor } from '../../sim/combat';
import { Beetle } from '../../sim/enemies/beetle';
import { Crow } from '../../sim/enemies/crow';
import { Hornet } from '../../sim/enemies/hornet';
import type { Sim } from '../../sim/sim';
import { badgerKey, type BadgerView } from './badger';
import { BeetleView } from './beetle';
import { CrowView } from './crow';
import { HornetView } from './hornet';
import { SkunkView } from './skunk';

interface Tracked {
  root: Object3D;
  flash: () => void;
  draw: (x: number, y: number, dt: number) => void;
  /** Stays drawn, frozen where it fell, after the sim retires the actor. */
  linger?: boolean;
  prevX: number;
  prevY: number;
  currX: number;
  currY: number;
}

function makeView(
  a: Actor,
  outlines: boolean,
  badger: BadgerView | null,
): Omit<Tracked, 'prevX' | 'prevY' | 'currX' | 'currY'> | null {
  if (a instanceof AlleyCat || a instanceof Raccoon || a instanceof Pigeon) {
    const v = new NeighborView(a.kind, outlines);
    return { root: v.root, flash: () => v.flash(), draw: (x, y, dt) => v.update(a, x, y, dt) };
  }
  if (a instanceof Skunk) {
    const v = new SkunkView(outlines);
    return {
      root: v.root,
      linger: true,
      flash: () => v.flash(),
      draw: (x, y, dt) => v.update(a, x, y, dt),
    };
  }
  if (a instanceof Badger) {
    if (!badger) return null;
    return {
      root: badger.root,
      flash: () => badger.flash(),
      // The knockout plays out through the victory pause instead of vanishing with the actor.
      linger: true,
      draw: (x, y, dt) => {
        badger.play(badgerKey(a.state, a.body.vx), a);
        badger.setPose(x, y, a.facing);
        badger.update(dt);
      },
    };
  }
  if (a instanceof Beetle) {
    const v = new BeetleView(a.id * 7919, outlines);
    return { root: v.root, flash: () => v.flash(), draw: (x, y, dt) => v.update(a, x, y, dt) };
  }
  if (a instanceof Hornet) {
    const v = new HornetView(outlines);
    return { root: v.root, flash: () => v.flash(), draw: (x, y, dt) => v.update(a, x, y, dt) };
  }
  if (a instanceof Crow) {
    const v = new CrowView(outlines);
    return { root: v.root, flash: () => v.flash(), draw: (x, y, dt) => v.update(a, x, y, dt) };
  }
  return null;
}

/** Creates, interpolates and retires one view per sim actor. */
export class EnemyViews {
  private readonly tracked = new Map<number, Tracked>();

  constructor(
    private readonly parent: Object3D,
    private readonly outlines: boolean,
    /** The one badger view, loaded up front; the boss actor borrows it. */
    private readonly badger: BadgerView | null = null,
  ) {}

  /** Call after each sim step. */
  afterStep(sim: Sim): void {
    const alive = new Set<number>();
    for (const a of sim.actors) {
      alive.add(a.id);
      let t = this.tracked.get(a.id);
      if (!t) {
        const v = makeView(a, this.outlines, this.badger);
        if (!v) continue;
        this.parent.add(v.root);
        t = { ...v, prevX: a.body.x, prevY: a.body.y, currX: a.body.x, currY: a.body.y };
        this.tracked.set(a.id, t);
      }
      t.prevX = t.currX;
      t.prevY = t.currY;
      t.currX = a.body.x;
      t.currY = a.body.y;
    }
    for (const [id, t] of this.tracked) {
      if (alive.has(id)) continue;
      if (t.linger) {
        t.prevX = t.currX;
        t.prevY = t.currY;
        continue;
      }
      this.parent.remove(t.root);
      this.tracked.delete(id);
    }
  }

  flash(id: number): void {
    this.tracked.get(id)?.flash();
  }

  render(_sim: Sim, alpha: number, dt: number): void {
    for (const t of this.tracked.values()) {
      const x = t.prevX + (t.currX - t.prevX) * alpha;
      const y = t.prevY + (t.currY - t.prevY) * alpha;
      t.draw(x, y, dt);
    }
  }
}
