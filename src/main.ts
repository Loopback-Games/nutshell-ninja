import {
  MathUtils,
  BackSide,
  Bone,
  BufferAttribute,
  Color,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  TextureLoader,
  Vector2,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { InputSampler } from './input/sampler';
import { levelById } from './levels';
import { lanternLane } from './levels/lantern-lane';
import type { LevelDef } from './sim/level';
import { FixedLoop } from './sim/loop';
import { Rng } from './sim/rng';
import { TUNING } from './sim/tuning';
import { Sim } from './sim/sim';
import { AMMO_KINDS, PROJECTILE_KINDS } from './sim/throwables';
import { animForPlayer, spinFor, weaponCueFor, type PlayerCue } from './view/anim-select';
import { SideCamera } from './view/camera';
import { CharacterView } from './view/character';
import { HeldWeapons } from './view/weapons';
import { Backdrops } from './view/backdrops';
import { EnemyViews } from './view/enemies';
import { BeetleView } from './view/enemies/beetle';
import { CrowView } from './view/enemies/crow';
import { HornetView } from './view/enemies/hornet';
import { loadBadgerView } from './view/enemies/badger';
import { ArenaView } from './view/boss-arena';
import { Models, ThrowablesView } from './view/throwables';
import { warmUp } from './view/warmup';
import { PickupsView } from './view/pickups';
import { RESPAWN_FADE_TICKS } from './sim/sim';
import { buildDressing } from './view/kit/dressing';
import { breezeTime } from './view/kit/flora';
import { buildGround } from './view/kit/ground';
import { buildNeighborhood } from './view/kit/neighborhood';
import { groundShade } from './view/kit/shade';
import { setKitTextures } from './view/kit/shared';
import { followGodRays, makeGodRays, Particles, setGodRayStrength } from './view/particles';
import { moodAt } from './view/mood';
import { Fx } from './view/fx';
import { HAZEL_CLIPS } from './view/clip-map';
import { createLighting } from './view/lighting';
import { stylizeTree } from './view/materials';
import { PerfOverlay, rendererName } from './view/perf';
import { PostStack } from './view/post';
import { isPreset, presetForRenderer, QUALITY } from './view/quality';
import { createRenderer } from './view/renderer';
import { has } from './sim/input';
import { runResults } from './sim/results';
import { SIM_HZ } from './sim/loop';
import type { Difficulty } from './sim/difficulty';
import { Ui } from './ui/ui';
import { loadSave, type Settings } from './ui/storage';
import { Sfx, sfxFor } from './audio/sfx';
import { Music, MusicDirector } from './audio/music';
import { simHash } from './sim/hash';
import { EMPTY_FRAME, type InputFrame } from './sim/input';
import {
  parseReplay,
  ReplayPlayer,
  ReplayRecorder,
  simForReplay,
  type ReplayFile,
} from './sim/replay';

/** How far below the arena floor the locked camera may still look. */
const CAMERA_FLOOR_MARGIN = 3.4;
/** Seconds for ambient occlusion to fade out or back in around the boss fight. */
const AO_FADE = 0.6;
const VICTORY_TICKS = 3 * SIM_HZ;

declare global {
  interface Window {
    __nn?: {
      sim: Sim;
      tick: number;
      hash: string;
      scene: string;
      player: { x: number; y: number; health: number; state: string };
      replayDone: boolean;
      preset: string;
      gpu: string;
      camera: PerspectiveCamera;
      ui: Ui;
    };
  }
}

/** A soft sky-to-forest gradient for the water to reflect. */
function forestEnvironment(renderer: WebGLRenderer) {
  const geo = new SphereGeometry(10, 32, 16);
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const sky = new Color('#cfe8ff');
  const horizon = new Color('#8fb878');
  const ground = new Color('#4a3a28');
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 10;
    if (t > 0) c.copy(horizon).lerp(sky, Math.min(1, t * 1.6));
    else c.copy(horizon).lerp(ground, Math.min(1, -t * 3));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  const env = new Scene();
  env.add(new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  const pmrem = new PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  geo.dispose();
  return tex;
}

/** Fetches and checks a replay file; a missing or malformed one stops the boot loudly. */
async function loadReplay(url: string): Promise<ReplayFile> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`replay ${url}: HTTP ${res.status}`);
  const file = parseReplay(await res.json());
  if (!file) throw new Error(`replay ${url}: not a replay file`);
  return file;
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('missing #game canvas');
  const renderer = createRenderer(canvas);
  const params = new URLSearchParams(window.location.search);
  const gpu = rendererName(renderer);
  const asked = params.get('quality');
  const saved = loadSave(window.localStorage).settings.preset;
  const preset = isPreset(asked) ? asked : isPreset(saved) ? saved : presetForRenderer(gpu);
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
  const uiRoot = document.querySelector<HTMLElement>('#ui');
  if (!uiRoot) throw new Error('missing #ui overlay');
  const perf = params.has('perf') ? new PerfOverlay(uiRoot, gpu, preset) : null;

  // ?replay=<name> plays tests/replays/<name>.json (served in dev builds only); add &fast to
  // step it as fast as the machine allows.
  const replayName = params.get('replay');
  const replay = replayName
    ? await loadReplay(`${import.meta.env.BASE_URL}replays/${replayName}.json`)
    : null;
  let level = levelById(replay?.level ?? params.get('level') ?? '');
  let sim = replay ? simForReplay(level, replay) : new Sim(level, 'normal', 1);
  const base = import.meta.env.BASE_URL;
  const loader = new TextureLoader();
  const tex = (path: string) => loader.loadAsync(`${base}${path}`);
  const [
    gltf,
    bark,
    moss,
    dirt,
    litter,
    stone,
    cap,
    woodEnd,
    oak,
    valleys,
    heights,
    shops,
    canal,
    roofs,
    market,
    courtyard,
  ] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}models/hazel.glb`),
    tex('textures/bark.jpg'),
    tex('textures/moss.jpg'),
    tex('textures/dirt.jpg'),
    tex('textures/leaf_litter.jpg'),
    tex('textures/stone.jpg'),
    tex('textures/mushroom_cap.jpg'),
    tex('textures/wood_end.jpg'),
    tex('textures/oak.webp'),
    tex('backdrops/valleys.jpg'),
    tex('backdrops/heights.jpg'),
    tex('backdrops/lane-shops.jpg'),
    tex('backdrops/lane-canal.jpg'),
    tex('backdrops/lane-roofs.jpg'),
    tex('backdrops/lane-market.jpg'),
    tex('backdrops/lane-courtyard.jpg'),
  ]);
  setKitTextures({
    bark,
    moss,
    dirt,
    leaf_litter: litter,
    stone,
    mushroom_cap: cap,
    wood_end: woodEnd,
    oak,
  });
  const environment = forestEnvironment(renderer);
  function buildWorld(level: LevelDef) {
    const root = new Group();
    const neighborhood = level === lanternLane ? buildNeighborhood(level) : null;
    if (neighborhood) root.add(neighborhood.root);
    const backdrops = new Backdrops(
      { valleys, heights, shops, canal, roofs, market, courtyard },
      level.sections,
    );
    const ground = buildGround(
      neighborhood?.terrain ?? level.colliders,
      { dirt, moss, bark, leaf_litter: litter, stone },
      {
        creekVista: backdrops.creekVista,
        canal: !!neighborhood,
        barkAt: (x) =>
          x < level.bounds.minX ||
          x > level.bounds.maxX ||
          level.sections.some((s) => s.mood === 'canopy' && x >= s.fromX && x < s.toX),
      },
    );
    const { shade, feet } = groundShade(level.dressing);
    const water: unknown = ground.userData.water;
    if (water instanceof MeshStandardMaterial) {
      water.envMap = environment;
      water.envMapIntensity = neighborhood ? 0.31 : 0.8;
    }
    const dressing = buildDressing(level.dressing, new Rng(1), level.sections);
    const petals = neighborhood
      ? new Particles('petals', Math.round(104 * quality.particleMul), 83)
      : null;
    if (petals) root.add(petals.object);
    root.add(ground, shade, feet, dressing, backdrops.root);
    return { root, backdrops, dressing, feet, water, petals };
  }
  // Build scenery only on the first visit. Reuse it across replays and level changes.
  let world = buildWorld(level);
  const worlds = new Map([[level, world]]);
  scene.add(world.root);
  const particles = [
    new Particles('leaves', Math.round(90 * quality.particleMul), 3),
    new Particles('pollen', Math.round(240 * quality.particleMul), 5),
    new Particles('fireflies', Math.round(70 * quality.particleMul), 9),
  ];
  const [leaves, pollen, fireflies] = particles;
  for (const p of particles) scene.add(p.object);
  const rays = makeGodRays(8);
  scene.add(rays);
  const hazel = new CharacterView(gltf, HAZEL_CLIPS, { towardCamera: 0.22 });
  // Idle soles sit 0.012 below the origin and the moss rises 0.03 above collision.
  gltf.scene.position.y += 0.045;
  stylizeTree(hazel.root, { rimStrength: 0.32, rimPower: 2.3, rimColor: new Color('#ffe2b8') });
  scene.add(hazel.root);
  const rightHand = gltf.scene.getObjectByName('mixamorigRightHand');
  if (!(rightHand instanceof Bone)) throw new Error('hazel.glb has no right hand bone');
  const held = new HeldWeapons(
    rightHand,
    gltf.scene.getObjectByName('mixamorigRightForeArm') ?? null,
  );
  stylizeTree(held.grip, { rimStrength: 0.32, rimPower: 2.3, rimColor: new Color('#ffe2b8') });
  scene.add(held.trail);

  const badger = await loadBadgerView(quality.outlines);
  const fx = new Fx(scene, quality.particleMul);
  // Everything that belongs to one run lives in one group, rebuilt on Start, Replay or Quit.
  let runGroup = new Group();
  let enemies = new EnemyViews(runGroup, quality.outlines, badger);
  let arenaView = level.arena
    ? new ArenaView(runGroup, level.arena, level === lanternLane)
    : null;
  let throwables = new ThrowablesView(runGroup);
  let pickups = new PickupsView(runGroup, sim);
  scene.add(runGroup);
  const fade = document.createElement('div');
  fade.className = 'fade';
  fade.setAttribute('aria-hidden', 'true');
  document.body.append(fade);
  let fadeIn = 0;
  enemies.afterStep(sim);
  throwables.afterStep(sim);

  const input = new InputSampler(window, () => navigator.getGamepads());

  // Audio: one context, unlocked by the first key, click or pad button (browsers require it).
  const actx = new AudioContext();
  const master = actx.createGain();
  const musicGain = actx.createGain();
  const sfxGain = actx.createGain();
  musicGain.connect(master);
  sfxGain.connect(master);
  master.connect(actx.destination);
  const sfx = new Sfx(actx, sfxGain);
  const music = new Music(actx, musicGain, new Rng(7));
  const director = new MusicDirector();
  const applySettings = (s: Settings) => {
    input.layout = s.layout;
    master.gain.value = s.master;
    musicGain.gain.value = s.music * 0.7;
    sfxGain.gain.value = s.sfx;
  };
  const unlock = () => {
    if (actx.state === 'suspended') void actx.resume(); // resolves once the browser allows it
  };
  for (const ev of ['keydown', 'pointerdown'] as const) window.addEventListener(ev, unlock);
  /** Stereo position from screen x: the edge of the view is most of the way to one side. */
  const panAt = (x: number) => {
    const halfW = sideCam.distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    return Math.max(-1, Math.min(1, (x - camera.position.x) / halfW)) * 0.75;
  };
  const prev = new Vector2(sim.player.body.x, sim.player.body.y);
  const curr = prev.clone();

  // ?record (dev builds): every run is recorded; F9 downloads it as a replay file.
  const recording = import.meta.env.DEV && params.has('record');
  let recorder: ReplayRecorder | null = null;
  let replayer = replay ? new ReplayPlayer(replay) : null;
  let replayDone = false;
  if (recording) {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'F9' || !recorder) return;
      e.preventDefault();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(recorder.toFile(simHash(sim)))], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `nutshell-ninja-${level.id}-${sim.tick}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  let playerCue: PlayerCue | undefined;

  function newRun(difficulty: Difficulty, target = level): void {
    if (target !== level) {
      scene.remove(world.root);
      level = target;
      world = worlds.get(level) ?? buildWorld(level);
      worlds.set(level, world);
      scene.add(world.root);
    }
    playerCue = undefined;
    scene.remove(runGroup);
    runGroup.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    sim = new Sim(level, difficulty, 1);
    replayer = null;
    replayDone = false;
    recorder = recording ? new ReplayRecorder({ seed: 1, level: level.id, difficulty }) : null;
    runGroup = new Group();
    enemies = new EnemyViews(runGroup, quality.outlines, badger);
    arenaView = level.arena
      ? new ArenaView(runGroup, level.arena, level === lanternLane)
      : null;
    throwables = new ThrowablesView(runGroup);
    pickups = new PickupsView(runGroup, sim);
    scene.add(runGroup);
    enemies.afterStep(sim);
    throwables.afterStep(sim);
    prev.set(sim.player.body.x, sim.player.body.y);
    curr.copy(prev);
    sideCam.reset();
    ui.hud.reset();
    director.reset();
    fadeIn = 1;
  }

  const ui = new Ui(uiRoot, {
    input,
    storage: window.localStorage,
    getPads: () => navigator.getGamepads(),
    initialLevel: level,
    onStart: newRun,
    onReplay: () => newRun(sim.difficulty),
    onQuitToTitle: () => newRun(ui.settings.difficulty),
    onRestartCheckpoint: () => sim.restartFromCheckpoint(),
    // Difficulty and quality apply on the next run; volumes apply at once.
    onSettings: applySettings,
    onNav: (k) => sfx.play(k === 'move' ? 'uiMove' : 'uiSelect', { gain: 0.6 }),
  });
  applySettings(ui.settings);
  // A hidden tab pauses the game rather than letting the world run on without the player.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ui.pause();
  });

  let aoWeight = 1;

  /** The victory pause is over: hand over to the results screen. */
  const victoryOver = () =>
    sim.finishTick !== null && sim.tick - sim.finishTick >= VICTORY_TICKS;

  /** One sim tick with its view bookkeeping. `quiet` skips effects and sounds (fast replays). */
  function stepOnce(frame: InputFrame, quiet: boolean): void {
    prev.copy(curr);
    recorder?.push(frame);
    if (playerCue && sim.hitstop === 0) playerCue.ticks++;
    sim.step(frame);
    curr.set(sim.player.body.x, sim.player.body.y);
    enemies.afterStep(sim);
    throwables.afterStep(sim);
    for (const e of sim.drainEvents()) {
      if (e.type === 'land' || e.type === 'parry' || e.type === 'doubleJump') {
        playerCue = { key: e.type === 'doubleJump' ? 'flip' : e.type, ticks: 0 };
      }
      if (e.type === 'respawn') {
        playerCue = undefined;
        prev.copy(curr);
        sideCam.reset();
        // The sim already ignores buttons held through the fade; keep the sampler in step.
        input.rebaseline();
        fadeIn = 1;
      }
      if (quiet) continue;
      if (e.type === 'land') hazel.squash(0.93);
      if (e.type === 'jump' || e.type === 'doubleJump') hazel.squash(1.1);
      if (e.type === 'hit' && typeof e.data?.target === 'number') enemies.flash(e.data.target);
      fx.spawn(e);
      const s = sfxFor(e);
      if (s) sfx.play(s.name, { ...s.opts, pan: panAt(e.x) });
    }
  }

  /** The next input: the replay's while it lasts, else the player's. */
  function nextFrame(): InputFrame {
    if (!replayer) return input.sample();
    const f = replayer.next();
    if (!f) replayDone = true;
    return f ?? EMPTY_FRAME;
  }

  const loop = new FixedLoop(
    () => {
      const frame = nextFrame();
      if (has(frame.pressed, 'pause') && ui.screen === 'playing') {
        ui.pause();
        return;
      }
      if (ui.screen !== 'playing') return;
      if (victoryOver()) {
        ui.showResults(level.id, level.name, runResults(sim), sim.difficulty);
        return;
      }
      stepOnce(frame, false);
    },
    (alpha) => {
      const x = prev.x + (curr.x - prev.x) * alpha;
      const y = prev.y + (curr.y - prev.y) * alpha;
      const p = sim.player;
      const anim = animForPlayer(p, playerCue, sim.finishTick !== null);
      hazel.play(anim.key, anim);
      if (anim.key === 'run')
        hazel.setPlaybackRate(
          MathUtils.clamp(Math.abs(p.body.vx) / TUNING.runSpeed, 0.35, 1) * 1.75,
        );
      hazel.setPose(x, y, p.facing, spinFor(p));
      const { dressing, feet, backdrops, water } = world;
      dressing.update(x, y, ui.screen === 'playing' ? frameDt : 0);
      feet.visible = p.body.grounded;
      feet.position.set(x, y + 0.039, 0);
      // The lock clamps the view, not the floor: leave the usual framing below the ground.
      const a = sim.arenaLocked;
      sideCam.lock(a ? { ...a, minY: a.minY - CAMERA_FLOOR_MARGIN, maxY: a.maxY + 6 } : null);
      const boss = a && sim.boss && sim.boss.state !== 'ko' ? sim.boss.body : undefined;
      sideCam.follow({ x, y }, p.facing, p.body.vy, frameDt, boss && { x: boss.x, y: boss.y });
      camera.position.add(fx.shakeOffset);
      backdrops.update(camera);
      followGodRays(rays, camera.position.x, camera.position.y);
      breezeTime.value += frameDt;
      for (const pt of particles) pt.update(frameDt, camera);
      world.petals?.update(frameDt, camera);
      enemies.render(
        sim,
        alpha,
        ui.screen !== 'playing' || sim.hitstop > 0
          ? 0
          : sim.slowmoTicks > 0
            ? frameDt / 2
            : frameDt,
      );
      throwables.render(sim, alpha, frameDt);
      arenaView?.render(sim, frameDt);
      pickups.render(sim, frameDt);
      fadeIn = Math.max(0, fadeIn - frameDt * 3);
      const out = sim.respawning > 0 ? 1 - sim.respawning / RESPAWN_FADE_TICKS : 0;
      fade.style.opacity = String(Math.max(out, fadeIn));
      lights.follow(camera.position.x, y);
      const mood = moodAt(level.sections, camera.position.x);
      if (scene.fog instanceof Fog) {
        scene.fog.color.setHex(mood.fog);
        // Pulling back for a boss fight should not haze the play lane.
        scene.fog.near = sideCam.distance;
        scene.fog.far = sideCam.distance + 0.56 / mood.fogDensity;
      }
      if (scene.background instanceof Color) scene.background.setHex(mood.fog);
      // Presets without bossAo trade ambient occlusion for frame time in the busiest fight.
      const aoTarget = quality.bossAo || !sim.arenaLocked ? 1 : 0;
      aoWeight += Math.max(
        -frameDt / AO_FADE,
        Math.min(frameDt / AO_FADE, aoTarget - aoWeight),
      );
      post.setAoWeight(aoWeight);
      lights.hemi.color.setHex(mood.hemiSky);
      lights.hemi.groundColor.setHex(mood.hemiGround);
      lights.hemi.intensity = mood.hemiIntensity;
      lights.key.color.setHex(mood.keyColor);
      lights.key.intensity = mood.keyIntensity;
      lights.rim.intensity = mood.rimIntensity;
      setGodRayStrength(rays, mood.rays);
      post.setExposure(mood.exposure);
      leaves?.setShare(mood.leaves);
      pollen?.setShare(mood.pollen);
      fireflies?.setShare(mood.fireflies);
      if (water instanceof MeshStandardMaterial && water.normalMap) {
        water.normalMap.offset.x += frameDt * 0.03;
        water.normalMap.offset.y += frameDt * 0.012;
      }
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

  // Link every shader now, while loading, rather than mid-fight the first time each appears.
  const models = new Models();
  const samples: Object3D[] = [
    new BeetleView(1, quality.outlines).root,
    new HornetView(quality.outlines).root,
    new CrowView(quality.outlines).root,
    ...PROJECTILE_KINDS.map((k) => models.forProjectile(k)),
    ...AMMO_KINDS.map((k) => models.forDrop(k)),
    models.forDrop('acorn'),
  ];
  if (!badger.root.parent) samples.push(badger.root);
  for (const type of ['hit', 'explode', 'cloud', 'parry', 'shellBlock']) {
    fx.spawn({ type, x: curr.x, y: curr.y, data: { hitstop: 99, radius: 3 } });
  }
  warmUp(scene, samples, () => post.render());
  fx.update(60);

  const fastReplay = replay !== null && params.has('fast');
  /** Steps a replay in slices between paints, then shows the results if it ended in victory. */
  function fastForward(): void {
    for (let i = 0; i < 6000 && !replayDone; i++) {
      const f = nextFrame();
      if (!replayDone) stepOnce(f, true);
    }
    curr.set(sim.player.body.x, sim.player.body.y);
    prev.copy(curr);
    if (!replayDone) {
      setTimeout(fastForward, 0);
      return;
    }
    if (sim.finishTick !== null)
      ui.showResults(level.id, level.name, runResults(sim), sim.difficulty);
  }

  let last = performance.now();
  let frameDt = 1 / 60;
  renderer.setAnimationLoop((now: number) => {
    frameDt = MathUtils.clamp((now - last) / 1000, 0, 0.1);
    last = now;
    ui.update();
    if (navigator.getGamepads().some((p) => p?.buttons.some((b) => b.pressed))) unlock();
    const live = ui.screen === 'playing';
    // Title and results get the exploring theme; play follows the director; pause holds.
    if (live) music.setMode(director.update(sim));
    else if (ui.screen === 'title' || ui.screen === 'results') music.setMode('explore');
    music.update();
    loop.advance(live && !(fastReplay && replayer) ? frameDt : 0);
    ui.updateHud(sim, input.lastDevice);
    // Impact freeze and menus hold the pose too.
    const poseDt = sim.hitstop > 0 || !live ? 0 : frameDt;
    hazel.update(poseDt);
    held.show(sim.player.weapon);
    const cue = weaponCueFor(sim.player);
    held.swinging = live && cue.swinging;
    held.thrust = cue.thrust;
    held.update(poseDt);
    fx.update(frameDt);
    post.render();
    perf?.push(frameDt * 1000);
  });
  window.__nn = {
    get sim() {
      return sim;
    },
    get tick() {
      return sim.tick;
    },
    get hash() {
      return simHash(sim);
    },
    /** The level section Hazel is in. */
    get scene() {
      const x = sim.player.body.x;
      return level.sections.find((sec) => x >= sec.fromX && x < sec.toX)?.id ?? '';
    },
    get player() {
      const p = sim.player;
      return { x: p.body.x, y: p.body.y, health: p.health, state: p.state };
    },
    get replayDone() {
      return replayDone;
    },
    preset,
    gpu,
    camera,
    ui,
  };
  if (replay) {
    ui.play();
    if (fastReplay) fastForward();
  } else if (params.has('start')) {
    // ?start skips the title (screenshots, perf runs); everyone else lands on it.
    newRun(ui.settings.difficulty);
    ui.play();
  } else ui.showTitle();
  document.body.dataset.ready = 'true';
}

boot().catch((e: unknown) => {
  console.error(e);
});
