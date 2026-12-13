import { REVISION } from 'three';
import { describe, expect, it } from 'vitest';

describe('scaffold', () => {
  it('runs the node test project', () => {
    expect(1 + 1).toBe(2);
  });

  it('resolves the pinned three.js revision', () => {
    expect(REVISION).toBe('187');
  });
});
