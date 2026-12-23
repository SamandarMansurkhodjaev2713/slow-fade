import {
  BufferAttribute,
  type CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  type RawShaderMaterial,
  Scene,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import { SHEET_TURN, SHEET_TURN_FRAG, YARN_FRAG, YARN_VERT } from './bench.glsl';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import { COTTON, WEAR } from './jeans.glsl';
import type { World } from './world';

const FOV = 24;
const LIFT = Math.tan((FOV * Math.PI) / 360);

/** Fibres laid the way seeds sit in a sunflower: even, with no rows to give the machine away. */
function yarn(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  const [sides, rings] = [6, 16];
  const points: number[] = [];
  const index: number[] = [];
  // the cap: its middle, then the tube from the cut inwards, tighter steps near the cut
  points.push(0, 0, 0);
  for (let r = 0; r <= rings; r++)
    for (let s = 0; s < sides; s++) points.push(s / sides, (r / rings) ** 1.8, r ? 1 : 0.92);
  for (let s = 0; s < sides; s++) index.push(0, 1 + s, 1 + ((s + 1) % sides));
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < sides; s++) {
      const [a, b] = [1 + r * sides + s, 1 + r * sides + ((s + 1) % sides)];
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.setIndex(index);
  const fibres = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const chance = (((Math.sin(i * 78.233 + 1) * 43758.5453) % 1) + 1) % 1;
    fibres.set(
      [
        Math.sqrt((i + 0.5) / count) * (0.97 + 0.06 * chance),
        i * 2.39996 + chance * 0.3,
        (0.86 + 0.42 * chance) / Math.sqrt(count),
        chance,
      ],
      i * 4,
    );
  }
  g.setAttribute('fibre', new InstancedBufferAttribute(fibres, 4));
  g.instanceCount = count;
  return g;
}

/** A second small stage in front of the street: cloth under the hands, and one thread of it. */
export class Bench {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 0.005, 3);
  readonly uniforms = {
    uFold: { value: new Vector4(1, 0.008, 0, 1) },
    uView: { value: new Vector3(0.1, 0.05, 2) },
    uHole: { value: 0 },
    uDarn: { value: null as Texture | null },
    uLabel: { value: new Vector4(0, 0.1, 0.045, 0.03) },
    uLabelMap: { value: null as Texture | null },
    uYarn: { value: new Vector3(0.5, 0, 0.5) },
    uYarnAt: { value: new Matrix4() },
    uDips: { value: 12 },
    uRubbed: { value: 0 },
    uQuiet: { value: 1 },
  };
  readonly sheet: Mesh;
  readonly yarn: Mesh;
  private aspect = 1;

  constructor(
    private readonly world: World,
    fibres = 230,
  ) {
    const cloth = world.material(
      SHEET_TURN,
      [COMMON, DENIM, LIGHT, WEAR, COTTON, SHEET_TURN_FRAG],
      this.uniforms,
    );
    cloth.transparent = true;
    cloth.premultipliedAlpha = true;
    this.sheet = new Mesh(new PlaneGeometry(1.1, 0.7, 8, 220), cloth);
    this.yarn = new Mesh(
      yarn(fibres),
      world.material(YARN_VERT, [COMMON, DENIM, LIGHT, COTTON, YARN_FRAG], this.uniforms),
    );
    this.sheet.frustumCulled = this.yarn.frustumCulled = false;
    this.yarn.visible = false;
    this.scene.add(this.sheet, this.yarn);
  }
  get materials(): RawShaderMaterial[] {
    return [this.sheet, this.yarn].map((m) => m.material as RawShaderMaterial);
  }
  setLabel(map: CanvasTexture): void {
    this.uniforms.uLabelMap.value = map;
  }
  resize(width: number, height: number): void {
    this.aspect = width / height;
  }
  /** Half height of cloth on screen, metres. */
  frame(half: number): void {
    const { camera } = this;
    camera.aspect = this.aspect;
    camera.position.set(0, 0, half / LIFT);
    camera.near = camera.position.z * 0.2;
    camera.far = camera.position.z * 4;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.uniforms.uView.value.x = half * this.aspect;
    this.uniforms.uView.value.y = half;
  }
  private readonly spot = new Vector3();
  private readonly turn = new Matrix4();
  /** x and y in halves of the screen, size: radius of the thread in halves of its height. */
  hang(x: number, y: number, size: number, tiltX: number, tiltY: number, roll: number): void {
    const { uYarnAt, uView } = this.uniforms;
    const half = uView.value.y;
    uYarnAt.value
      .makeRotationZ(roll)
      .premultiply(this.turn.makeRotationX(tiltX))
      .premultiply(this.turn.makeRotationY(tiltY))
      .scale(this.spot.setScalar(size * half))
      .setPosition(x * uView.value.x, y * half, half * 0.9);
  }
  /** `over`: on top of the street that has just been drawn. */
  draw(over = false): void {
    this.world.shoot(this.scene, this.camera, over);
  }
}
