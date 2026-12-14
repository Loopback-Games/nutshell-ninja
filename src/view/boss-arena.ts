import {
  AdditiveBlending,
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { BADGER } from '../sim/boss/badger';
import type { Box } from '../sim/collision';
import { Rng } from '../sim/rng';
import type { Sim } from '../sim/sim';
import { makeBramble } from './kit/bramble';
import { mergeParts, paint } from './kit/shared';
import { applyStylized } from './materials';
import { FX_LAYER } from './post';

const UP = new Vector3(0, 1, 0);
/** Seconds for the arena boundaries to close or open. */
const WALL_GROW = 0.5;

/** A tall thorny vine standing on y=0, as high as the sim's vine hazard. */
function vineGeometry(rng: Rng): BufferGeometry {
  const h = BADGER.vineHeight;
  const pts = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return new Vector3(Math.sin(t * 7 + rng.range(0, 6)) * 0.18, t * h, Math.cos(t * 5) * 0.12);
  });
  const curve = new CatmullRomCurve3(pts);
  const parts: BufferGeometry[] = [
    paint(new TubeGeometry(curve, 24, 0.11, 6, false), '#4f3040'),
  ];
  for (let i = 0; i < 18; i++) {
    const t = rng.range(0.05, 0.97);
    const p = curve.getPointAt(t);
    const out = new Vector3(rng.range(-1, 1), rng.range(-0.2, 0.6), rng.range(-1, 1))
      .cross(curve.getTangentAt(t))
      .normalize();
    const cone = new ConeGeometry(0.05, 0.2, 5);
    cone.translate(0, 0.14, 0);
    cone.applyQuaternion(new Quaternion().setFromUnitVectors(UP, out));
    cone.translate(p.x, p.y, p.z);
    parts.push(paint(cone, '#e2cba6'));
  }
  for (let i = 0; i < 5; i++) {
    const p = curve.getPointAt(rng.range(0.2, 0.95));
    const leaf = new SphereGeometry(0.12, 6, 4);
    leaf.scale(1.6, 0.25, 0.8);
    leaf.rotateY(rng.range(0, Math.PI * 2));
    leaf.translate(p.x, p.y, p.z);
    parts.push(paint(leaf, '#4c7a32'));
  }
  return mergeParts(parts);
}

/**
 * What the boss fight adds to the world: bramble walls that grow shut at the arena edges while
 * it is locked, glowing tells and erupting thorn vines, and the slam's rolling shockwaves.
 */
export class ArenaView {
  private readonly walls = new Group();
  private readonly vines: Array<{ tell: Mesh; vine: Mesh }> = [];
  private readonly waves: Mesh[] = [];
  private grow = 0;
  private time = 0;
  private readonly vineMat: MeshStandardMaterial;
  private readonly tellMat: MeshBasicMaterial;
  private readonly waveMat: MeshStandardMaterial;
  private readonly vineGeo: BufferGeometry;
  private readonly tellGeo = new CircleGeometry(0.75, 28);
  private readonly waveGeo = new SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);

  constructor(
    private readonly parent: Object3D,
    arena: Box,
    courtyard = false,
  ) {
    const rng = new Rng(4242);
    for (const edge of [arena.minX, arena.maxX]) {
      const inward = edge === arena.minX ? 1 : -1;
      if (courtyard) {
        const parts: BufferGeometry[] = [];
        for (let i = 0; i < 11; i++) {
          const z = 1 - i * 0.46;
          parts.push(
            paint(new BoxGeometry(0.25, 4.3, 0.33).translate(0, 2.15, z), '#b43428'),
            paint(new BoxGeometry(0.3, 0.16, 0.37).translate(0, 4.28, z), '#ffb34f'),
          );
        }
        for (const h of [0.48, 3.81])
          parts.push(paint(new BoxGeometry(0.36, 0.22, 5.2).translate(0, h, -1.3), '#592636'));
        const gate = new Mesh(
          mergeParts(parts),
          new MeshStandardMaterial({ vertexColors: true }),
        );
        gate.position.set(edge - inward * 0.18, arena.minY, 0);
        gate.castShadow = true;
        this.walls.add(gate);
        continue;
      }
      for (let i = 0; i < 16; i++) {
        const clump = makeBramble(rng, rng.range(1.6, 2.6));
        clump.position.set(
          edge + inward * rng.range(-0.6, 0.3),
          arena.minY + rng.range(0, 3.2),
          rng.range(-3.5, 1.2),
        );
        clump.rotation.set(
          rng.range(-0.5, 0.5),
          rng.range(0, Math.PI * 2),
          rng.range(-0.5, 0.5),
        );
        this.walls.add(clump);
      }
    }
    this.walls.visible = false;
    parent.add(this.walls);

    this.vineMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    applyStylized(this.vineMat, { rimStrength: 0.35 });
    this.vineGeo = vineGeometry(rng);
    this.tellMat = new MeshBasicMaterial({
      color: '#ff9a3a',
      transparent: true,
      opacity: 0.6,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.waveMat = new MeshStandardMaterial({ color: '#8a6a4e', roughness: 0.95 });
    applyStylized(this.waveMat, { rimStrength: 0.2 });
  }

  render(sim: Sim, dt: number): void {
    this.time += dt;
    const locked = sim.arenaLocked !== null;
    this.grow = Math.min(1, Math.max(0, this.grow + (locked ? dt : -dt) / WALL_GROW));
    this.walls.visible = this.grow > 0;
    const g = this.grow * this.grow * (3 - 2 * this.grow);
    for (const c of this.walls.children) c.scale.setScalar(Math.max(0.001, g));

    const boss = sim.boss;
    const vines = boss?.kind === 'badger' && !sim.bossDefeated ? boss.vines : [];
    const waves = boss?.kind === 'badger' && !sim.bossDefeated ? boss.waves : [];
    while (this.vines.length < vines.length) {
      const tell = new Mesh(this.tellGeo, this.tellMat);
      tell.rotation.x = -Math.PI / 2;
      tell.layers.set(FX_LAYER);
      const vine = new Mesh(this.vineGeo, this.vineMat);
      vine.castShadow = true;
      this.parent.add(tell, vine);
      this.vines.push({ tell, vine });
    }
    this.vines.forEach((m, i) => {
      const v = vines[i];
      m.tell.visible = v?.state === 'tell';
      m.vine.visible = v?.state === 'up';
      if (!v) return;
      if (v.state === 'tell') {
        // Brighter and faster as the eruption nears.
        const k = 1 - v.ticks / BADGER.vineTellTicks;
        m.tell.position.set(v.x, v.y + 0.03, 0);
        m.tell.scale.setScalar(0.6 + 0.4 * k);
        this.tellMat.opacity = 0.35 + 0.45 * Math.abs(Math.sin(this.time * (6 + k * 14)));
      } else {
        const age = BADGER.vineUpTicks - v.ticks;
        const h = Math.min(1, age / 10, v.ticks / 10);
        m.vine.position.set(v.x, v.y, 0);
        m.vine.scale.set(1, Math.max(0.01, h), 1);
      }
    });
    while (this.waves.length < waves.length) {
      const w = new Mesh(this.waveGeo, this.waveMat);
      w.castShadow = true;
      this.parent.add(w);
      this.waves.push(w);
    }
    this.waves.forEach((m, i) => {
      const w = waves[i];
      m.visible = w !== undefined;
      if (!w) return;
      m.position.set(w.x, w.y - 0.05, 0);
      m.scale.set(0.6, (BADGER.waveHeight / 0.5) * (0.9 + 0.1 * Math.sin(this.time * 30)), 2.2);
    });
  }
}
