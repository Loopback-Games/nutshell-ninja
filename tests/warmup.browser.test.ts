import {
  BoxGeometry,
  DirectionalLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { warmUp } from '../src/view/warmup';

describe('warmUp', () => {
  it('compiles hidden, off-screen and sample objects, then restores the scene', () => {
    const canvas = document.createElement('canvas');
    const r = new WebGLRenderer({ canvas });
    r.shadowMap.enabled = true;
    const scene = new Scene();
    const cam = new PerspectiveCamera(30, 4 / 3, 0.1, 100);
    cam.position.set(0, 0, 5);
    const sun = new DirectionalLight('#ffffff', 2);
    sun.castShadow = true;
    scene.add(sun);
    const geo = new BoxGeometry();
    const hidden = new Mesh(geo, new MeshPhysicalMaterial({ clearcoat: 1 }));
    hidden.visible = false;
    const far = new Mesh(geo, new MeshPhysicalMaterial({ sheen: 1 }));
    far.position.set(500, 0, 0);
    far.castShadow = true;
    const sample = new Mesh(geo, new MeshPhysicalMaterial({ iridescence: 1 }));
    scene.add(hidden, far);

    const before = r.info.programs?.length ?? 0;
    warmUp(scene, [sample], () => r.render(scene, cam));
    const programs = r.info.programs ?? [];
    // Clearcoat, sheen and iridescence each need their own program, plus shadow depth.
    expect(programs.length - before).toBeGreaterThanOrEqual(4);

    expect(hidden.visible).toBe(false);
    expect(far.frustumCulled).toBe(true);
    expect(sample.parent).toBeNull();
    expect(scene.children).toEqual([sun, hidden, far]);
    r.dispose();
  });

  it('leaves frustum culling off where it was already off', () => {
    const scene = new Scene();
    const m = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    m.frustumCulled = false;
    scene.add(m);
    warmUp(scene, [], () => {
      expect(m.frustumCulled).toBe(false);
    });
    expect(m.frustumCulled).toBe(false);
  });
});
