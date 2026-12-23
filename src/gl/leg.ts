import {
  BufferAttribute,
  BufferGeometry,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  type RawShaderMaterial,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { Cut } from '../state/cuts';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import { COTTON, WEAR } from './jeans.glsl';
import { FOLDS_FRAG, FULL_VERT, LEG_FRAG, LEG_VERT, SLOPE_FRAG } from './leg.glsl';
import type { World } from './world';

/** Radius at the thigh, the knee and the hem, and the length to the ground, metres. */
const CUTS: Record<Cut, readonly [number, number, number, number]> = {
  straight: [0.098, 0.079, 0.074, 1.0],
  taper: [0.101, 0.074, 0.06, 0.985],
  wide: [0.11, 0.1, 0.1, 1.0],
};
const CUFF = 0.046;
const HIP = 0.034;

/** Rows of quads round the leg between two heights. z tells the turned-up part from the leg. */
function tube(
  from: number,
  to: number,
  rows: number,
  turned: 0 | 1,
): { at: number[]; index: number[] } {
  const around = 150;
  const at: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= around; c++)
      at.push((c / around - 0.5) * 2 * Math.PI, from + ((to - from) * r) / rows, turned);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < around; c++) {
      const i = r * (around + 1) + c;
      index.push(i, i + around + 1, i + 1, i + 1, i + around + 1, i + around + 2);
    }
  return { at, index };
}

/**
 * One leg in front of the wall, close enough to read its seams. The pair it belongs to is out of the
 * picture and only its shadow walks along.
 */
export class Leg {
  readonly group = new Group();
  readonly uniforms = {
    uCut: { value: new Vector4(...CUTS.straight) },
    uFolds: { value: null as WebGLRenderTarget['texture'] | null },
    uRoll: { value: 0 },
    uStep: { value: new Vector3() },
    uPlaced: { value: new Vector2() },
    uHasShadow: { value: 0 },
  };
  private readonly material: RawShaderMaterial;
  private baked: WebGLRenderTarget | null = null;

  constructor(private readonly world: World) {
    this.material = world.material(
      LEG_VERT,
      [COMMON, DENIM, LIGHT, WEAR, COTTON, LEG_FRAG],
      this.uniforms,
    );
    this.sew('straight');
    world.scene.add(this.group);
  }
  sew(cut: Cut): void {
    const [thigh, knee, hem, long] = CUTS[cut];
    this.uniforms.uCut.value.set(thigh, knee, hem, long);
    for (const m of this.group.children)
      if (m instanceof Mesh) (m.geometry as BufferGeometry).dispose();
    this.group.clear();
    for (const part of [tube(0, long - CUFF * 0.5, 420, 0), tube(long - CUFF, long, 24, 1)]) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(part.at), 3));
      g.setIndex(part.index);
      const mesh = new Mesh(g, this.material);
      mesh.frustumCulled = false;
      // first, so that the street is not worked out behind it
      mesh.renderOrder = -1;
      this.group.add(mesh);
    }
  }
  /** Folds do not change, so they are worked out once, on the graphics card. */
  bake(): void {
    if (this.baked) return;
    const { renderer } = this.world;
    const target = (): WebGLRenderTarget => {
      const t = new WebGLRenderTarget(768, 1280, {
        type: HalfFloatType,
        format: RGBAFormat,
        depthBuffer: false,
      });
      t.texture.minFilter = t.texture.magFilter = LinearFilter;
      return t;
    };
    const [raw, done] = [target(), target()];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    const scene = new Scene();
    const run = (material: RawShaderMaterial, to: WebGLRenderTarget): void => {
      material.depthTest = false;
      const mesh = new Mesh(g, material);
      mesh.frustumCulled = false;
      scene.clear();
      scene.add(mesh);
      renderer.setRenderTarget(to);
      renderer.render(scene, this.world.camera);
      material.dispose();
    };
    run(
      this.world.plain(FULL_VERT, FOLDS_FRAG, {
        uNoise: this.world.uniforms.uNoise,
        uCut: this.uniforms.uCut,
      }),
      raw,
    );
    run(this.world.plain(FULL_VERT, SLOPE_FRAG, { uHeight: { value: raw.texture } }), done);
    renderer.setRenderTarget(null);
    raw.dispose();
    g.dispose();
    this.baked = done;
    this.uniforms.uFolds.value = done.texture;
  }
  get long(): number {
    return this.uniforms.uCut.value.w;
  }
  girth(v: number): number {
    const { x, y, z } = this.uniforms.uCut.value;
    const s = (a: number, b: number): number => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const r = v < 0.56 ? x + (y - x) * s(0.26, 0.56) : y + (z - y) * s(0.56, 0.96);
    return r + HIP * (1 - s(0.02, 0.3));
  }
  /** A step is a swing of a few centimetres here: the camera walks along with the leg. */
  step(phase: number, pace: number): void {
    const a = phase * Math.PI * 2;
    this.uniforms.uStep.value.set(
      Math.sin(a) * 0.05 * pace,
      Math.abs(Math.cos(a)) * 0.006 * pace,
      Math.sin(a - 0.9) * 0.045 * pace,
    );
  }
  /** Where a point of the cloth is: angle round the leg and metres down from the waist. */
  point(angle: number, v: number, grip: number, out: Vector3): Vector3 {
    const r = this.girth(v);
    const { uStep, uCut } = this.uniforms;
    const { x, y, z } = uStep.value;
    return out.set(
      this.world.uniforms.uCentre.value.x + Math.sin(angle) * r,
      uCut.value.w - v + 0.018 + y * grip,
      Math.cos(angle) * r + (x * Math.max(0, v - 0.1) + z * Math.max(0, v - 0.53)) * grip,
    );
  }
}
