import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BADGER } from '../src/sim/boss/badger';
import { BADGER_KEYS, badgerKey, makeBadgerPlaceholder } from '../src/view/enemies/badger';

describe('badger placeholder', () => {
  it('stands about as tall as the sim body, feet on y=0', () => {
    const v = makeBadgerPlaceholder(false);
    v.setPose(0, 0, 1);
    v.update(1 / 60);
    const box = new Box3().setFromObject(v.root);
    expect(box.min.y).toBeGreaterThan(-0.1);
    expect(box.min.y).toBeLessThan(0.15);
    expect(box.max.y).toBeGreaterThan(BADGER.height * 0.9);
    expect(box.max.y).toBeLessThan(BADGER.height * 1.5);
  });

  it('plays every pose and follows the sim position', () => {
    const v = makeBadgerPlaceholder(false);
    for (const k of BADGER_KEYS) {
      v.play(k);
      for (let i = 0; i < 10; i++) v.update(1 / 60);
    }
    v.setPose(5, 2, -1);
    expect(v.root.position.x).toBe(5);
    expect(v.root.position.y).toBe(2);
  });

  it('maps sim states to poses', () => {
    expect(badgerKey('chargeWindup', 0)).toBe('windup');
    expect(badgerKey('idle', 2)).toBe('walk');
    expect(badgerKey('idle', 0)).toBe('idle');
    expect(badgerKey('wallStun', 0)).toBe('stun');
    expect(badgerKey('ko', 0)).toBe('ko');
  });
});
