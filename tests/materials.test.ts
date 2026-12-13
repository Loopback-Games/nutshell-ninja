import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { applyStylized } from '../src/view/materials';

describe('applyStylized', () => {
  it('patches a shared material only once', () => {
    const m = new MeshStandardMaterial();
    applyStylized(m);
    const first = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    applyStylized(m, { rimStrength: 0.9 });
    expect(m.onBeforeCompile).toBe(first);
    expect(m.customProgramCacheKey()).toBe(key);
  });
});
