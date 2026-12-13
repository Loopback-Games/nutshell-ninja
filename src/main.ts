import { Color, PerspectiveCamera, Scene, SkinnedMesh, Vector2 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { InputSampler } from './input/sampler';
import { sandbox } from './levels/sandbox';
import { FixedLoop } from './sim/loop';
import { Sim } from './sim/sim';
import { animForPlayer } from './view/anim-select';
import { SideCamera } from './view/camera';
import { CharacterView } from './view/character';
import { EnemyViews } from './view/enemies';
import { Fx } from './view/fx';
import { HAZEL_CLIPS } from './view/clip-map';
import { buildGraybox } from './view/graybox';
import { createLighting } from './view/lighting';
import { stylizeTree } from './view/materials';
import { addOutline } from './view/outline';
import { PerfOverlay, rendererName } from './view/perf';
import { PostStack } from './view/post';
import { isPreset, presetForRenderer, QUALITY } from './view/quality';
import { createRenderer } from './view/renderer';

declare global {
  interface Window {
    __nn?: { sim: Sim; preset: string; gpu: string };
  }
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('missing #game canvas');
  const renderer = createRenderer(canvas);
  const params = new URLSearchParams(window.location.search);
  const gpu = rendererName(renderer);
  const asked = params.get('quality');
  const preset = isPreset(asked) ? asked : presetForRenderer(gpu);
  const quality = { ...QUALITY[preset] };
  // Dev knobs for perf work: ?gtao=off|half|full&bloom=…&outlines=off override the preset.
  for (const k of ['gtao', 'bloom'] as const) {
    const v = params.get(k);
    if (v === 'off' || v === 'half' || v === 'full') quality[k] = v;
  }
  if (params.get('outlines') === 'off') quality.outlines = false;
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 300);
  const sideCam = new SideCamera(camera);
  const lights = createLighting(scene, quality);
  const post = new PostStack(renderer, scene, camera, quality);
  const ui = document.querySelector<HTMLElement>('#ui');
  const perf = params.has('perf') && ui ? new PerfOverlay(ui, gpu, preset) : null;

  const sim = new Sim(sandbox, 'normal', 1);
  scene.add(buildGraybox(sandbox.colliders));

  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/hazel.glb`);
  const hazel = new CharacterView(gltf, HAZEL_CLIPS);
  stylizeTree(hazel.root, { rimStrength: 0.45, rimColor: new Color('#ffe2b8') });
  if (quality.outlines) {
    const skinned: SkinnedMesh[] = [];
    gltf.scene.traverse((o) => {
      if (o instanceof SkinnedMesh) skinned.push(o);
    });
    for (const m of skinned) addOutline(m, 0.008);
  }
  scene.add(hazel.root);

  const enemies = new EnemyViews(scene, quality.outlines);
  const fx = new Fx(scene, quality.particleMul);
  enemies.afterStep(sim);

  const input = new InputSampler(window, () => navigator.getGamepads());
  const prev = new Vector2(sim.player.body.x, sim.player.body.y);
  const curr = prev.clone();

  const loop = new FixedLoop(
    () => {
      prev.copy(curr);
      sim.step(input.sample());
      curr.set(sim.player.body.x, sim.player.body.y);
      enemies.afterStep(sim);
      for (const e of sim.drainEvents()) {
        if (e.type === 'land') hazel.squash(0.85);
        if (e.type === 'jump' || e.type === 'doubleJump') hazel.squash(1.1);
        if (e.type === 'hit' && typeof e.data?.target === 'number')
          enemies.flash(e.data.target);
        fx.spawn(e);
      }
    },
    (alpha) => {
      const x = prev.x + (curr.x - prev.x) * alpha;
      const y = prev.y + (curr.y - prev.y) * alpha;
      const p = sim.player;
      const anim = animForPlayer(p);
      hazel.play(anim.key, { restart: anim.restart });
      hazel.setPose(x, y, p.facing);
      sideCam.follow({ x, y }, p.facing, p.body.vy, frameDt);
      camera.position.add(fx.shakeOffset);
      enemies.render(
        sim,
        alpha,
        sim.hitstop > 0 ? 0 : sim.slowmoTicks > 0 ? frameDt / 2 : frameDt,
      );
      lights.follow(camera.position.x, y);
    },
  );

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    post.setSize(w, h, Math.min(window.devicePixelRatio, 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let frameDt = 1 / 60;
  renderer.setAnimationLoop((now: number) => {
    frameDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    loop.advance(frameDt);
    // Impact freeze holds the pose too.
    hazel.update(sim.hitstop > 0 ? 0 : frameDt);
    fx.update(frameDt);
    post.render();
    perf?.push(frameDt * 1000);
  });
  window.__nn = { sim, preset, gpu };
  document.body.dataset.ready = 'true';
}

boot().catch((e: unknown) => {
  console.error(e);
});
