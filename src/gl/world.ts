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
import { BOLT_FRAG } from './bolt.glsl';
import { ledge } from './ledge';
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
  vec2 last = uShare - half_, at = min(vUv * uShare, last);
  if (uShare.x > .999) { outColor = texture(uFilm, at); return; }
  // stretched: a curve through sixteen pixels instead of a straight line between four, or every edge turns into stairs
  vec2 size = vec2(textureSize(uFilm, 0)), p = at * size - .5, c = floor(p) + .5, f = p + .5 - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
  vec2 a = min((c - 1.) / size, last), b = min((c + w2 / w12) / size, last), d = min((c + 2.) / size, last);
  vec4 sum = texture(uFilm, vec2(b.x, a.y)) * w12.x * w0.y + texture(uFilm, vec2(a.x, b.y)) * w0.x * w12.y + texture(uFilm, b) * w12.x * w12.y + texture(uFilm, vec2(d.x, b.y)) * w3.x * w12.y + texture(uFilm, vec2(b.x, d.y)) * w12.x * w3.y;
  outColor = clamp(sum / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0., 1.);
}
`;
const VERT_HEAD = `precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 projectionMatrix, viewMatrix;
in vec3 position;
`;
const FRAG_HEAD = 'uniform vec3 cameraPosition;\n';

const NOISE = 256;
/** A blank sheet until the grain of the world has been worked out on another thread. */
function noise(): DataTexture {
  const t = new DataTexture(
    new Uint8Array(NOISE * NOISE * 4),
    NOISE,
    NOISE,
    RGBAFormat,
    UnsignedByteType,
  );
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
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

/** Made on its own, before the rest: getting hold of the graphics card takes the longest of all. */
export const painter = (canvas: HTMLCanvasElement): WebGLRenderer =>
  new WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });

export class World {
  readonly renderer: WebGLRenderer;
  /** Nothing can be drawn before the noise is there. */
  readonly ready: Promise<void>;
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
    uCell: { value: -9 },
    uTime: { value: 0 },
    uShade: { value: 1 },
    /** How much of the picture is the white middle of a thread. */
    uMilk: { value: 0 },
    /** Night, the lamp over the pavement nearest to the pair, and its light at arm's length. */
    uNight: { value: 0 },
    /** Where along the street the lit workshop is. */
    uWindow: { value: 0 },
    uLamp: { value: new Vector3(1.35, 2.9, 0) },
    uLampColor: { value: new Vector3() },
    /** Snow on the slabs, dry leaves on them, and how freshly the whole wall has been limed. */
    uGround: { value: new Vector3(0, 0, 0) },
    uThings: { value: null as Texture | null },
    /** The stone at the last number: whether it is there, and where along the street. */
    uLedge: { value: new Vector2() },
    /** Where on it somebody sits: across, how heavily, along; and which way they look. */
    uSat: { value: new Vector3() },
    uTurn: { value: 0 },
    uFeet2: { value: new Vector4(99, 99, 99, 99) },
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
  /** Low stone in front of the wall, to sit on. */
  readonly ledge: Mesh;
  /** What throws a shadow. The pair puts itself here. */
  readonly shadowScene = new Scene();
  readonly shadow: WebGLRenderTarget;
  private readonly film = new WebGLRenderTarget(4, 4, { samples: 4 });
  private readonly old = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly over = new Scene();
  private readonly bolt: RawShaderMaterial;
  private readonly print = new Scene();
  private readonly copy: RawShaderMaterial;
  private readonly sunCamera = new OrthographicCamera(-0.66, 0.66, 0.66, -0.66, 0.1, 5);

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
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
    this.bolt = this.plain(FULL_VERT, BOLT_FRAG, {
      uOld: { value: this.old.texture },
      uPull: { value: new Vector3() },
    });
    this.bolt.depthTest = this.bolt.depthWrite = false;
    this.bolt.blending = CustomBlending;
    this.bolt.blendSrc = OneFactor;
    this.bolt.blendDst = OneMinusSrcAlphaFactor;
    for (const [scene, material] of [
      [this.print, this.copy],
      [this.over, this.bolt],
    ] as const) {
      const page = new Mesh(frame, material);
      page.frustumCulled = false;
      scene.add(page);
    }
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.ready = this.grain();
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
    this.ledge = ledge(this);
    this.scene.add(...this.street, this.ledge);
  }

  private grain(): Promise<void> {
    return new Promise((done) => {
      const worker = new Worker(new URL('./noise.worker.ts', import.meta.url), { type: 'module' });
      const end = (): void => {
        worker.terminate();
        done();
      };
      worker.onmessage = (e: MessageEvent<Uint8Array<ArrayBuffer>>) => {
        const t = this.uniforms.uNoise.value;
        t.image = { data: e.data, width: NOISE, height: NOISE };
        t.needsUpdate = true;
        this.renderer.initTexture(t);
        end();
      };
      worker.onerror = end;
      worker.postMessage(NOISE);
    });
  }
  /**
   * Shaders are built for the buffer they will draw into: asked for with the wrong one, they would be
   * built a second time in the middle of a frame.
   */
  async compile(
    scene: Object3D,
    camera: PerspectiveCamera | OrthographicCamera,
    target: WebGLRenderTarget | null = this.film,
  ): Promise<void> {
    const { renderer } = this;
    renderer.setRenderTarget(target);
    const built = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await built;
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
  /** Metres the sun looks at besides the pair, towards the one beside it. */
  spread = 0;
  private readonly cast = new Float64Array(13);
  private skipped = 0;
  /**
   * `shape` is whatever else decides how the pair looks to the sun. While nothing of it changes, only
   * the air moves the legs, by a millimetre or two, and every fourth shadow will do.
   */
  castShadow(...shape: readonly number[]): void {
    const { sunCamera, uniforms, renderer, shadow } = this;
    const { spread } = this;
    const { x, y, z: stood } = uniforms.uStand.value;
    const z = stood + spread / 2;
    let same = true;
    [x, y, z, ...uniforms.uSun.value, ...shape].forEach((v, i) => {
      if (this.cast[i] !== v) same = false;
      this.cast[i] = v;
    });
    if (same && this.skipped++ < 3) {
      uniforms.uHasShadow.value = 1;
      return;
    }
    this.skipped = 1;
    const half = 0.66 + spread / 2;
    if (sunCamera.right !== half) {
      sunCamera.right = sunCamera.top = half;
      sunCamera.left = sunCamera.bottom = -half;
      sunCamera.updateProjectionMatrix();
    }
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
  /**
   * The picture that is on the screen now becomes cloth on a bolt: it is kept, and rolled off the next
   * ones. `way` is 1 going down the page.
   */
  keep(way: number, aspect: number): void {
    const { renderer, old, copy, print, film, bolt } = this;
    if (old.width !== film.width || old.height !== film.height)
      old.setSize(film.width, film.height);
    copy.uniforms['uShare']?.value.set(film.viewport.z / film.width, film.viewport.w / film.height);
    copy.blending = NoBlending;
    renderer.setRenderTarget(old);
    renderer.render(print, this.camera);
    renderer.setRenderTarget(null);
    (bolt.uniforms['uPull']?.value as Vector3).set(0, way, aspect);
  }
  /** Lays what is left of the old picture over the new one. */
  unroll(share: number): void {
    (this.bolt.uniforms['uPull']?.value as Vector3).x = share;
    this.renderer.render(this.over, this.camera);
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
  /** Until the graphics card has done everything it was asked for: what it builds shows as one long frame otherwise. */
  settled(): Promise<void> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise((done) => {
      const look = (): void => {
        if (!mark || gl.isContextLost() || gl.clientWaitSync(mark, 0, 0) !== gl.TIMEOUT_EXPIRED) {
          gl.deleteSync(mark);
          done();
        } else setTimeout(look, 12);
      };
      look();
    });
  }
  compilePage(): Promise<void> {
    return this.compile(this.print, this.camera, null);
  }
  /** In a quiet moment, long before anybody goes far: the buffer for the old picture, and its shader. */
  async warmBolt(): Promise<void> {
    await this.compile(this.print, this.camera, this.old);
    await this.compile(this.over, this.camera, null);
    this.keep(1, 1);
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, 1, 1);
    this.unroll(0.5);
    this.renderer.setScissorTest(false);
  }
  /** Both ways of putting the buffer on the page, into one pixel that the next frame covers. */
  warmPage(): void {
    const { renderer, copy, print, camera } = this;
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    for (const blending of [CustomBlending, NoBlending] as const) {
      copy.blending = blending;
      renderer.render(print, camera);
    }
    renderer.setScissorTest(false);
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
    this.old.dispose();
    this.renderer.dispose();
  }
}
