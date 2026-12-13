import {
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Matrix3,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SphereGeometry,
  type BufferGeometry,
  type Texture,
} from 'three';
import { BANK_Z } from '../../levels/scatter';
import { Rng } from '../../sim/rng';
import { breezeTime } from './flora';
import { heightShade, kitMaterial, mergeParts, paint } from './shared';

/** A tiling ripple normal map: a few crossing sine swells. */
function rippleNormals(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(n, n);
  const h = (x: number, y: number) => {
    const u = (x / n) * Math.PI * 2;
    const v = (y / n) * Math.PI * 2;
    return (
      Math.sin(u * 3 + v) * 0.5 + Math.sin(u - v * 4) * 0.35 + Math.sin(u * 5 + v * 2) * 0.2
    );
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      img.data[i] = Math.round((-dx / len) * 127 + 128);
      img.data[i + 1] = Math.round((-dy / len) * 127 + 128);
      img.data[i + 2] = Math.round((1 / len) * 127 + 128);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = NoColorSpace;
  t.repeat.set(6, 3);
  return t;
}

// The top of the cutaway and the front edge of the surface share vertices in X.
const waterline = `uniform float uTime;
  float swell(float x) {
    return 0.024*sin(4.5*x-1.9*uTime) + 0.012*sin(9.7*x+2.3*uTime);
  }\n`;

/** Reflect the distant falls using their existing panorama crop. The near bank
 * and the current break up the image without rendering a second camera. */
export function creekSurface(vista?: Texture) {
  const water = new MeshPhysicalMaterial({
    color: '#0b626b',
    specularIntensity: 0.26,
    roughness: 0.37,
    transparent: true,
    opacity: 0.91,
  });
  const ripples = rippleNormals();
  if (!ripples) return water;
  water.normalMap = ripples;
  water.normalScale.set(0.65, 0.65);
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = breezeTime;
    shader.uniforms.uVista = { value: vista ?? null };
    shader.uniforms.uCrop = { value: vista?.matrix ?? new Matrix3() };
    shader.vertexShader =
      waterline +
      'varying vec3 vReflection;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `transformed.y += swell(position.x)*(1.0 - uv.y);
       #include <project_vertex>
       vReflection = vec3(gl_Position.x,gl_Position.w,uv.y);`,
      );
    shader.fragmentShader =
      `
      uniform sampler2D uVista;
      uniform mat3 uCrop;
      varying vec3 vReflection;
    ` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
       vec2 flow = vNormalMapUv;
       vec2 bend = texture2D(normalMap,flow).xy - 0.5;
       bend += (texture2D(normalMap,flow.yx * vec2(1.43,0.51)).xy - 0.5) * 0.45;
       float shore = 1.0 - vReflection.z;
       float screenX = 0.5 + 0.5 * vReflection.x / vReflection.y;
       vec2 mirror = vec2(screenX,0.05 + 0.81*shore) + bend * vec2(0.105,0.46);
       vec2 atlas = (uCrop * vec3(clamp(mirror,0.01,0.99),1.0)).xy;
       vec3 reflected = texture2D(uVista,atlas).rgb * vec3(0.46,0.78,0.91);
       float crest = smoothstep(0.145,0.255,bend.y) * smoothstep(-0.06,0.2,bend.x);
       float foam = 1.0-smoothstep(0.0,0.027,abs(shore+bend.y*0.07));
       vec3 pool = mix(vec3(0.002,0.04,0.056),vec3(0.01,0.21,0.25),shore);
       totalEmissiveRadiance += pool + reflected * smoothstep(0.0,0.32,shore)
         + vec3(0.8,1.08,1.2)*(crest + 0.42*foam);
      `,
      );
  };
  return water;
}

/** Sunlit ripples fade into the deeper, cooler water below the cutaway. */
export function creekDepth() {
  const deep = new MeshStandardMaterial({ color: '#082d40', roughness: 0.85 });
  deep.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = breezeTime;
    shader.vertexShader =
      waterline +
      'varying vec2 vDepth;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.y += swell(position.x)*uv.y;\nvDepth = vec2(position.x,1.0-uv.y);',
      );
    shader.fragmentShader =
      'varying vec2 vDepth;\nuniform float uTime;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
       float x = vDepth.x + 1.4*vDepth.y;
       float band = sin(5.1*x+uTime) + sin(8.4*x-0.63*uTime) + cos(19.*x-uTime);
       float y = max(0.,vDepth.y + 0.004*band);
       totalEmissiveRadiance += vec3(0.002,0.21,0.26) * exp(-4.3*y) * (1.+0.13*band)
         + vec3(0.28,0.74,0.68) * exp(-95.*y);
      `,
      );
  };
  return deep;
}

function reeds(parts: BufferGeometry[], rng: Rng, x: number) {
  const z = BANK_Z + rng.range(0.2, 0.8);
  for (let i = 0; i < 5; i++) {
    const rock = new IcosahedronGeometry(1, 1);
    rock.scale(rng.range(0.19, 0.49), rng.range(0.12, 0.42), rng.range(0.15, 0.38));
    rock.rotateZ(rng.range(-0.6, 0.6));
    rock.translate(x + (i - 2) * 0.28, -0.05, BANK_Z + rng.range(0.1, 0.44));
    parts.push(paint(rock, new Color('#45516b').lerp(new Color('#9c998c'), rng.next())));
  }
  for (let i = 0; i < 13; i++) {
    const h = rng.range(0.38, 1.06);
    const lean = rng.range(-0.52, 0.52);
    const dx = x + rng.range(-0.27, 0.27);
    const dz = z + rng.range(-0.18, 0.18);
    const blade = new ConeGeometry(0.05, h, 4);
    blade.translate(0, h / 2, 0);
    blade.rotateZ(lean);
    blade.translate(dx, -0.03, dz);
    parts.push(paint(blade, new Color('#338155').lerp(new Color('#bdd85b'), rng.next())));
    if (h > 0.9) {
      const tip = new CylinderGeometry(0.034, 0.042, 0.23, 8);
      tip.translate(0, h - 0.08, 0);
      tip.rotateZ(lean);
      tip.translate(dx, -0.03, dz);
      parts.push(paint(tip, '#bb653b'));
    }
  }
}

function lily(parts: BufferGeometry[], rng: Rng, x: number, z: number, bloom: boolean) {
  const radius = rng.range(0.2, 0.42);
  const disk = new CircleGeometry(radius, 20, rng.range(0, 6), 5.8);
  disk.rotateX(-Math.PI / 2);
  disk.translate(x, rng.range(0.016, 0.028), z);
  parts.push(paint(disk, rng.next() < 0.5 ? '#6eae44' : '#349062'));
  if (!bloom) return;
  for (let i = 0; i < 10; i++) {
    const petal = new SphereGeometry(0.054, 7, 5);
    petal.scale(1.85, 0.36, 0.81);
    petal.rotateZ(i % 2 ? 0.45 : 1);
    petal.translate(0.071, 0.085, 0);
    petal.rotateY((i * Math.PI) / 5);
    petal.translate(x, 0, z);
    parts.push(paint(petal, i % 2 ? '#ff90ac' : '#fff5ec'));
  }
}

/** Keep all plants behind the crossing so their silhouettes never suggest a foothold. */
export function creekPlants(left: number, right: number, y: number) {
  const group = new Group();
  group.name = 'creek plants';
  const rng = new Rng(717);
  const mat = kitMaterial('reeds', { vertexColors: true, rim: 0.04 });
  for (let start = left + 0.8; start < right - 0.8; start += 12) {
    const parts: BufferGeometry[] = [];
    const end = Math.min(right - 0.8, start + 12);
    for (let x = start; x < end; x += rng.range(1.4, 3.6)) {
      reeds(parts, rng, x);
      const z = rng.range(-4.8, -2.9);
      for (let i = -1; i <= 1; i++)
        lily(parts, rng, x + i * 0.55, z + rng.range(-0.45, 0.45), i === 0);
    }
    const g = mergeParts(parts);
    heightShade(g, 0, 0.95, 0.72);
    const bed = new Mesh(g, mat);
    bed.receiveShadow = true;
    group.add(bed);
  }
  group.position.y = y;
  return group;
}
