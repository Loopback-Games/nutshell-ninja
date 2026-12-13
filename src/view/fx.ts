import {
  AdditiveBlending,
  BoxGeometry,
  MeshBasicMaterial,
  NormalBlending,
  SphereGeometry,
  CanvasTexture,
  Color,
  Mesh,
  MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Object3D,
  type Texture,
} from 'three';
import type { SimEvent } from '../sim/sim';
import { puffTexture } from './throwables';
import { FX_LAYER } from './post';

const SPARK_LIFE = 0.18;
const STREAK_LIFE = 0.22;
const CHIP_LIFE = 0.7;
const CHIP_GRAVITY = 18;
const FLASH_LIFE = 0.16;
const SMOKE_LIFE = 0.9;
const SHAKE_AMPLITUDE = 0.12;
const SHAKE_DURATION = 0.15;
/** Hits whose hitstop is at least this count as heavy (camera shake). */
const HEAVY_HITSTOP = 7;

function radialTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,240,200,0.9)');
  grad.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

interface Particle {
  obj: Object3D;
  vel: Vector3;
  spin: Vector3;
  age: number;
  life: number;
  size: number;
  kind: 'spark' | 'streak' | 'chip' | 'flash' | 'smoke';
}

/** Hit sparks, shell ricochets, wood chips and camera shake, all from sim events. */
export class Fx {
  private readonly live: Particle[] = [];
  private readonly sparkTex = radialTexture();
  private readonly chipGeo = new BoxGeometry(0.05, 0.025, 0.035);
  private readonly chipMats = ['#8a5a34', '#b07a44', '#5c3a20'].map(
    (c) => new MeshStandardMaterial({ color: c, roughness: 0.8 }),
  );
  private readonly puffTex = puffTexture();
  private readonly flashGeo = new SphereGeometry(1, 16, 12);
  private shakeLeft = 0;
  private shakeTime = 0;
  /** Seeded only for looks; the view may vary freely. */
  private seed = 1;
  readonly shakeOffset = new Vector3();

  constructor(
    private readonly parent: Object3D,
    private readonly particleMul = 1,
  ) {}

  private count(n: number): number {
    return Math.max(1, Math.round(n * this.particleMul));
  }

  spawn(e: SimEvent): void {
    if (e.type === 'hit') {
      const heavy = Number(e.data?.hitstop ?? 0) >= HEAVY_HITSTOP;
      this.burst(e.x, e.y, heavy ? 3 : 2, '#fff4c8', heavy ? 0.55 : 0.4);
      this.chips(e.x, e.y, heavy ? 10 : 5);
      if (heavy) this.shake();
    } else if (e.type === 'shellBlock') {
      this.burst(e.x, e.y, 1, '#ffe27a', 0.3);
      this.streaks(e.x, e.y, 6);
    } else if (e.type === 'parry') {
      this.burst(e.x, e.y + 0.5, 4, '#bfe8ff', 0.8);
      this.streaks(e.x, e.y + 0.5, 10);
    } else if (e.type === 'playerHurt') {
      this.burst(e.x, e.y + 0.5, 2, '#ffb3a0', 0.45);
    } else if (e.type === 'slamLand') {
      this.chips(e.x, e.y + 0.05, 12);
      this.shake();
    } else if (e.type === 'explode') {
      const r = Number(e.data?.radius ?? 1.5);
      this.flash(e.x, e.y, r * 0.55);
      this.smokeRing(e.x, e.y, r, r > 2 ? 12 : 7);
      this.chips(e.x, e.y, r > 2 ? 14 : 6);
      this.burst(e.x, e.y, 3, '#ffd27a', r * 0.5);
      if (r > 2) this.shake();
    } else if (e.type === 'split') {
      this.burst(e.x, e.y, 2, '#ffd27a', 0.5);
      this.chips(e.x, e.y, 6);
    } else if (e.type === 'cloud') {
      this.smokeRing(e.x, e.y, 1.2, 6, '#dfe8cc');
    } else if (e.type === 'stick') {
      this.streaks(e.x, e.y, 3);
    } else if (e.type === 'pickup') {
      // A healing acorn glows warm; everything else sparkles pale gold.
      const color = e.data?.kind === 'acorn' ? '#ffd08a' : '#fff2a8';
      this.burst(e.x, e.y + 0.3, 3, color, 0.24);
    } else if (e.type === 'slam') {
      this.smokeRing(e.x, e.y, 2.4, 12);
      this.chips(e.x, e.y + 0.05, 16);
      this.shake();
    } else if (e.type === 'wallStun') {
      this.chips(e.x, e.y + 1, 10);
      this.burst(e.x, e.y + 1.4, 3, '#fff2a8', 0.6);
      this.shake();
    } else if (e.type === 'vineErupt') {
      this.chips(e.x, e.y + 0.1, 8);
      this.smokeRing(e.x, e.y, 0.9, 5);
    } else if (e.type === 'bossWindup') {
      this.smokeRing(e.x, e.y, 0.8, 4);
    } else if (e.type === 'stagger') {
      this.burst(e.x, e.y + 1.4, 4, '#bfe8ff', 0.9);
    } else if (e.type === 'enemyKo') {
      this.burst(e.x, e.y + 0.3, 3, '#fff4c8', 0.7);
      this.chips(e.x, e.y + 0.3, 14);
    }
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      if (!p) continue;
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        this.parent.remove(p.obj);
        if (p.obj instanceof Sprite || p.obj instanceof Mesh) {
          const mat = p.obj.material;
          if (
            mat instanceof SpriteMaterial ||
            (mat instanceof MeshBasicMaterial && p.kind === 'flash')
          )
            mat.dispose();
        }
        this.live.splice(i, 1);
        continue;
      }
      if (p.kind === 'chip') p.vel.y -= CHIP_GRAVITY * dt;
      if (p.kind === 'smoke') p.vel.multiplyScalar(Math.max(0, 1 - 3 * dt));
      if (p.kind === 'flash' && p.obj instanceof Mesh) {
        p.obj.scale.setScalar(p.size * (0.4 + 0.9 * Math.sqrt(t)));
        const mat = p.obj.material;
        if (mat instanceof MeshBasicMaterial) mat.opacity = 1 - t;
      }
      p.obj.position.addScaledVector(p.vel, dt);
      p.obj.rotation.x += p.spin.x * dt;
      p.obj.rotation.y += p.spin.y * dt;
      p.obj.rotation.z += p.spin.z * dt;
      if (p.obj instanceof Sprite) {
        const grow =
          p.kind === 'smoke'
            ? 0.6 + Math.sqrt(t) * 0.9
            : p.kind === 'spark'
              ? 0.6 + t * 0.8
              : 1 - t * 0.5;
        p.obj.scale.set(p.size * grow * (p.kind === 'streak' ? 2.6 : 1), p.size * grow, 1);
        p.obj.material.opacity = p.kind === 'smoke' ? 0.9 * (1 - t * t * t) : 1 - t * t;
      }
    }

    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      this.shakeTime += dt;
      const k = (this.shakeLeft / SHAKE_DURATION) * SHAKE_AMPLITUDE;
      this.shakeOffset.set(
        Math.sin(this.shakeTime * 91) * k,
        Math.sin(this.shakeTime * 113 + 1.3) * k,
        0,
      );
    } else {
      this.shakeOffset.set(0, 0, 0);
    }
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private sprite(color: string): Sprite {
    const m = new SpriteMaterial({
      map: this.sparkTex,
      color: new Color(color),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    const s = new Sprite(m);
    s.layers.set(FX_LAYER);
    return s;
  }

  private burst(x: number, y: number, n: number, color: string, size: number): void {
    for (let i = 0; i < n; i++) {
      const s = this.sprite(color);
      s.position.set(x + (this.rand() - 0.5) * 0.15, y + (this.rand() - 0.5) * 0.15, 0.3);
      this.add(s, new Vector3(), 'spark', SPARK_LIFE * (0.8 + this.rand() * 0.4), size);
    }
  }

  private streaks(x: number, y: number, n: number): void {
    for (let i = 0; i < this.count(n); i++) {
      const a = this.rand() * Math.PI * 2;
      const sp = 4 + this.rand() * 4;
      const s = this.sprite('#ffd36b');
      s.position.set(x, y, 0.3);
      s.material.rotation = a;
      this.add(
        s,
        new Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0),
        'streak',
        STREAK_LIFE,
        0.09,
      );
    }
  }

  private chips(x: number, y: number, n: number): void {
    for (let i = 0; i < this.count(n); i++) {
      const m = this.chipMats[Math.floor(this.rand() * this.chipMats.length)];
      const c = new Mesh(this.chipGeo, m);
      c.position.set(x, y, 0.1 + (this.rand() - 0.5) * 0.3);
      const vel = new Vector3(
        (this.rand() - 0.5) * 6,
        2 + this.rand() * 4,
        (this.rand() - 0.5) * 2,
      );
      const spin = new Vector3(this.rand() * 20, this.rand() * 20, this.rand() * 20);
      this.live.push({ obj: c, vel, spin, age: 0, life: CHIP_LIFE, size: 1, kind: 'chip' });
      this.parent.add(c);
    }
  }

  private add(obj: Sprite, vel: Vector3, kind: Particle['kind'], life: number, size: number) {
    obj.scale.set(size, size, 1);
    this.live.push({ obj, vel, spin: new Vector3(), age: 0, life, size, kind });
    this.parent.add(obj);
  }

  /** A bright core that swells and fades in a blink. */
  private flash(x: number, y: number, size: number): void {
    const m = new MeshBasicMaterial({
      color: '#fff1c4',
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const s = new Mesh(this.flashGeo, m);
    s.layers.set(FX_LAYER);
    s.position.set(x, y, 0);
    this.live.push({
      obj: s,
      vel: new Vector3(),
      spin: new Vector3(),
      age: 0,
      life: FLASH_LIFE,
      size,
      kind: 'flash',
    });
    this.parent.add(s);
  }

  /** Toon smoke puffs pushed out in a ring that slows, rises and fades. */
  private smokeRing(x: number, y: number, radius: number, n: number, color = '#f4ead8'): void {
    for (let i = 0; i < this.count(n); i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.4;
      const sp = radius * (2.2 + this.rand());
      const m = new SpriteMaterial({
        map: this.puffTex,
        color: new Color(color).multiplyScalar(0.85 + this.rand() * 0.15),
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
      });
      const s = new Sprite(m);
      s.layers.set(FX_LAYER);
      s.position.set(x, y, 0.2 + (this.rand() - 0.5) * 0.4);
      s.material.rotation = this.rand() * Math.PI * 2;
      this.add(
        s,
        new Vector3(Math.cos(a) * sp, Math.sin(a) * sp * 0.6 + 1.2, (this.rand() - 0.5) * 2),
        'smoke',
        SMOKE_LIFE * (0.8 + this.rand() * 0.4),
        radius * 0.45,
      );
    }
  }

  private shake(): void {
    this.shakeLeft = SHAKE_DURATION;
  }
}
