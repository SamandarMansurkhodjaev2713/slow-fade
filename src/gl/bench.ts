import {
  BufferAttribute,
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
} from 'three';
import { BENCH_FRAG, BENCH_VERT, YARN_FRAG, YARN_VERT } from './bench.glsl';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import { COTTON, WEAR } from './jeans.glsl';
import type { World } from './world';

const FOV = 24;
const LIFT = Math.tan((FOV * Math.PI) / 360);

/**
 * Cotton under a microscope is never a pencil: a collapsed tube, bean-shaped, thick-walled when it is
 * ripe and a flat ribbon when it is not. `position`: x round the fibre, y along it from the cut (below
 * nought: on the cut), z how far out.
 */
function yarn(count: number): InstancedBufferGeometry {
  const [sides, rings, hairs] = count > 600 ? [24, 6, 12] : [16, 5, 6];
  const cap = [0.58, 0.86];
  const points: number[] = [0, -1, 0];
  const index: number[] = [];
  for (const out of cap) for (let s = 0; s < sides; s++) points.push(s / sides, -1, out);
  for (let r = 0; r <= rings; r++)
    for (let s = 0; s < sides; s++) points.push(s / sides, (r / rings) ** 1.9, 1);
  for (let s = 0; s < sides; s++) index.push(0, 1 + s, 1 + ((s + 1) % sides));
  for (let r = 0; r < rings + cap.length; r++)
    for (let s = 0; s < sides; s++) {
      const [a, b] = [1 + r * sides + s, 1 + r * sides + ((s + 1) % sides)];
      index.push(a, a + sides, b, b, a + sides, b + sides);
    }
  // torn hairs on the rim: z from 2 (root) to 3 (tip), y tells the two edges apart
  for (let h = 0; h < hairs; h++) {
    const [at, x] = [points.length / 3, (h + 0.5) / hairs];
    for (const t of [0, 0.3, 0.55, 0.8]) points.push(x, -1, 2 + t, x, 1, 2 + t);
    points.push(x, 0, 3);
    for (const k of [0, 2, 4])
      index.push(at + k, at + k + 2, at + k + 1, at + k + 2, at + k + 3, at + k + 1);
    index.push(at + 6, at + 8, at + 7);
  }
  // laid the way seeds sit in a sunflower: even, with no rows to give the machine away
  const fibre = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const chance = (((Math.sin(i * 78.233 + 1) * 43758.5453) % 1) + 1) % 1;
    fibre.set(
      [
        Math.sqrt((i + 0.5) / count) * (0.97 + 0.06 * chance),
        i * 2.39996 + chance * 0.3,
        (0.86 + 0.42 * chance) / Math.sqrt(count),
        chance,
      ],
      i * 4,
    );
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.setIndex(index);
  g.setAttribute('fibre', new InstancedBufferAttribute(fibre, 4));
  g.instanceCount = count;
  return g;
}

/** A second small stage: cloth under a lens, and one thread of it. */
export class Bench {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 0.005, 3);
  readonly uniforms = {
    /** How far this cloth has faded, and how much of it covers the street. */
    uWorn: { value: 0 },
    uOver: { value: 1 },
    uHole: { value: 0 },
    uDarn: { value: null as Texture | null },
    uYarn: { value: new Vector3(0.5, 0, 0.5) },
    uYarnAt: { value: new Matrix4() },
    uDips: { value: 12 },
    uRubbed: { value: 0 },
    uQuiet: { value: 1 },
  };
  readonly sheet: Mesh;
  readonly yarn: Mesh;
  aspect = 1;
  private half = 0.05;

  constructor(
    private readonly world: World,
    fibres = 230,
  ) {
    const cloth = world.material(
      BENCH_VERT,
      [COMMON, DENIM, LIGHT, WEAR, COTTON, BENCH_FRAG],
      this.uniforms,
    );
    cloth.transparent = true;
    cloth.premultipliedAlpha = true;
    this.sheet = new Mesh(new PlaneGeometry(1.1, 0.7), cloth);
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
    this.half = half;
  }
  private readonly spot = new Vector3();
  private readonly turn = new Matrix4();
  /**
   * x and y in halves of the screen, size: radius of the thread in halves of its height, z: how far it
   * stands out of the cloth, in the same measure. Below nought it is still in there.
   */
  hang(
    x: number,
    y: number,
    size: number,
    tiltX: number,
    tiltY: number,
    roll: number,
    z = 0.9,
  ): void {
    const { uYarnAt } = this.uniforms;
    const { half } = this;
    uYarnAt.value
      .makeRotationZ(roll)
      .premultiply(this.turn.makeRotationX(tiltX))
      .premultiply(this.turn.makeRotationY(tiltY))
      .scale(this.spot.setScalar(size * half))
      .setPosition(x * half * this.aspect, y * half, half * z);
  }
  /** `over`: on top of the street that has just been drawn. */
  draw(over = false): void {
    this.world.shoot(this.scene, this.camera, over);
  }
}
