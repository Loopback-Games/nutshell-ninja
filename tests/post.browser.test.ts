import {
  BoxGeometry,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { applyStylized } from '../src/view/materials';
import { addOutline } from '../src/view/outline';
import { FX_LAYER, PostStack } from '../src/view/post';
import { QUALITY } from '../src/view/quality';

let renderer: WebGLRenderer | null = null;
afterEach(() => {
  renderer?.dispose();
  renderer = null;
});

function setup() {
  const canvas = document.createElement('canvas');
  renderer = new WebGLRenderer({ canvas });
  const scene = new Scene();
  const cam = new PerspectiveCamera(30, 4 / 3, 0.1, 100);
  cam.position.set(0, 0, 5);
  scene.add(new DirectionalLight('#ffffff', 2));
  return { r: renderer, scene, cam };
}

describe('PostStack', () => {
  it('post resizes once', () => {
    const { r, scene, cam } = setup();
    const post = new PostStack(r, scene, cam, QUALITY.medium);
    post.setSize(800, 600, 2);
    expect(post.targetSize()).toEqual({ width: 1200, height: 900 });
    post.setSize(800, 600, 2);
    expect(post.targetSize()).toEqual({ width: 1200, height: 900 });
    post.render();
    expect(r.getContext().getError()).toBe(0);
    post.dispose();
  });

  it('renders every preset without GL errors', () => {
    for (const q of Object.values(QUALITY)) {
      const { r, scene, cam } = setup();
      scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
      const post = new PostStack(r, scene, cam, q);
      post.setSize(320, 240, 1);
      post.render();
      expect(r.getContext().getError()).toBe(0);
      post.dispose();
      r.dispose();
    }
  });
});

describe('stylized materials', () => {
  it('stylized material compiles', () => {
    const { r, scene, cam } = setup();
    const m = new MeshStandardMaterial({ color: '#c06030' });
    applyStylized(m);
    const mesh = new Mesh(new BoxGeometry(), m);
    scene.add(mesh);
    addOutline(mesh);
    r.render(scene, cam);
    const programs = r.info.programs ?? [];
    expect(programs.some((p) => p.cacheKey.includes('stylized'))).toBe(true);
    expect(programs.every((p) => !('diagnostics' in p) || p.diagnostics === undefined)).toBe(
      true,
    );
    expect(r.getContext().getError()).toBe(0);
  });

  it('ambient occlusion fades by weight and switches off at zero', () => {
    const { r, scene, cam } = setup();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const post = new PostStack(r, scene, cam, QUALITY.medium);
    post.setSize(320, 240, 1);
    expect(post.aoActive).toBe(true);
    post.setAoWeight(0.5);
    expect(post.aoActive).toBe(true);
    post.setAoWeight(0);
    expect(post.aoActive).toBe(false);
    post.render();
    expect(r.getContext().getError()).toBe(0);
    post.setAoWeight(1);
    expect(post.aoActive).toBe(true);
    post.dispose();
  });

  it('only the scene target is multisampled, with or without ambient occlusion', () => {
    const { r, scene, cam } = setup();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const post = new PostStack(r, scene, cam, QUALITY.medium);
    post.setSize(320, 240, 1);
    const expectTargets = () => {
      expect(post.composer.readBuffer.samples).toBe(4);
      expect(post.composer.writeBuffer.samples).toBe(0);
    };
    expectTargets();
    post.render();
    expectTargets();
    // Without GTAO the passes swap an odd number of times per frame.
    post.setAoWeight(0);
    post.render();
    expectTargets();
    post.render();
    expectTargets();
    const { readBuffer, writeBuffer } = post.composer;
    expect([readBuffer.width, readBuffer.height]).toEqual([
      writeBuffer.width,
      writeBuffer.height,
    ]);
    expect(r.getContext().getError()).toBe(0);
    post.dispose();
  });

  it('draws shadows once per frame, not on every render call', () => {
    const { r, scene, cam } = setup();
    r.shadowMap.enabled = true;
    const sun = new DirectionalLight('#ffffff', 1);
    sun.castShadow = true;
    scene.add(sun, new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const post = new PostStack(r, scene, cam, QUALITY.medium);
    expect(r.shadowMap.autoUpdate).toBe(false);
    post.setSize(320, 240, 1);
    post.render();
    // The first render call of the frame drew them and cleared the request.
    expect(r.shadowMap.needsUpdate).toBe(false);
    post.dispose();
  });

  it('a preset without ambient occlusion ignores the weight', () => {
    const { r, scene, cam } = setup();
    const post = new PostStack(r, scene, cam, QUALITY.low);
    post.setAoWeight(1);
    expect(post.aoActive).toBe(false);
    post.dispose();
  });

  it('effects layer is drawn but hidden from ambient occlusion', () => {
    const { r, scene, cam } = setup();
    const post = new PostStack(r, scene, cam, QUALITY.high);
    post.setSize(320, 240, 1);
    cam.position.set(1, 2, 7);
    cam.updateMatrixWorld();
    post.render();
    expect(cam.layers.isEnabled(FX_LAYER)).toBe(true);
    const ao = post.aoCamera;
    if (!ao) throw new Error('high preset has GTAO');
    expect(ao.layers.isEnabled(FX_LAYER)).toBe(false);
    expect(ao.layers.isEnabled(0)).toBe(true);
    expect(ao.matrixWorld.equals(cam.matrixWorld)).toBe(true);
    post.dispose();
  });
});
