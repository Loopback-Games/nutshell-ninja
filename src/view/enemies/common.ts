import { Color, Mesh, MeshStandardMaterial, SphereGeometry, type Material } from 'three';

/** Shared materials for cartoon eyes. */
export const EYE = {
  white: new MeshStandardMaterial({ color: '#fbfaf3', roughness: 0.25 }),
  pupil: new MeshStandardMaterial({ color: '#0b0a0a', roughness: 0.2 }),
  glint: new MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.6,
  }),
};

/**
 * A big cartoon eye: white ball, pupil looking along +X and a little toward the camera (+Z),
 * and a glint. `side` is -1 (far) or 1 (near).
 */
export function makeEye(radius: number, side: -1 | 1): Mesh {
  const eye = new Mesh(new SphereGeometry(radius, 20, 14), EYE.white);
  const p = new Mesh(new SphereGeometry(radius * 0.55, 14, 10), EYE.pupil);
  p.position.set(radius * 0.7, -radius * 0.05, radius * (0.15 + side * 0.1));
  const g = new Mesh(new SphereGeometry(radius * 0.17, 8, 6), EYE.glint);
  g.position.set(radius * 1.05, radius * 0.25, radius * 0.3);
  eye.add(p, g);
  return eye;
}

/** The white hit flash, on any material with an emissive channel. */
export function setFlash(
  m: Material & { emissive: Color; emissiveIntensity: number },
  on: boolean,
  base = '#000000',
  baseIntensity = 0,
): void {
  m.emissive.set(on ? '#ffffff' : base);
  m.emissiveIntensity = on ? 1.2 : baseIntensity;
}

/** Eases `current` toward `target` at `rate` per second. */
export function ease(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}
