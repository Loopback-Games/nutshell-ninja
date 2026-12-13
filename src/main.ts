import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector2,
} from 'three';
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
import { createRenderer } from './view/renderer';

declare global {
  interface Window {
    __nn?: { sim: Sim };
  }
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('missing #game canvas');
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  scene.background = new Color('#a9d3c0');
  scene.fog = new Fog('#a9d3c0', 30, 80);
  const camera = new PerspectiveCamera(30, 1, 0.1, 300);
  const sideCam = new SideCamera(camera);

  scene.add(new HemisphereLight('#9cc8ff', '#5a4a32', 0.9));
  const sun = new DirectionalLight('#ffd9a8', 2.6);
  sun.position.set(-6, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -14,
    right: 14,
    top: 10,
    bottom: -10,
    near: 0.5,
    far: 60,
  });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const sim = new Sim(sandbox, 'normal', 1);
  scene.add(buildGraybox(sandbox.colliders));

  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/hazel.glb`);
  const hazel = new CharacterView(gltf, HAZEL_CLIPS);
  scene.add(hazel.root);

  const enemies = new EnemyViews(scene);
  const fx = new Fx(scene);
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
      sun.position.set(x - 6, y + 12, 8);
      sun.target.position.set(x, y, 0);
    },
  );

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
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
    renderer.render(scene, camera);
  });
  window.__nn = { sim };
  document.body.dataset.ready = 'true';
}

boot().catch((e: unknown) => {
  console.error(e);
});
