import { Box3, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { HORNET, Hornet } from '../src/sim/enemies/hornet';
import { HornetView } from '../src/view/enemies/hornet';

describe('HornetView', () => {
  it('the drawn hornet fits inside the hull it moves with', () => {
    const { halfW, below, height } = HORNET.hull;
    for (const state of ['hover', 'windup', 'tired'] as const) {
      for (const facing of [1, -1] as const) {
        const h = new Hornet(1, 0, 0);
        h.state = state;
        h.facing = facing;
        const v = new HornetView(true);
        for (let i = 0; i < 120; i++) {
          v.update(h, 0, 0, 1 / 60);
          v.root.updateMatrixWorld(true);
          const box = new Box3();
          v.root.traverse((o) => {
            if (o instanceof Mesh && o.visible) box.expandByObject(o);
          });
          const at = `${state} facing ${facing} frame ${i}`;
          expect(box.min.x, at).toBeGreaterThanOrEqual(-halfW);
          expect(box.max.x, at).toBeLessThanOrEqual(halfW);
          expect(box.min.y, at).toBeGreaterThanOrEqual(-below);
          expect(box.max.y, at).toBeLessThanOrEqual(height - below);
        }
      }
    }
  });
});
