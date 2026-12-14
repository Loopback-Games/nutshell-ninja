import {
  BoxGeometry,
  Color,
  ConeGeometry,
  Shape,
  ShapeGeometry,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { heightShade, kitMaterial, mergeParts, paint } from './shared';

const wood = '#66321f';
const honey = '#ffab37';
const cream = '#fff0c3';

function oval(x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
  const g = new SphereGeometry(1, 20, 12);
  g.scale(w, h, d);
  g.translate(x, y, z);
  return paint(g, color);
}

function batch(parts: BufferGeometry[]) {
  const m = new Mesh(
    mergeParts(parts),
    kitMaterial('cottage', { vertexColors: true, rim: 0.09 }),
  );
  m.receiveShadow = true;
  return m;
}

function house() {
  const root = new Group();
  const walls = new LatheGeometry(
    [
      new Vector2(1.47, -0.08),
      new Vector2(1.44, 0.2),
      new Vector2(1.34, 0.62),
      new Vector2(1.29, 1.15),
      new Vector2(1.39, 1.78),
    ],
    48,
  );
  paint(walls, '#ffcf90');
  heightShade(walls, 0, 1, 0.32);
  const frame: BufferGeometry[] = [walls];
  const panes: BufferGeometry[] = [];
  // A round plank door with a brass knob, flanked by warm, inset windows.
  for (let i = -3; i <= 3; i++) {
    const h = 2 * Math.sqrt(0.56 ** 2 - (i * 0.155) ** 2);
    const plank = new BoxGeometry(0.15, h, 0.12);
    plank.translate(i * 0.155, 0.68, 1.44);
    frame.push(paint(plank, i % 2 ? '#9b4e2e' : '#b56537'));
  }
  frame.push(paint(new TorusGeometry(0.566, 0.094, 12, 48).translate(0, 0.68, 1.47), wood));
  frame.push(oval(0.35, 0.59, 1.56, 0.072, 0.072, 0.075, honey));
  frame.push(oval(0, 0.04, 1.59, 0.82, 0.12, 0.43, '#988687'));
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const leaf = oval(0, 0.18, 0, 0.1, 0.27, 0.06, j % 2 ? '#9dc651' : '#468b43');
      leaf.rotateZ(j * 0.34 - 1.22).translate(side * 1.1, 0.08, 1.14 + 0.09 * Math.sin(j * 5));
      frame.push(leaf);
    }
  }
  for (const side of [-1, 0, 1]) {
    const angle = 0.87 * side;
    const y = side ? 0.89 : 0.91;
    const z = side ? 1.34 : 1.52;
    const r = side ? 0.32 : 0.17;
    panes.push(oval(0, y, z, r, r, 0.035, cream).rotateY(angle));
    const rim = new TorusGeometry(r, 0.054, 10, 36);
    frame.push(paint(rim.translate(0, y, z).rotateY(angle), wood));
    for (const rotation of [0, Math.PI / 2]) {
      const bar = new BoxGeometry(0.037, 2 * r, 0.04);
      frame.push(
        paint(
          bar
            .rotateZ(rotation)
            .translate(0, y, z + 0.04)
            .rotateY(angle),
          wood,
        ),
      );
    }
  }
  // Flatten the underside of a whole cap so the wavy brim has a rolled edge.
  const cap = new SphereGeometry(1, 64, 48);
  const p = cap.getAttribute('position');
  const uv = cap.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const wave = 0.075 * Math.sin(5 * x + 3 * z) + 0.04 * Math.cos(6 * z);
    const h = y < 0 ? y * 0.34 : y;
    p.setXYZ(i, x * 2.15, 1.78 + h + wave * (1 - y * y), z * 2.15);
    uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.36 - 0.68);
  }
  cap.computeVertexNormals();
  const roof = new Mesh(
    cap,
    kitMaterial('cottage cap', { map: 'mushroom_cap', roughness: 0.6 }),
  );
  const glass = new Mesh(
    mergeParts(panes),
    new MeshStandardMaterial({
      color: cream,
      emissive: new Color(honey),
      emissiveIntensity: 2.1,
    }),
  );
  root.add(batch(frame), roof, glass);
  return root;
}

function greeting() {
  const heart = new Shape();
  heart.moveTo(0, -0.18);
  heart.bezierCurveTo(-0.4, 0.08, -0.12, 0.28, 0, 0.12);
  heart.bezierCurveTo(0.12, 0.28, 0.4, 0.08, 0, -0.18);
  return new Mesh(
    new ShapeGeometry(heart),
    new MeshStandardMaterial({
      color: '#ff638b',
      emissive: '#ff2451',
      emissiveIntensity: 2,
    }),
  );
}

/** The rooftop owl sleeps until Hazel visits the upper path. */
export class MushroomCottage extends Group {
  private readonly head = new Group();
  private readonly eyes = new Group();
  private readonly wings: Mesh[] = [];
  private readonly heart = greeting();
  private time = 0;
  private awake = 0;

  constructor() {
    super();
    const owl = new Group();
    const feathers = '#ff9745';
    const body = [
      oval(0, 0.37, 0, 0.4, 0.43, 0.33, feathers),
      oval(0, 0.33, 0.09, 0.33, 0.33, 0.3, cream),
    ];
    const face = [oval(0, 0, 0, 0.53, 0.42, 0.39, feathers)];
    const eyes: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      body.push(oval(side * 0.19, 0.045, 0.15, 0.12, 0.068, 0.15, honey));
      const tuft = new ConeGeometry(0.17, 0.38, 16);
      tuft.rotateZ(-side * 0.52).translate(side * 0.36, 0.29, 0);
      face.push(paint(tuft, feathers));
      face.push(oval(side * 0.21, 0, 0.25, 0.267, 0.272, 0.158, cream));
      eyes.push(oval(side * 0.21, 0, 0.38, 0.156, 0.18, 0.05, honey));
      eyes.push(oval(side * 0.21, 0, 0.407, 0.13, 0.154, 0.051, '#301c26'));
      eyes.push(oval(side * 0.21 - 0.04, 0.05, 0.453, 0.042, 0.042, 0.018, '#ffffff'));
      const wing = batch([oval(0, -0.17, 0, 0.14, 0.29, 0.19, '#c35627')]);
      wing.position.set(side * 0.35, 0.48, 0);
      this.wings.push(wing);
    }
    face.push(
      paint(
        new ConeGeometry(0.092, 0.18, 8).rotateX(Math.PI).translate(0, -0.13, 0.417),
        honey,
      ),
    );
    this.eyes.add(batch(eyes));
    this.head.add(batch(face), this.eyes);
    this.heart.name = 'owl greeting';
    owl.add(batch(body), this.head, ...this.wings, this.heart);
    owl.position.set(-0.36, 2.69, 0.76);
    owl.scale.setScalar(0.94);
    this.add(house(), owl);
    this.update(0, 0, 0);
  }

  update(x: number, y: number, dt: number) {
    const dx = x - this.position.x;
    const visiting = Math.abs(dx) < 5.5 && y >= this.position.y - 0.4;
    this.time += dt;
    this.awake = MathUtils.damp(this.awake, visiting ? 1 : 0, 6, dt);
    const lift = this.awake;
    const blink = Math.max(0, Math.cos(this.time * 2.2)) ** 110;
    this.eyes.scale.y = 0.065 + 0.935 * lift * (1 - blink);
    this.head.position.y = 0.55 + 0.19 * lift + 0.017 * Math.sin(this.time * 4);
    this.head.rotation.set(0.21, Math.atan2(dx, 5) * lift, 0.28 - 0.36 * lift, 'YXZ');
    for (const wing of this.wings) {
      wing.rotation.z = Math.sign(wing.position.x) * (0.25 + 1.55 * Math.sin(Math.PI * lift));
    }
    const hello = MathUtils.smoothstep(lift, 0.65, 1);
    this.heart.visible = hello > 0;
    this.heart.position.set(0.84, 0.61 + 0.41 * hello + 0.05 * Math.sin(this.time * 3), 0.2);
    this.heart.scale.setScalar(hello * (1 + 0.09 * Math.sin(this.time * 6)));
  }
}
