import { CatmullRomCurve3, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { latheX, sculpt, taperTube } from '../src/view/enemies/toon';

/** Signed volume of a closed mesh: positive when its faces wind outward. */
function signedVolume(g: BufferGeometry): number {
  const pos = g.getAttribute('position');
  const index = g.getIndex();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let v = 0;
  const count = index ? index.count : pos.count;
  for (let i = 0; i < count; i += 3) {
    const [ia, ib, ic] = index
      ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      : [i, i + 1, i + 2];
    a.fromBufferAttribute(pos, ia);
    b.fromBufferAttribute(pos, ib);
    c.fromBufferAttribute(pos, ic);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}

describe('toon geometry', () => {
  it('builds closed shapes whose faces point outward', () => {
    const tube = taperTube(
      new CatmullRomCurve3([
        new Vector3(0, 0, 0),
        new Vector3(0.5, 0.3, 0),
        new Vector3(1, 0, 0.2),
      ]),
      (t) => 0.1 * (1 - 0.5 * t),
    );
    expect(signedVolume(tube)).toBeGreaterThan(0);
    expect(
      signedVolume(
        latheX([
          [-1, 0],
          [0, 0.4],
          [1, 0],
        ]),
      ),
    ).toBeGreaterThan(0);
    expect(signedVolume(sculpt(1, (p) => p.multiplyScalar(1)))).toBeGreaterThan(0);
  });
});
