import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  type Object3D,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PickupKind } from '../sim/level';
import type { Sim } from '../sim/sim';
import { stylizeTree } from './materials';
import { FX_LAYER } from './post';
import { Models } from './throwables';

function glowTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,250,220,0.9)');
  grad.addColorStop(0.35, 'rgba(255,215,120,0.45)');
  grad.addColorStop(1, 'rgba(255,190,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** A bunch of four berries as one geometry, so the 81 on the trail cost a draw call each. */
function berryCluster(): BufferGeometry {
  const parts = (
    [
      [0, 0, 0],
      [0.085, 0.055, 0.03],
      [-0.08, 0.06, -0.025],
      [0.005, 0.125, 0.015],
    ] as const
  ).map(([x, y, z]) => new SphereGeometry(0.072, 14, 10).translate(x, y, z));
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('berries did not merge');
  return merged;
}

/** Every pickup's own geometry, built once and shared by every pickup that shows it. */
function makeShapes() {
  return {
    berries: berryCluster(),
    leaf: new SphereGeometry(0.07, 10, 6),
    scrollRoll: new CylinderGeometry(0.075, 0.075, 0.36, 20),
    scrollCap: new CylinderGeometry(0.088, 0.088, 0.035, 16),
    ribbon: new TorusGeometry(0.079, 0.014, 8, 24),
    ribbonTail: new BoxGeometry(0.03, 0.09, 0.008),
    stick: new CylinderGeometry(0.035, 0.035, 0.34, 10),
    link: new TorusGeometry(0.022, 0.007, 6, 10),
  };
}

let shapesCache: ReturnType<typeof makeShapes> | null = null;
function shapes(): ReturnType<typeof makeShapes> {
  shapesCache ??= makeShapes();
  return shapesCache;
}

/** Builds the collectible meshes: berries, scrolls, healing acorns, ammo and the nunchaku. */
export class PickupModels {
  private readonly ammo = new Models();
  private readonly glow = glowTexture();
  private readonly geo = shapes();
  private readonly paper = new MeshStandardMaterial({ color: '#f7e4b8', roughness: 0.8 });
  private readonly scrollWood = new MeshStandardMaterial({ color: '#5a3418', roughness: 0.55 });
  private readonly ribbon = new MeshPhysicalMaterial({
    color: '#c8263a',
    roughness: 0.45,
    sheen: 0.6,
    sheenColor: new Color('#ff8a8a'),
  });
  private readonly berry = new MeshPhysicalMaterial({
    color: '#b5122f',
    roughness: 0.2,
    clearcoat: 1,
    sheen: 0.4,
  });
  private readonly leaf = new MeshStandardMaterial({ color: '#4f9a3a', roughness: 0.6 });
  private readonly wood = new MeshStandardMaterial({ color: '#a8683a', roughness: 0.55 });
  private readonly chain = new MeshStandardMaterial({
    color: '#cfc7b8',
    metalness: 0.7,
    roughness: 0.3,
  });

  halo(size: number, color: string): Sprite {
    const s = new Sprite(
      new SpriteMaterial({
        map: this.glow,
        color: new Color(color),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    s.scale.setScalar(size);
    s.layers.set(FX_LAYER);
    return s;
  }

  /** A paper scroll on wooden rollers, tied with a red ribbon. */
  private scroll(): Object3D {
    const g = new Group();
    const roll = new Mesh(this.geo.scrollRoll, this.paper);
    roll.rotation.z = Math.PI / 2;
    g.add(roll);
    for (const side of [-1, 1] as const) {
      const cap = new Mesh(this.geo.scrollCap, this.scrollWood);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = side * 0.19;
      const tail = new Mesh(this.geo.ribbonTail, this.ribbon);
      tail.position.set(side * 0.03, -0.1, 0.07);
      tail.rotation.z = side * 0.35;
      g.add(cap, tail);
    }
    const tie = new Mesh(this.geo.ribbon, this.ribbon);
    tie.rotation.y = Math.PI / 2;
    g.add(tie);
    g.rotation.z = 0.22;
    return g;
  }

  make(kind: PickupKind): Object3D {
    const g = new Group();
    switch (kind) {
      case 'berry': {
        const b = new Mesh(this.geo.berries, this.berry);
        const l = new Mesh(this.geo.leaf, this.leaf);
        l.scale.set(1.4, 0.3, 0.7);
        l.position.set(0.02, 0.2, 0);
        g.add(b, l);
        break;
      }
      case 'scroll':
        g.add(this.scroll(), this.halo(1.1, '#ffd36b'));
        break;
      case 'acorn': {
        const a = this.ammo.acorn(false);
        a.scale.setScalar(1.6);
        g.add(a, this.halo(0.9, '#ffcf7a'));
        break;
      }
      case 'bombChestnut':
        g.add(this.ammo.forDrop('chestnut'));
        break;
      case 'bombPinecone':
        g.add(this.ammo.forDrop('pinecone'));
        break;
      case 'bombPuffball':
        g.add(this.ammo.forDrop('puffball'));
        break;
      case 'shurikens':
        g.add(this.ammo.forDrop('shurikens'));
        break;
      case 'nunchaku': {
        for (const side of [-1, 1] as const) {
          const stick = new Mesh(this.geo.stick, this.wood);
          stick.position.set(side * 0.1, 0, 0);
          stick.rotation.z = side * 0.35;
          g.add(stick);
        }
        for (let i = 0; i < 3; i++) {
          const link = new Mesh(this.geo.link, this.chain);
          link.position.set((i - 1) * 0.035, 0.19 + Math.abs(i - 1) * -0.01, 0);
          link.rotation.y = (i % 2) * (Math.PI / 2);
          g.add(link);
        }
        g.scale.setScalar(1.6);
        g.add(this.halo(0.6, '#fff0c0'));
        break;
      }
    }
    stylizeTree(g, { rimStrength: 0.4 });
    g.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = true;
    });
    return g;
  }
}

/** A wooden post with a lantern that glows (no light: bloom sells it) once it is active. */
function makeCheckpoint(glow: Sprite) {
  const root = new Group();
  const wood = new MeshStandardMaterial({ color: '#8a5a34', roughness: 0.8 });
  const post = new Mesh(new CylinderGeometry(0.07, 0.09, 1.3, 8), wood);
  post.position.y = 0.65;
  const arm = new Mesh(new CylinderGeometry(0.03, 0.03, 0.35, 6), wood);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.15, 1.2, 0);
  const lantern = new MeshStandardMaterial({
    color: '#fff2c8',
    roughness: 0.3,
    emissive: '#000000',
  });
  const pendant = new Group();
  pendant.position.set(0.3, 1.2, 0);
  const brass = new MeshStandardMaterial({ color: '#d0974e', roughness: 0.4, metalness: 0.28 });
  const bulb = new Mesh(new SphereGeometry(0.13, 16, 12), lantern);
  bulb.scale.set(1, 1.25, 1);
  bulb.position.y = -0.24;
  const cap = new Mesh(new CylinderGeometry(0.035, 0.17, 0.12, 8), wood);
  cap.position.y = -0.11;
  const base = new Mesh(new CylinderGeometry(0.09, 0.072, 0.048, 8), brass);
  base.position.y = -0.4;
  const tassel = new Mesh(
    new CylinderGeometry(0.014, 0.055, 0.15, 8),
    new MeshStandardMaterial({ color: '#b13229' }),
  );
  tassel.position.y = -0.49;
  const ring = new Mesh(new TorusGeometry(0.041, 0.011, 6, 14), brass);
  ring.position.y = -0.028;
  pendant.add(ring, cap, bulb, base, tassel);
  for (const y of [0.12, 0.19, 1.15, 1.23]) {
    const binding = new Mesh(new CylinderGeometry(0.095, 0.095, 0.048, 12), brass);
    binding.position.y = y;
    root.add(binding);
  }
  root.add(post, arm, pendant);
  stylizeTree(root, { rimStrength: 0.25 });
  root.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });
  glow.position.set(0, -0.24, 0.12);
  pendant.add(glow);
  return { root, lantern, pendant, glow };
}

/** Level pickups (bobbing, spinning, hidden once taken) and checkpoint lanterns. */
export class PickupsView {
  private readonly models = new PickupModels();
  private readonly items: Object3D[] = [];
  private readonly posts = new Map<string, ReturnType<typeof makeCheckpoint>>();
  private time = 0;

  constructor(parent: Object3D, sim: Sim) {
    for (const p of sim.pickups) {
      const obj = this.models.make(p.kind);
      obj.position.set(p.x, p.y, 0);
      obj.userData.baseY = p.y;
      obj.userData.phase = p.index * 0.7;
      parent.add(obj);
      this.items.push(obj);
    }
    for (const c of sim.level.checkpoints) {
      const post = makeCheckpoint(this.models.halo(1.15, '#ffdf96'));
      post.root.position.set(c.x, c.y, -0.6);
      parent.add(post.root);
      this.posts.set(c.id, post);
    }
  }

  render(sim: Sim, dt: number): void {
    this.time += dt;
    sim.pickups.forEach((p, i) => {
      const obj = this.items[i];
      if (!obj) return;
      obj.visible = !p.collected;
      if (!obj.visible) return;
      const ph = Number(obj.userData.phase);
      obj.position.y = Number(obj.userData.baseY) + Math.sin(this.time * 2.4 + ph) * 0.06;
      // Scrolls and healing acorns turn slowly, so they read as special.
      const slow = p.kind === 'scroll' || p.kind === 'acorn';
      obj.rotation.y = this.time * (slow ? 0.7 : 1.1) + ph;
    });
    for (const [id, post] of this.posts) {
      const on = sim.checkpoint.id === id;
      const flicker = on ? 1 + Math.sin(this.time * 11) * 0.06 : 0;
      post.pendant.rotation.z = 0.09 * Math.sin(this.time * 2.2 + post.root.position.x);
      post.glow.visible = on;
      post.glow.material.opacity = 0.58 * flicker;
      post.lantern.emissive.set(on ? '#ffb347' : '#000000');
      post.lantern.emissiveIntensity = on ? 2.2 * flicker : 0;
    }
  }
}
