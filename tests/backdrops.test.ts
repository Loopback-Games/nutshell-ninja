import { PerspectiveCamera, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import { Backdrops, panoramaWindow } from '../src/view/backdrops';
import { MOOD_BLEND } from '../src/view/mood';

describe('forest panoramas', () => {
  it.each([9 / 16, 16 / 9, 21 / 9, 32 / 9])(
    'keeps the view within one painted row at aspect %f',
    (aspect) => {
      const cam = new PerspectiveCamera(30, aspect);
      for (const section of whisperingOaks.sections) {
        for (const ratio of [2, 3]) {
          for (const [x, y] of [
            [section.fromX - 6, -8],
            [section.toX + 6, 24],
          ] as const) {
            cam.position.set(x, y, 12.5);
            const area = panoramaWindow(section, cam, ratio);
            expect(area.x).toBeGreaterThan(0);
            expect(area.x + area.w).toBeLessThan(1);
            expect(area.y).toBeGreaterThan(0.01);
            expect(area.y + area.h).toBeLessThan(0.99);
            expect((area.w * ratio) / area.h).toBeCloseTo(aspect);
          }
        }
      }
    },
  );

  it('draws only adjacent views during a transition in either direction', () => {
    const cam = new PerspectiveCamera(30, 16 / 9);
    const art = new Texture();
    art.image = { width: 1254, height: 1254 };
    const backdrops = new Backdrops({ valleys: art, heights: art }, whisperingOaks.sections);
    const visible = (x: number) => {
      cam.position.set(x, 2, 12.5);
      backdrops.update(cam);
      return backdrops.root.children.flatMap((m, i) => (m.visible ? [i] : []));
    };
    const half = MOOD_BLEND / 2;
    whisperingOaks.sections.forEach((section, i) => {
      if (i === 0) return;
      expect(visible(section.fromX - half)).toEqual([i - 1]);
      expect(visible(section.fromX)).toEqual([i - 1, i]);
      expect(visible(section.fromX + half)).toEqual([i]);
      expect(visible(section.fromX - half)).toEqual([i - 1]);
    });
  });
});
