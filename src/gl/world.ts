import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DepthTexture,
  DoubleSide,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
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
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { BODY_H, BODY_W, CLOSE, marks } from '../state/marks';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import { COTTON, WEAR } from './jeans.glsl';
import { SHEET_FRAG, SHEET_VERT } from './sheet.glsl';
import { STREET_FRAG, STREET_VERT } from './street.glsl';

const SHADOW = 1024;

const FULL_VERT = `precision highp float;
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}
`;
const shader = (parts: readonly string[]): string => `precision highp float;\n${parts.join('\n')}`;
const COPY_FRAG = `precision highp float;
uniform sampler2D uFilm;
uniform vec2 uShare;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 half_ = .5 / vec2(textureSize(uFilm, 0));
  outColor = texture(uFilm, min(vUv * uShare, uShare - half_));
}
`;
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
const bytes = (data: Uint8Array, w: number, h: number): DataTexture => {
  const t = new DataTexture(data, w, h, RedFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

export class World {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(30, 1, 0.01, 90);
  readonly scene = new Scene();
  readonly uniforms = {
    uNoise: { value: noise() as Texture },
    uSun: { value: new Vector3(0.8, 0.24, 0.55).normalize() },
    uSunColor: { value: new Vector3(1.7, 1.54, 1.34) },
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
    uKnee: { value: new Vector2(0.2937, -0.32) },
    uWords: { value: null as Texture | null },
    uDim: { value: 1 },
    uLoom: { value: new Vector3(1, 1, 0) },
    uReed: { value: new Vector3(1, 0, 0) },
    uCentre: { value: new Vector3(0.0715, 0.472, 0.1413) },
    uRoll: { value: 0 },
    uSigns: { value: null as Texture | null },
    uSigns2: { value: null as Texture | null },
    uSignMix: { value: 0 },
    uFresh: { value: new Vector2() },
    uCalm: { value: [new Vector4(), new Vector4()] },
    uWoven: { value: 1 },
    uPaint: { value: new Color().setHex(0xb3140f, NoColorSpace) },
    uBlur: { value: 0 },
    uStand: { value: new Vector3() },
    uFeet: { value: new Vector4() },
  };
  readonly sheet: Mesh;
  readonly street: Mesh[];
  /** What throws a shadow. The pair puts itself here. */
  readonly shadowScene = new Scene();
  private readonly shadow: WebGLRenderTarget;
  private readonly film = new WebGLRenderTarget(4, 4, { samples: 4 });
  private readonly print = new Scene();
  private readonly copy: RawShaderMaterial;
  private readonly sunCamera = new OrthographicCamera(-0.66, 0.66, 0.66, -0.66, 0.1, 5);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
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
    this.copy = this.plain(FULL_VERT, COPY_FRAG, {
      uFilm: { value: this.film.texture },
      uShare: { value: new Vector2(1, 1) },
    });
    this.copy.depthTest = this.copy.depthWrite = false;
    this.copy.blendSrc = OneFactor;
    this.copy.blendDst = OneMinusSrcAlphaFactor;
    const frame = new BufferGeometry();
    frame.setAttribute('position', new BufferAttribute(new Uint8Array(9), 3));
    const page = new Mesh(frame, this.copy);
    page.frustumCulled = false;
    this.print.add(page);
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

  /** A shader with nothing of the street in it. */
  plain(
    vertexShader: string,
    fragmentShader: string,
    uniforms: Record<string, { value: unknown }>,
  ): RawShaderMaterial {
    return new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms });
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
      [0, quad([wall, 0, 46, wall, 0, -46, wall, 5, -46, wall, 5, 46])],
      [1, quad([wall, 0, 46, far, 0, 46, far, 0, -46, wall, 0, -46])],
      [2, quad([far, 0, 46, far, 0, -46, far, 11, -46, far, 11, 46])],
      [2.4, quad([wall - 4, 0, -46, far + 3, 0, -46, far + 3, 8, -46, wall - 4, 8, -46])],
      [2.41, quad([wall - 4, 0, 46, far + 3, 0, 46, far + 3, 8, 46, wall - 4, 8, 46])],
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

  private readonly bias = new Matrix4().fromArray([
    0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1,
  ]);
  castShadow(): void {
    const { sunCamera, uniforms, renderer, shadow } = this;
    const { x, z } = uniforms.uStand.value;
    sunCamera.position.copy(uniforms.uSun.value).multiplyScalar(2.4).add({ x, y: 0.54, z });
    sunCamera.lookAt(x, 0.54, z);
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

  /**
   * Draws into a buffer of its own and copies that to the canvas. The canvas keeps its size whatever
   * happens; when time is short, a smaller corner of the buffer is used. `over` lays the picture on
   * top of the one that is already there.
   */
  shoot(scene: Scene, camera: PerspectiveCamera, over = false): void {
    const { renderer, film, print, copy } = this;
    renderer.setClearColor(0x0d152b, over ? 0 : 1);
    renderer.setRenderTarget(film);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    copy.uniforms['uShare']?.value.set(film.viewport.z / film.width, film.viewport.w / film.height);
    copy.blending = over ? CustomBlending : NoBlending;
    renderer.render(print, camera);
  }
  /** The first use of a shader costs far more than the next ones, so it happens on four hidden pixels. */
  warm(scene: Object3D, camera: PerspectiveCamera | OrthographicCamera, target = this.film): void {
    const { renderer } = this;
    const { z, w } = target.viewport;
    const hidden: Object3D[] = [];
    scene.traverse((o) => {
      if (o.visible) return;
      o.visible = true;
      hidden.push(o);
    });
    target.viewport.set(0, 0, 2, 2);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    target.viewport.set(0, 0, z, w);
    for (const o of hidden) o.visible = false;
  }
  warmShadow(): void {
    this.warm(this.shadowScene, this.sunCamera, this.shadow);
  }
  /** Only when the window changes. */
  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.film.setSize(Math.floor(width * ratio), Math.floor(height * ratio));
    this.camera.aspect = width / height;
  }
  /** Share of the buffer that is drawn, along each side. */
  sharpen(share: number): void {
    const { film } = this;
    film.viewport.set(0, 0, Math.round(film.width * share), Math.round(film.height * share));
  }
  dispose(): void {
    this.shadow.dispose();
    this.film.dispose();
    this.renderer.dispose();
  }
}
