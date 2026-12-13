import { Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { PickupKind } from '../src/sim/level';
import { AMMO_KINDS, PROJECTILE_KINDS, type DropKind } from '../src/sim/throwables';
import { PickupModels } from '../src/view/pickups';
import { BURR_CORE_RADIUS, Models } from '../src/view/throwables';

const PICKUPS: readonly PickupKind[] = [
  'berry',
  'scroll',
  'acorn',
  'bombChestnut',
  'bombPinecone',
  'bombPuffball',
  'shurikens',
  'nunchaku',
];
const DROPS: readonly DropKind[] = [...AMMO_KINDS, 'acorn'];

function geometries(o: Object3D): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  o.traverse((c) => {
    if (c instanceof Mesh) out.push(c.geometry);
  });
  return out;
}

function burrOf(o: Object3D): Mesh | undefined {
  const b = o.getObjectByName('burr');
  return b instanceof Mesh ? b : undefined;
}

describe('pickup and throwable models', () => {
  it('every pickup kind builds', () => {
    const m = new PickupModels();
    for (const k of PICKUPS) expect(geometries(m.make(k)).length, k).toBeGreaterThan(0);
  });

  it('pickup and bomb models share geometry', () => {
    const pickups = new PickupModels();
    for (const k of PICKUPS) {
      const a = geometries(pickups.make(k));
      const b = geometries(pickups.make(k));
      expect(b.length, k).toBe(a.length);
      b.forEach((g, i) => expect(g, `${k} mesh ${i}`).toBe(a[i]));
    }
    const models = new Models();
    for (const k of PROJECTILE_KINDS) {
      const a = geometries(models.forProjectile(k));
      geometries(models.forProjectile(k)).forEach((g, i) => expect(g, k).toBe(a[i]));
    }
    for (const k of DROPS) {
      const a = geometries(models.forDrop(k));
      geometries(models.forDrop(k)).forEach((g, i) => expect(g, k).toBe(a[i]));
    }
  });

  it('the chestnut burr is spiky', () => {
    const models = new Models();
    for (const obj of [models.chestnut(true), models.forDrop('chestnut')]) {
      const burr = burrOf(obj);
      if (!burr) throw new Error('no burr mesh');
      const pos = burr.geometry.getAttribute('position');
      const v = new Vector3();
      const tips = new Set<string>();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (v.length() > BURR_CORE_RADIUS * 1.2) {
          tips.add(`${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`);
        }
      }
      expect(tips.size).toBeGreaterThanOrEqual(24);
    }
    // The healing acorn drop is an acorn, not a burr.
    expect(burrOf(models.forDrop('acorn'))).toBeUndefined();
  });
});
