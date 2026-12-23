import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DepthTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  SphereGeometry,
  type Texture,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Cut } from '../state/cuts';
import { BODY_H, BODY_W, CLOSE, marks } from '../state/marks';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import { COTTON, JEANS_FRAG, JEANS_VERT, SHADOW_FRAG, WEAR } from './jeans.glsl';
import { PARTS_FRAG, PARTS_VERT, STITCH_VERT } from './parts.glsl';
import { SHEET_FRAG, SHEET_VERT } from './sheet.glsl';
import { STREET_FRAG, STREET_VERT } from './street.glsl';
import { sew } from './tailor';
import { loadWalk, poseWalk, type Walk } from './walk';

const ACROSS = 160;
/** Column and row of the grid that face straight ahead at the knee. */
export const KNEE = { column: 11, row: 68 } as const;
const SHADOW = 1024;

const shader = (parts: readonly string[]): string => `precision highp float;\n${parts.join('\n')}`;
const VERT_HEAD = `precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 projectionMatrix, viewMatrix;
in vec3 position;
`;
const FRAG_HEAD = 'uniform vec3 cameraPosition;\n';

/** Four independent layers of soft noise that repeat without a seam. */
function noise(size = 256): DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const fade = (t: number): number => t * t * (3 - 2 * t);
  for (let layer = 0; layer < 4; layer++) {
    const sum = new Float32Array(size * size);
    for (const [cells, weight] of [
      [8, 0.5],
      [16, 0.27],
      [32, 0.15],
      [64, 0.09],
      [128, 0.06],
    ] as const) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      const step = size / cells;
      for (let y = 0; y < size; y++) {
        const [gy, fy] = [Math.floor(y / step), fade((y % step) / step)];
        for (let x = 0; x < size; x++) {
          const [gx, fx] = [Math.floor(x / step), fade((x % step) / step)];
          const [x1, y1] = [(gx + 1) % cells, (gy + 1) % cells];
          const top = (grid[gy * cells + gx] ?? 0) * (1 - fx) + (grid[gy * cells + x1] ?? 0) * fx;
          const low = (grid[y1 * cells + gx] ?? 0) * (1 - fx) + (grid[y1 * cells + x1] ?? 0) * fx;
          sum[y * size + x] = (sum[y * size + x] ?? 0) + (top * (1 - fy) + low * fy) * weight;
        }
      }
    }
    // spread over the whole byte: thresholds in the shaders then mean the same for every layer
    let [min, max] = [Infinity, -Infinity];
    for (const v of sum) [min, max] = [Math.min(min, v), Math.max(max, v)];
    sum.forEach((v, i) => (data[i * 4 + layer] = ((v - min) / (max - min)) * 255));
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
const floats = (data: Float32Array, rows: number): DataTexture => {
  const t = new DataTexture(data, ACROSS, rows, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  return t;
};
const bytes = (data: Uint8Array, w: number, h: number): DataTexture => {
  const t = new DataTexture(data, w, h, RedFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

function partsOf({
  data,
  index,
  floats: n,
}: {
  data: Float32Array;
  index: Uint32Array;
  floats: number;
}): BufferGeometry {
  const g = new BufferGeometry();
  const packed = new InterleavedBuffer(data, n);
  g.setAttribute('position', new InterleavedBufferAttribute(packed, 3, 4));
  g.setAttribute('cell', new InterleavedBufferAttribute(packed, 4, 0));
  g.setAttribute('offset', new InterleavedBufferAttribute(packed, 3, 4));
  g.setAttribute('facing', new InterleavedBufferAttribute(packed, 3, 7));
  g.setAttribute('stuff', new InterleavedBufferAttribute(packed, 4, 10));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
/** A five-sided bead, seven rings long, repeated for every stitch. */
function stitchesOf(seams: Float32Array): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  const points: number[] = [];
  const index: number[] = [];
  const [rings, sides] = [5, 5];
  for (let r = 0; r < rings; r++) {
    const x = (r / (rings - 1)) * 2 - 1;
    const thick = Math.sqrt(Math.max(0.12, 1 - x ** 4));
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      points.push(x, Math.cos(a) * thick, Math.sin(a) * thick);
      if (r === rings - 1) continue;
      const [i, j] = [r * sides + s, r * sides + ((s + 1) % sides)];
      index.push(i, j, j + sides, i, j + sides, i + sides);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.setIndex(index);
  const count = seams.length / 6;
  const cell = new Float32Array(count * 4);
  const turn = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    cell.set(seams.subarray(i * 6, i * 6 + 4), i * 4);
    turn.set(seams.subarray(i * 6 + 4, i * 6 + 6), i * 2);
  }
  g.setAttribute('cell', new InstancedBufferAttribute(cell, 4));
  g.setAttribute('turn', new InstancedBufferAttribute(turn, 2));
  g.instanceCount = count;
  return g;
}

/** How the pair stands in this frame. */
export interface Pose {
  /** Share of a step cycle, any real number. */
  phase: number;
  /** 0: the leg is still a flat sheet of cloth, 1: it has rolled up and hangs. */
  rolled: number;
}

export class World {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(30, 1, 0.01, 90);
  readonly scene = new Scene();
  readonly uniforms = {
    uNoise: { value: noise() as Texture },
    uSun: { value: new Vector3(0.8, 0.24, 0.55).normalize() },
    uSunColor: { value: new Vector3(1.3, 1.2, 1.08) },
    uSky: { value: new Vector3(0.27, 0.335, 0.46) },
    uBounce: { value: new Vector3(0.46, 0.45, 0.44) },
    uSeason: { value: 1 },
    uStroll: { value: 0 },
    uTime: { value: 0 },
    uShade: { value: 1 },
    uShadow: { value: null as Texture | null },
    uShadowMatrix: { value: new Matrix4() },
    uHasShadow: { value: 0 },
    uClose: { value: bytes(marks.close, CLOSE, CLOSE) as Texture },
    uBody: { value: bytes(marks.body, BODY_W * 2, BODY_H) as Texture },
    uYears: { value: 0 },
    uKnee: { value: new Vector2(-0.033, -0.53) },
    uWords: { value: null as Texture | null },
    uDim: { value: 1 },
    uLoom: { value: new Vector3(1, 1, 0) },
    uCentre: { value: new Vector3(0.09, 0.5, 0.09) },
    uSigns: { value: null as Texture | null },
    uSignMix: { value: 0 },
    uWoven: { value: 1 },
    uPaint: { value: new Color().setHex(0xb3140f, NoColorSpace) },
    uBlur: { value: 0 },
    uPlace: { value: null as Texture | null },
    uFace: { value: null as Texture | null },
    uHalf: { value: 0 },
    uBrand: { value: null as Texture | null },
  };
  readonly sheet: Mesh;
  readonly street: Mesh[];
  walk: Walk | null = null;
  /** Cloth first, then what is sewn on it. */
  readonly jeans = new Group();
  /** Current cloth, four floats a point: x, y, z, ambient light. */
  points = new Float32Array(0);
  normals = new Float32Array(0);
  private readonly shadow: WebGLRenderTarget;
  private readonly sunCamera = new OrthographicCamera(-0.62, 0.62, 0.68, -0.68, 0.1, 5);
  private readonly shadowScene = new Scene();
  private readonly walks = new Map<Cut, Promise<Walk>>();
  private readonly models: string;
  private readonly flat = { k: new Vector3() };

  constructor(canvas: HTMLCanvasElement, models: string) {
    this.models = models;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.shadow = new WebGLRenderTarget(SHADOW, SHADOW, {
      depthTexture: new DepthTexture(SHADOW, SHADOW, UnsignedIntType),
    });
    this.uniforms.uShadow.value = this.shadow.depthTexture;
    marks.watch(() => {
      this.uniforms.uClose.value.needsUpdate = true;
      this.uniforms.uBody.value.needsUpdate = true;
    });
    this.sheet = new Mesh(
      new PlaneGeometry(1.2, 1.2),
      this.material(SHEET_VERT, [COMMON, DENIM, LIGHT, WEAR, COTTON, SHEET_FRAG]),
    );
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
    this.street = this.buildStreet();
    this.scene.add(...this.street);
  }

  material(
    vert: string,
    frag: readonly string[],
    extra: Record<string, { value: unknown }> = {},
  ): RawShaderMaterial {
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERT_HEAD + vert,
      fragmentShader: shader([FRAG_HEAD, ...frag]),
      uniforms: { ...this.uniforms, ...extra },
      side: DoubleSide,
    });
  }

  private buildStreet(): Mesh[] {
    const quad = (points: readonly number[]): BufferGeometry => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    };
    const [wall, far] = [-1.15, 9];
    const parts: readonly [number, BufferGeometry][] = [
      [0, quad([wall, 0, 14, wall, 0, -46, wall, 5, -46, wall, 5, 14])],
      [1, quad([wall, 0, 14, far, 0, 14, far, 0, -46, wall, 0, -46])],
      [2, quad([far, 0, 14, far, 0, -46, far, 11, -46, far, 11, 14])],
      [2.4, quad([wall - 4, 0, -46, far + 3, 0, -46, far + 3, 8, -46, wall - 4, 8, -46])],
      [3, new SphereGeometry(85, 24, 12)],
    ];
    return parts.map(([part, geometry]) => {
      const mesh = new Mesh(
        geometry,
        this.material(STREET_VERT, [COMMON, LIGHT, STREET_FRAG], { uPart: { value: part } }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = part;
      return mesh;
    });
  }

  fetchWalk(cut: Cut): Promise<Walk> {
    let job = this.walks.get(cut);
    if (!job) {
      job = loadWalk(`${this.models}${cut}.bin`, cut);
      this.walks.set(cut, job);
      job.catch(() => this.walks.delete(cut));
    }
    return job;
  }

  /** Puts another cut on the same street. */
  wear(walk: Walk): void {
    if (this.walk === walk) return;
    this.walk = walk;
    // the texture is a full rectangle, so the last row is padded
    const size = Math.ceil(walk.count / ACROSS) * ACROSS * 4;
    if (this.points.length !== size) {
      this.points = new Float32Array(size);
      this.normals = new Float32Array(size);
      for (const [key, data] of [
        ['uPlace', this.points],
        ['uFace', this.normals],
      ] as const) {
        this.uniforms[key].value?.dispose();
        this.uniforms[key].value = floats(data, Math.ceil(walk.count / ACROSS));
      }
    }
    for (const part of this.jeans.children)
      if (part instanceof Mesh) (part.geometry as BufferGeometry).dispose();
    this.jeans.clear();
    this.shadowScene.clear();
    this.uniforms.uHalf.value = walk.count / 2;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Uint8Array(walk.count * 3), 3));
    g.setAttribute('cloth', new BufferAttribute(walk.cloth, 4));
    g.setAttribute(
      'down',
      new BufferAttribute(
        Float32Array.from(
          { length: walk.count },
          (_, i) => walk.rowHeights[walk.cloth[i * 4 + 1] ?? 0] ?? 0,
        ),
        1,
      ),
    );
    g.setAttribute('wear', new BufferAttribute(walk.wear, 2, true));
    g.setIndex(new BufferAttribute(walk.index, 1));
    const made = (this.made ??= {
      cloth: this.material(JEANS_VERT, [COMMON, DENIM, LIGHT, WEAR, COTTON, JEANS_FRAG]),
      cast: this.material(JEANS_VERT, [SHADOW_FRAG]),
      parts: this.material(PARTS_VERT, [COMMON, DENIM, LIGHT, COTTON, PARTS_FRAG]),
      stitch: this.material(STITCH_VERT, [COMMON, DENIM, LIGHT, COTTON, PARTS_FRAG]),
    });
    const sewn = sew(walk);
    this.jeans.add(
      new Mesh(g, made.cloth),
      new Mesh(partsOf(sewn.parts()), made.parts),
      new Mesh(stitchesOf(sewn.seams()), made.stitch),
    );
    for (const part of this.jeans.children) part.frustumCulled = false;
    this.scene.add(this.jeans);
    const cast = new Mesh(g, made.cast);
    cast.frustumCulled = false;
    this.shadowScene.add(cast);
    const pitch = walk.cloth[this.vertex(1, KNEE.row, KNEE.column) * 4 + 2] ?? 0.008;
    this.uniforms.uKnee.value.set((KNEE.column - 15) * pitch, -(walk.rowHeights[KNEE.row] ?? 0.5));
  }
  private made: Record<'cloth' | 'cast' | 'parts' | 'stitch', RawShaderMaterial> | null = null;

  /** Index of a grid point. side 1 is on the right of the picture when the pair walks at you. */
  vertex(side: 0 | 1, row: number, column: number): number {
    const w = this.walk;
    if (!w) return 0;
    const seat = w.seat.cols * w.seat.rows;
    const base = (side * w.count) / 2;
    if (row < w.seat.rows - 1) return base + row * w.seat.cols + column;
    return (
      base +
      seat +
      (row - w.seat.rows + 1) * w.leg.cols +
      ((column + (w.leg.cols - w.seat.cols) / 2 + w.leg.cols - 1) % (w.leg.cols - 1))
    );
  }
  point(index: number, out: Vector3): Vector3 {
    return out.fromArray(this.points, index * 4);
  }

  pose({ phase, rolled }: Pose): void {
    const { walk, points, normals } = this;
    if (!walk) return;
    poseWalk(walk, phase, points, normals);
    if (rolled < 1) this.unroll(walk, rolled);
    for (const key of ['uPlace', 'uFace'] as const) {
      const t = this.uniforms[key].value;
      if (t) t.needsUpdate = true;
    }
  }

  /**
   * The leg of the first screen, opened out flat. Its curvature grows from nothing to the girth of
   * the leg, so the sheet rolls up the way a cut panel does, and only then takes the folds of the walk.
   */
  private unroll(walk: Walk, rolled: number): void {
    const { points, normals } = this;
    const k = this.point(this.vertex(1, KNEE.row, KNEE.column), this.flat.k);
    const v0 = walk.rowHeights[KNEE.row] ?? 0;
    const bend = Math.min(1, rolled / 0.62);
    const hang = Math.max(0, (rolled - 0.3) / 0.7);
    const mix = hang * hang * (3 - 2 * hang);
    for (let i = walk.count / 2; i < walk.count; i++) {
      const [c = 0, r = 0, pitch = 0] = [
        walk.cloth[i * 4],
        walk.cloth[i * 4 + 1],
        walk.cloth[i * 4 + 2],
      ];
      const u = (c - KNEE.column) * pitch;
      const curve = (bend * bend * (2 * Math.PI)) / (pitch * 76);
      const a = u * curve;
      const small = Math.abs(a) < 1e-4;
      const x = k.x + (small ? u : Math.sin(a) / curve);
      const z = k.z - (small ? 0 : (1 - Math.cos(a)) / curve);
      const y = k.y + v0 - (walk.rowHeights[r] ?? 0);
      const o = i * 4;
      for (const [n, flat, face] of [
        [0, x, Math.sin(a)],
        [1, y, 0],
        [2, z, Math.cos(a)],
      ] as const) {
        points[o + n] = flat + ((points[o + n] ?? 0) - flat) * mix;
        normals[o + n] = face + ((normals[o + n] ?? 0) - face) * mix;
      }
      points[o + 3] = 1 + ((points[o + 3] ?? 1) - 1) * mix;
    }
  }

  private readonly bias = new Matrix4().set(
    0.5,
    0,
    0,
    0.5,
    0,
    0.5,
    0,
    0.5,
    0,
    0,
    0.5,
    0.5,
    0,
    0,
    0,
    1,
  );
  castShadow(): void {
    const { sunCamera, uniforms, renderer, shadow } = this;
    if (!this.walk) return;
    sunCamera.position.copy(uniforms.uSun.value).multiplyScalar(2.4).add({ x: 0, y: 0.54, z: 0 });
    sunCamera.lookAt(0, 0.54, 0);
    sunCamera.updateMatrixWorld();
    uniforms.uShadowMatrix.value
      .copy(this.bias)
      .multiply(sunCamera.projectionMatrix)
      .multiply(sunCamera.matrixWorldInverse);
    uniforms.uHasShadow.value = 0;
    renderer.setRenderTarget(shadow);
    renderer.clear();
    renderer.render(this.shadowScene, sunCamera);
    renderer.setRenderTarget(null);
    uniforms.uHasShadow.value = 1;
  }

  draw(): void {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
  }
  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
  }
  dispose(): void {
    this.shadow.dispose();
    this.renderer.dispose();
  }
}
