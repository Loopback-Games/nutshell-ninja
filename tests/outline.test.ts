import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { addOutline } from '../src/view/outline';
import { FX_LAYER } from '../src/view/post';

describe('addOutline', () => {
  it('puts the hull on the effects layer, so the AO prepass skips it', () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    const hull = addOutline(mesh, 0.01);
    expect(hull.layers.isEnabled(FX_LAYER)).toBe(true);
    expect(hull.layers.isEnabled(0)).toBe(false);
    expect(mesh.layers.isEnabled(0)).toBe(true);
  });
});
