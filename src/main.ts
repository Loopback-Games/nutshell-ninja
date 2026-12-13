import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('missing #game canvas');

const renderer = new WebGLRenderer({ canvas, antialias: true });
const scene = new Scene();
scene.background = new Color('#9fc9a8');
const camera = new PerspectiveCamera(30, 1, 0.1, 200);
camera.position.set(0, 1, 8);

scene.add(new HemisphereLight('#9cc8ff', '#5a4a32', 0.9));
const sun = new DirectionalLight('#ffd9a8', 2.6);
sun.position.set(3, 5, 4);
scene.add(sun);

const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: '#c8742f' }));
scene.add(cube);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop((t) => {
  cube.rotation.set(t * 0.0005, t * 0.0008, 0);
  renderer.render(scene, camera);
});
