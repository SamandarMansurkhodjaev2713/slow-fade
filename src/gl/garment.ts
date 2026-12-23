import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  IntType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoColorSpace,
  type RawShaderMaterial,
  RGBAFormat,
  Texture,
  Vector3,
  Vector4,
} from 'three';
import { mix, smooth, span } from '../motion/ease';
import type { Cut } from '../state/cuts';
import { COMMON, DENIM, LIGHT } from './denim.glsl';
import {
  CLOTH_FRAG,
  CLOTH_VERT,
  PART_FRAG,
  PART_VERT,
  SHADOW_FRAG,
  STITCH_FRAG,
  STITCH_VERT,
} from './garment.glsl';
import { COTTON, WEAR } from './jeans.glsl';
import { ACROSS, type Pack, type Shape } from './pack';
import type { Order } from './pack.worker';
import { hide } from './print';
import { idle } from './stage';
import type { World } from './world';

/** Where on the flat front the first screen is: piece, metres in from the side seam, metres up from the crotch. */
export const KNEE: Spot = [1, 0.12, -0.32];
/** A place on the pattern. The same place on the worn pair is found once and then followed. */
export type Spot = readonly [piece: number, x: number, y: number];

const FLAT = new Vector3();

/** The first months take the most dye: how far a pair has faded after so many of them. */
export const worn = (months: number): number => (Math.max(0, months) / 24) ** 0.62;

/** Uint8 and Uint16 numbers that are names of points, not measures. */
function names(array: Uint8Array | Uint16Array, size: number, each = false): BufferAttribute {
  const a = each ? new InstancedBufferAttribute(array, size) : new BufferAttribute(array, size);
  a.gpuType = IntType;
  return a;
}
const measures = (
  array: Int8Array | Uint8Array | Uint16Array,
  size: number,
  each = false,
): BufferAttribute =>
  each ? new InstancedBufferAttribute(array, size, true) : new BufferAttribute(array, size, true);

/** Places, light and wear of one moment of one cut, ready for the graphics card. */
function sheetOf(table: Float32Array): DataTexture {
  const t = new DataTexture(table, ACROSS, table.length / 4 / ACROSS, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
interface Fitted {
  readonly tables: Shape;
  readonly sheets: readonly DataTexture[];
}

/**
 * The pair. Its forty thousand points lie on the graphics card, a table for every cut, and are moved
 * there; pockets, seams and four thousand stitches hang on them.
 */
export class Garment {
  readonly group = new Group();
  readonly uniforms = {
    uFrom: { value: null as Texture | null },
    uTo: { value: null as Texture | null },
    uMorph: { value: 0 },
    uLaid: { value: null as Texture | null },
    uFlat: { value: 0 },
    uStepA: { value: null as Texture | null },
    uStepB: { value: null as Texture | null },
    uStepMix: { value: 0 },
    uStep: { value: 0 },
    uSheet: { value: new Vector3() },
    uRows: { value: 1 },
    uYaw: { value: 0 },
    uRelief: { value: null as Texture | null },
    uReliefAt: { value: new Vector4() },
    uReliefCut: { value: new Vector4() },
    uYoke: { value: new Vector4() },
    uMirror: { value: [1, 1, 1, 1, 1, 1] },
    uRise: { value: 0.2 },
    uHide: { value: null as Texture | null },
  };
  private pack: Pack | null = null;
  private clerk: Worker | null = null;
  private readonly shapes = new Map<Cut, Fitted>();
  /** For every point: where it lies on the flat knee of the first screen, and how firmly. */
  private knee = new Float32Array(0);
  /** The two tables between which the pair is now. */
  private one: Float32Array = new Float32Array(0);
  private two: Float32Array = new Float32Array(0);
  private readonly spots = new Map<string, number>();
  private readonly parts: Mesh[] = [];

  constructor(
    private readonly world: World,
    private readonly models: string,
    private readonly fine: boolean,
  ) {
    this.group.visible = false;
    world.scene.add(this.group);
  }
  get ready(): boolean {
    return this.pack !== null;
  }
  /** Metres one round of two steps covers. */
  static readonly STRIDE = 1.33;
  private steps: Fitted | null = null;
  /** The two moments of the step it is between. */
  private pair_: readonly number[] = [];
  get walks(): boolean {
    return this.steps !== null;
  }

  async load(): Promise<void> {
    const [pack, picture] = await Promise.all([
      this.ask<Pack>({ url: this.file('pair') }),
      fetch(`${this.models}relief.webp`)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' })),
    ]);
    this.sew(pack, picture);
  }
  private file(name: string): string {
    return `${this.models}${name}${this.fine ? '' : '-far'}.bin`;
  }
  /** Files are opened on another thread: the loom is weaving meanwhile, and it may not stumble. */
  private ask<T>(order: Order): Promise<T> {
    this.clerk ??= new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' });
    const { clerk } = this;
    return new Promise<T>((done, fail) => {
      clerk.onmessage = (e: MessageEvent<T | null>) =>
        e.data ? done(e.data) : fail(new Error(order.url));
      clerk.onerror = () => fail(new Error(order.url));
      clerk.postMessage(order);
    });
  }
  /** Another cut of the same cloth. Until it is here, or if it never comes, the straight one stands in. */
  async cut(name: Cut): Promise<void> {
    if (name === 'straight' || !this.pack) return;
    const shape = await this.ask<Shape>({ url: this.file(name), shape: true });
    if (shape[0]?.length !== this.pack.shape[0]?.length) return;
    this.fit(name, shape);
    for (const sheet of this.sheets(name)) {
      await idle();
      this.world.renderer.initTexture(sheet);
    }
  }

  /** Teaches the pair to walk. Without this file it stands. */
  async learn(): Promise<void> {
    const url = `${this.models}walk.bin`;
    const tables = await this.ask<Shape>({ url, coarse: `${this.models}pair-far.bin` });
    if (!tables.length || tables[0]?.length !== this.pack?.shape[0]?.length) return;
    const sheets = tables.map(sheetOf);
    for (const sheet of sheets) {
      await idle();
      this.world.renderer.initTexture(sheet);
    }
    this.steps = { tables, sheets };
  }
  /** round: how many times both legs have gone forward. share: how much of it is walk and how much is standing. */
  step(round: number, share: number): void {
    const u = this.uniforms;
    u.uStep.value = this.steps ? share : 0;
    if (!this.steps || share <= 0) return;
    const { sheets } = this.steps;
    const f = (((round % 1) + 1) % 1) * sheets.length;
    const a = Math.floor(f) % sheets.length;
    const b = (a + 1) % sheets.length;
    this.pair_ = [a, b];
    u.uStepA.value = sheets[a] ?? null;
    u.uStepB.value = sheets[b] ?? null;
    u.uStepMix.value = f - Math.floor(f);
  }
  private fit(name: Cut, tables: Shape): void {
    for (const old of this.sheets(name)) old.dispose();
    this.shapes.set(name, { tables, sheets: tables.map(sheetOf) });
  }
  /** What has to be on the graphics card before a cut can be shown. */
  sheets(name: Cut): readonly DataTexture[] {
    return this.shapes.get(name)?.sheets ?? [];
  }

  private sew(pack: Pack, picture: ImageBitmap): void {
    const u = this.uniforms;
    const { count, cloth, parts, stitches, relief } = pack;
    const rows = Math.ceil(count / ACROSS);
    u.uRows.value = rows;
    const r = new Texture(picture);
    r.needsUpdate = true;
    r.flipY = false;
    r.colorSpace = NoColorSpace;
    r.minFilter = LinearMipmapLinearFilter;
    r.magFilter = LinearFilter;
    r.anisotropy = 4;
    u.uRelief.value = r;
    const whole = relief.main + relief.strip;
    u.uReliefAt.value.set(...relief.origin, relief.size[0], relief.size[1]);
    u.uReliefCut.value.set(relief.half, relief.main / whole, relief.strip / whole, 0);
    u.uYoke.value.set(...relief.yoke);
    u.uMirror.value = [...pack.mirror];
    u.uRise.value = pack.rise;
    u.uHide.value = hide();

    const g = new BufferGeometry();
    g.setAttribute('point', names(cloth.point, 1));
    g.setAttribute('piece', names(cloth.piece, 1));
    g.setAttribute('flat2', new BufferAttribute(cloth.flat, 2));
    g.setIndex(new BufferAttribute(cloth.index, 1));

    const p = new BufferGeometry();
    p.setAttribute('on', names(parts.on, 4));
    p.setAttribute('share', measures(parts.share, 2));
    p.setAttribute('off', new BufferAttribute(parts.off, 4));
    p.setAttribute('normal', measures(parts.normal, 4));
    p.setAttribute('flat2', new BufferAttribute(parts.flat, 2));
    p.setAttribute('edge', measures(parts.edge, 1));
    p.setAttribute('kind', names(parts.kind, 1));
    p.setAttribute('fade', measures(parts.fade, 4));
    p.setIndex(new BufferAttribute(parts.index, 1));

    // one stitch: a short round thread that comes up out of the cloth and goes back into it
    const [rings, sides] = this.fine ? [5, 6] : [3, 5];
    const at: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < rings; i++)
      for (let k = 0; k < sides; k++) at.push(i / (rings - 1), k / sides, 0);
    for (let i = 0; i < rings - 1; i++)
      for (let k = 0; k < sides; k++) {
        const [a, b] = [i * sides + k, i * sides + ((k + 1) % sides)];
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    const s = new InstancedBufferGeometry();
    s.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    s.setIndex(index);
    s.setAttribute('on', names(stitches.on, 4, true));
    s.setAttribute('share', measures(stitches.share, 4, true));
    s.setAttribute('off', new InstancedBufferAttribute(stitches.off, 4));
    s.setAttribute('along', measures(stitches.along, 4, true));
    s.setAttribute('up', measures(stitches.up, 4, true));
    s.setAttribute('look', names(stitches.look, 4, true));
    s.instanceCount = stitches.count;

    const make = (geometry: BufferGeometry, vert: string, frag: string): Mesh => {
      const mesh = new Mesh(
        geometry,
        this.world.material(vert, [COMMON, DENIM, LIGHT, WEAR, COTTON, frag], this.uniforms),
      );
      mesh.frustumCulled = false;
      // before the street, which is then not worked out behind it
      mesh.renderOrder = -1;
      this.parts.push(mesh);
      this.group.add(mesh);
      return mesh;
    };
    make(g, CLOTH_VERT, CLOTH_FRAG);
    make(p, PART_VERT, PART_FRAG);
    make(s, STITCH_VERT, STITCH_FRAG);
    for (const [geometry, vert] of [
      [g, CLOTH_VERT],
      [p, PART_VERT],
    ] as const) {
      const cast = new Mesh(geometry, this.world.material(vert, [SHADOW_FRAG], this.uniforms));
      cast.frustumCulled = false;
      this.world.shadowScene.add(cast);
    }
    this.pack = pack;
    this.measure(pack);
    this.pose('straight', 'straight', 0, 0);
  }

  /** Which points of the knee the first screen is made of. */
  private measure(pack: Pack): void {
    const { cloth } = pack;
    this.knee = new Float32Array(ACROSS * this.uniforms.uRows.value * 4);
    const [piece, kx, ky] = KNEE;
    const sign = pack.mirror[piece] ?? 1;
    cloth.point.forEach((point, i) => {
      if (cloth.piece[i] !== piece) return;
      const x = ((cloth.flat[i * 2] ?? 0) - kx) * sign;
      const y = (cloth.flat[i * 2 + 1] ?? 0) - ky;
      const pull = 1 - smooth(span(Math.hypot(x, y), 0.088, 0.17));
      if (pull > 0) this.knee.set([x, y, pull, 0], point * 4);
    });
    this.uniforms.uLaid.value = sheetOf(this.knee);
    this.fit('straight', pack.shape);
  }

  /** Number of the drawn point nearest to a place on the pattern. */
  private find(spot: Spot): number {
    const key = spot.join();
    const known = this.spots.get(key);
    if (known !== undefined || !this.pack) return known ?? 0;
    const { cloth } = this.pack;
    let [best, least] = [0, Infinity];
    cloth.point.forEach((point, i) => {
      if (cloth.piece[i] !== spot[0]) return;
      const d =
        ((cloth.flat[i * 2] ?? 0) - spot[1]) ** 2 + ((cloth.flat[i * 2 + 1] ?? 0) - spot[2]) ** 2;
      if (d < least) [best, least] = [point, d];
    });
    this.spots.set(key, best);
    return best;
  }
  /** Where a place on the pattern is on the standing pair, turned and put on the street: a lens does not bob with the knee. */
  where(spot: Spot, out: Vector3, walking = false): Vector3 {
    const k = this.find(spot) * 4;
    const { uMorph, uFlat, uSheet, uStep, uStepMix } = this.uniforms;
    const at = (axis: number): number =>
      mix(this.one[k + axis] ?? 0, this.two[k + axis] ?? 0, uMorph.value);
    const [x = 0, y = 0, pull = 0] = this.knee.subarray(k, k + 3);
    out.set(at(0), at(1), at(2));
    out.lerp(FLAT.set(x, y, 0).add(uSheet.value), pull * uFlat.value);
    if (walking && this.steps && uStep.value > 0) {
      const [a = 0, b = 0] = this.pair_;
      const [one, two] = [this.steps.tables[a], this.steps.tables[b]];
      const foot = (axis: number): number =>
        mix(one?.[k + axis] ?? 0, two?.[k + axis] ?? 0, uStepMix.value);
      out.lerp(FLAT.set(foot(0), foot(1), foot(2)), uStep.value);
    }
    return this.place(out);
  }
  /** From the pair's own measures to the street. */
  place(p: Vector3): Vector3 {
    const [c, s] = [Math.cos(this.uniforms.uYaw.value), Math.sin(this.uniforms.uYaw.value)];
    return p.set(p.x * c + p.z * s, p.y, -p.x * s + p.z * c).add(this.world.uniforms.uStand.value);
  }

  /**
   * Which cut it is: `from` and `to` with `t` between them. `roll` is how much of the knee is still the
   * flat sheet of the first screen, hung at `sheet`.
   */
  pose(from: Cut, to: Cut, t: number, roll: number, sheet?: Vector3): void {
    const straight = this.shapes.get('straight');
    const [a, b] = [this.shapes.get(from) ?? straight, this.shapes.get(to) ?? straight];
    if (!a || !b) return;
    const one = t >= 1 ? b : a;
    const u = this.uniforms;
    u.uFrom.value = one.sheets[0] ?? null;
    u.uTo.value = b.sheets[0] ?? null;
    u.uMorph.value = one === b ? 0 : t;
    this.one = one.tables[0] ?? this.one;
    this.two = b.tables[0] ?? this.two;
    u.uFlat.value = sheet ? roll : 0;
    if (sheet) u.uSheet.value.copy(sheet);
  }

  /** Everything about the pair that changes its shadow, in numbers. */
  get outline(): readonly number[] {
    const { uYaw, uMorph, uFlat, uFrom, uTo, uStep, uStepA, uStepMix } = this.uniforms;
    const names = (uFrom.value?.id ?? 0) * 1000 + (uTo.value?.id ?? 0);
    return [
      uYaw.value,
      uMorph.value,
      names + uFlat.value / 2,
      uStep.value,
      (uStepA.value?.id ?? 0) + uStepMix.value,
    ];
  }
  /** Materials, for whoever prepares shaders ahead of time. */
  get meshes(): readonly Mesh[] {
    return this.parts;
  }
  get materials(): RawShaderMaterial[] {
    return this.parts.map((m) => m.material as RawShaderMaterial);
  }
}
