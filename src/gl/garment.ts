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
  Matrix4,
  Mesh,
  NearestFilter,
  NoColorSpace,
  type PerspectiveCamera,
  type RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  Texture,
  type TypedArray,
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
import { ACROSS, type Pack, type Shape, type Turning } from './pack';
import type { Order } from './pack.worker';
import { hide } from './print';
import { idle } from './stage';
import type { World } from './world';

/** Where on the flat front the first screen is: piece, metres in from the side seam, metres up from the crotch. */
export const KNEE: Spot = [1, 0.12, -0.32];
/** A place on the pattern. The same place on the worn pair is found once and then followed. */
export type Spot = readonly [piece: number, x: number, y: number];

const FLAT = new Vector3();
const NONE = new Int8Array(4);
/** The pair of the first day stands with its back to you, like the other one next to it. */
const ALONG = new Vector3();
const TWIN = (-118 * Math.PI) / 180;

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
    /** 0 while it stands on its shoes, 1 when the leg has pulled the folds above the hem straight. */
    uAway: { value: 0 },
    uSheet: { value: new Vector3() },
    uRows: { value: 1 },
    uYaw: { value: 0 },
    uRelief: { value: null as Texture | null },
    uReliefAt: { value: new Vector4() },
    uReliefCut: { value: new Vector4() },
    uYoke: { value: new Vector4() },
    uMirror: { value: [1, 1, 1, 1, 1, 1] },
    uRise: { value: 0.2 },
    uHem: { value: 0 },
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
  /** The same pair on its first day: the same tables, none of the wear. */
  readonly double = new Group();
  readonly fresh = {
    uStand: { value: new Vector3() },
    uYaw: { value: 0 },
    uYears: { value: 0 },
    uStep: { value: 0 },
    uAway: { value: 0 },
    uFlat: { value: 0 },
    uMorph: { value: 0 },
    uClose: { value: null as Texture | null },
    uBody: { value: null as Texture | null },
  };

  constructor(
    private readonly world: World,
    private readonly models: string,
    private readonly fine: boolean,
  ) {
    this.group.visible = false;
    this.double.visible = false;
    const clean = new DataTexture(new Uint8Array(4), 1, 1);
    clean.needsUpdate = true;
    this.fresh.uClose.value = this.fresh.uBody.value = clean;
    world.scene.add(this.group, this.double);
  }
  get ready(): boolean {
    return this.pack !== null;
  }
  /** Metres one round of two steps covers. */
  static readonly STRIDE = 1.2;
  private steps: Fitted | null = null;
  /** The two moments of the step it is between. */
  private pair_: readonly number[] = [];
  get walks(): boolean {
    return this.steps !== null;
  }

  async load(): Promise<void> {
    const [pack, picture] = await Promise.all([
      this.ask<Pack>({ url: this.file('pair') }),
      fetch(`${this.models}relief${this.fine ? '' : '-far'}.webp`)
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
    this.steps = await this.moves('walk', 0.62);
  }
  /** round: how many times both legs have gone forward. share: how much of it is walk and how much is standing. */
  step(round: number, share: number): void {
    const u = this.uniforms;
    u.uStep.value = this.steps ? share : 0;
    u.uAway.value = u.uStep.value;
    if (!this.steps || share <= 0) return;
    const many = this.steps.sheets.length;
    const f = (((round % 1) + 1) % 1) * many;
    const a = Math.floor(f) % many;
    this.between(this.steps, a, (a + 1) % many, f - Math.floor(f));
  }
  private seat: Fitted | null = null;
  /** The pair as it sits, for whoever asks where a place on it is. */
  private sitting = false;
  get sits(): boolean {
    return this.seat !== null;
  }
  /** Teaches it to sit down. */
  async rest(): Promise<void> {
    this.seat = await this.moves('sit', 0.9);
  }
  /** 0 stands, 1 sits. The feet stay where they are. */
  sit(share: number): void {
    // it got up: without a walk nobody else would put it back on its feet
    if (this.sitting && share <= 0 && this.now === this.seat)
      this.uniforms.uStep.value = this.uniforms.uAway.value = 0;
    this.sitting = this.seat !== null && share > 0;
    if (!this.seat || !this.sitting) return;
    const last = this.seat.tables.length - 1;
    const f = Math.min(1, share) * last;
    const a = Math.min(last - 1, Math.floor(f));
    this.uniforms.uStep.value = 1;
    this.uniforms.uAway.value = Math.min(1, share * 3);
    this.between(this.seat, a, a + 1, f - a);
  }
  private now: Fitted | null = null;
  private between(moves: Fitted, a: number, b: number, mix_: number): void {
    const u = this.uniforms;
    this.now = moves;
    this.pair_ = [a, b];
    u.uStepA.value = moves.sheets[a] ?? null;
    u.uStepB.value = moves.sheets[b] ?? null;
    u.uStepMix.value = mix_;
  }
  private async moves(name: string, settled: number): Promise<Fitted | null> {
    const tables = await this.ask<Shape>({ url: this.file(name), walk: settled });
    if (!tables.length || tables[0]?.length !== this.pack?.shape[0]?.length) return null;
    const sheets = tables.map(sheetOf);
    for (const sheet of sheets) {
      await idle();
      this.world.renderer.initTexture(sheet);
    }
    return { tables, sheets };
  }
  private fit(name: Cut, tables: Shape): void {
    for (const old of this.sheets(name)) old.dispose();
    this.shapes.set(name, { tables, sheets: tables.map(sheetOf) });
  }
  /** What has to be on the graphics card before a cut can be shown. */
  sheets(name: Cut): readonly DataTexture[] {
    return this.shapes.get(name)?.sheets ?? [];
  }

  /** Parts of the pair, without the places they are at. */
  private partsOf(parts: Turning['parts']): BufferGeometry {
    const p = new BufferGeometry();
    p.setAttribute('on', names(parts.on, 4));
    p.setAttribute('share', measures(parts.share, 2));
    p.setAttribute('flat2', new BufferAttribute(parts.flat, 2));
    p.setAttribute('edge', measures(parts.edge, 1));
    p.setAttribute('kind', names(parts.kind, 1));
    p.setAttribute('fade', measures(parts.fade, 4));
    p.setIndex(new BufferAttribute(parts.index, 1));
    return p;
  }
  /** One stitch: a short round thread that comes up out of the cloth and goes back into it. */
  private stitched(stitches: Turning['stitches']): InstancedBufferGeometry {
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
    s.setAttribute('look', names(stitches.look, 4, true));
    s.instanceCount = stitches.count;
    return s;
  }

  private own: {
    readonly parts: BufferGeometry;
    readonly stitches: InstancedBufferGeometry;
    readonly index: Uint16Array;
  } | null = null;
  private turning: {
    readonly lift: readonly number[];
    readonly meshes: readonly Mesh[];
    /** For every stretch between two moments: parts, stitches. */
    readonly ways: readonly (readonly [BufferGeometry, InstancedBufferGeometry])[];
    readonly full: readonly [number, number];
    readonly bare: readonly [number, number];
  } | null = null;
  /** Can the hem be let down? */
  get turns(): boolean {
    return this.turning !== null;
  }
  /** Brings the hem as it is turned up, moment after moment. Without this file it was always turned up. */
  async hem(): Promise<void> {
    const { own, world } = this;
    if (!own) return;
    const t = await this.ask<Turning>({ url: this.file('cuff'), turning: true });
    // what does not move is on the graphics card once, however many moments there are
    const [parts, threads] = [this.partsOf(t.parts), this.stitched(t.stitches)];
    const places = t.off.map((off, k) => ({
      parts: {
        off: new BufferAttribute(off, 4),
        normal: measures(t.normal[k] ?? NONE, 4),
      },
      threads: {
        off: new InstancedBufferAttribute(t.at[k] ?? NONE, 4),
        along: measures(t.along[k] ?? NONE, 4, true),
        up: measures(t.up[k] ?? NONE, 4, true),
      },
    }));
    const between = <T extends BufferGeometry>(
      still: T,
      way: T,
      from: Readonly<Record<string, BufferAttribute>>,
      to: Readonly<Record<string, BufferAttribute>>,
    ): T => {
      way.setIndex(still.getIndex());
      for (const [name, a] of Object.entries(still.attributes)) way.setAttribute(name, a);
      for (const [name, a] of Object.entries(from)) way.setAttribute(name, a);
      for (const [name, a] of Object.entries(to)) way.setAttribute(`${name}2`, a);
      return way;
    };
    const ways = places.slice(1).flatMap((to, i) => {
      const from = places[i];
      if (!from) return [];
      const thread = new InstancedBufferGeometry();
      thread.instanceCount = threads.instanceCount;
      return [
        [
          between(parts, new BufferGeometry(), from.parts, to.parts),
          between(threads, thread, from.threads, to.threads),
        ] as const,
      ];
    });
    const [first] = ways;
    if (!first) return;
    const frag = (last: string): string[] => [COMMON, DENIM, LIGHT, WEAR, COTTON, last];
    const meshes = [
      new Mesh(first[0], world.material(PART_VERT, frag(PART_FRAG), this.uniforms)),
      new Mesh(first[1], world.material(STITCH_VERT, frag(STITCH_FRAG), this.uniforms)),
      new Mesh(first[0], world.material(PART_VERT, [SHADOW_FRAG], this.uniforms)),
    ];
    for (const mesh of meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = -1;
      await idle();
      world.warm(mesh, world.camera);
      mesh.visible = false;
    }
    // what the hem was sewn from goes to the end of every list, so that it can be left out
    type Ranges = readonly (readonly [number, number])[];
    const last = (list: TypedArray, away: Ranges, size = 1): TypedArray => {
      const out = list.slice();
      let [to, from] = [0, 0];
      const put = (a: number, b: number): void => {
        out.set(list.subarray(a * size, b * size), to);
        to += (b - a) * size;
      };
      for (const [a, b] of away) {
        put(from, a);
        from = b;
      }
      put(from, list.length / size);
      for (const [a, b] of away) put(a, b);
      return out;
    };
    const index = own.parts.getIndex();
    // the file counts its seams back from the end of the list: before them come the threads of the top
    const above = own.stitches.instanceCount - Math.max(0, ...t.hide.stitch.map(([, to]) => to));
    const seams = t.hide.stitch.map(([a, b]) => [a + above, b + above] as const);
    const size = (list: Ranges): number => list.reduce((n, [a, b]) => n + b - a, 0);
    await idle();
    if (index) {
      index.array.set(last(own.index, t.hide.pidx));
      index.needsUpdate = true;
    }
    // two names may stand for one list
    for (const a of new Set(Object.values(own.stitches.attributes))) {
      if (!(a instanceof InstancedBufferAttribute)) continue;
      a.array.set(last(a.array, seams, a.itemSize));
      a.needsUpdate = true;
    }
    const full = [own.index.length, own.stitches.instanceCount] as const;
    this.turning = {
      lift: t.lift,
      meshes,
      ways,
      full,
      bare: [full[0] - size(t.hide.pidx), full[1] - size(t.hide.stitch)],
    };
    const [part, thread, cast] = meshes;
    if (part && thread) this.group.add(part, thread);
    if (cast) world.shadowScene.add(cast);
  }
  /** How far the hem is turned up: 0 hangs down, 1 sewn. Says how much higher the pair has to stand. */
  turnUp(share: number): number {
    const { turning, own } = this;
    if (!turning || !own) return 0;
    const on = share < 1;
    for (const m of turning.meshes) m.visible = on;
    const [parts, threads] = on ? turning.bare : turning.full;
    own.parts.setDrawRange(0, parts);
    own.stitches.instanceCount = threads;
    if (!on) return 0;
    const f = share * turning.ways.length;
    const i = Math.min(turning.ways.length - 1, Math.floor(f));
    const way = turning.ways[i];
    const [part, thread, cast] = turning.meshes;
    if (!way || !part || !thread || !cast) return 0;
    part.geometry = cast.geometry = way[0];
    thread.geometry = way[1];
    this.uniforms.uHem.value = f - i;
    return mix(turning.lift[i] ?? 0, turning.lift[i + 1] ?? 0, f - i);
  }

  private sew(pack: Pack, picture: ImageBitmap): void {
    const u = this.uniforms;
    const { count, cloth, parts, stitches, relief } = pack;
    const rows = Math.ceil(count / ACROSS);
    u.uRows.value = rows;
    const r = new Texture(picture);
    r.format = RedFormat; // one grey channel: a quarter of the memory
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

    const p = this.partsOf(parts);
    p.setAttribute('off', new BufferAttribute(parts.off, 4));
    p.setAttribute('normal', measures(parts.normal, 4));
    const s = this.stitched(stitches);
    s.setAttribute('off', new InstancedBufferAttribute(stitches.off, 4));
    s.setAttribute('along', measures(stitches.along, 4, true));
    s.setAttribute('up', measures(stitches.up, 4, true));
    // between its two moments nothing of the pair itself moves
    for (const [geometry, moving] of [
      [p, ['off', 'normal']],
      [s, ['off', 'along', 'up']],
    ] as const)
      for (const name of moving) geometry.setAttribute(`${name}2`, geometry.getAttribute(name));
    this.own = { parts: p, stitches: s, index: parts.index.slice() };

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
      const twin = new Mesh(
        geometry,
        this.world.material(vert, [COMMON, DENIM, LIGHT, WEAR, COTTON, frag], {
          ...this.uniforms,
          ...this.fresh,
        }),
      );
      twin.frustumCulled = false;
      twin.renderOrder = -1;
      this.double.add(twin);
      return mesh;
    };
    make(g, CLOTH_VERT, CLOTH_FRAG);
    make(p, PART_VERT, PART_FRAG);
    make(s, STITCH_VERT, STITCH_FRAG);
    for (const [geometry, vert] of [
      [g, CLOTH_VERT],
      [p, PART_VERT],
    ] as const) {
      for (const own of [{}, this.fresh]) {
        const cast = new Mesh(
          geometry,
          this.world.material(vert, [SHADOW_FRAG], { ...this.uniforms, ...own }),
        );
        cast.frustumCulled = false;
        this.world.shadowScene.add(cast);
        if (own !== this.fresh) continue;
        cast.visible = false;
        this.casts.push(cast);
      }
    }
    this.pack = pack;
    this.measure(pack);
    this.pose('straight', 'straight', 0, 0);
  }

  private readonly casts: Mesh[] = [];
  /** Shows the pair of the first day somewhere on the street, turned like this one. */
  pairUp(on: boolean, x = 0, z = 0): void {
    this.double.visible = on;
    for (const c of this.casts) c.visible = on;
    this.fresh.uStand.value.set(x, 0, z);
    if (on) this.fresh.uYaw.value = TWIN;
  }

  /** How far from raw blue to white a place is after two years. */
  wornAt(spot: Spot): number {
    const w = this.one[this.find(spot) * 4 + this.one.length / 2 + 3] ?? 0;
    return 0.085 + (0.58 * Math.floor(w)) / 255;
  }
  /**
   * How far a point of the widest cut has moved in the cut that is worn now. Rises differ by
   * centimetres, and whatever is sewn into the waist goes with it.
   */
  moved(at: Vector3, out: Vector3): Vector3 {
    const wide = this.shapes.get('wide')?.tables[0];
    if (!wide) return out.set(0, 0, 0);
    if (this.sewn < 0) {
      let least = Infinity;
      for (let k = 0; k < wide.length / 2; k += 4) {
        const d =
          ((wide[k] ?? 0) - at.x) ** 2 +
          ((wide[k + 1] ?? 0) - at.y) ** 2 +
          ((wide[k + 2] ?? 0) - at.z) ** 2;
        if (d < least) [this.sewn, least] = [k, d];
      }
    }
    const k = this.sewn;
    const now = (axis: number): number =>
      mix(this.one[k + axis] ?? 0, this.two[k + axis] ?? 0, this.uniforms.uMorph.value) -
      (wide[k + axis] ?? 0);
    return out.set(now(0), now(1), now(2));
  }
  private sewn = -1;

  /** Which way the warp runs at a place on the pattern, towards the waist. */
  along([piece, x, y]: Spot, out: Vector3): Vector3 {
    this.where([piece, x, y + 0.012], out);
    return out.sub(this.where([piece, x, y - 0.012], ALONG)).normalize();
  }
  /** Which way the cloth looks at a place on the pattern, as the pair stands now. */
  facing(spot: Spot, out: Vector3): Vector3 {
    const k = this.find(spot) * 4 + this.one.length / 2;
    const [c, s] = [Math.cos(this.uniforms.uYaw.value), Math.sin(this.uniforms.uYaw.value)];
    if (this.sitting) this.moment(k, out);
    else out.fromArray(this.one, k);
    const { x, y, z } = out;
    return out.set(x * c + z * s, y, -x * s + z * c).normalize();
  }
  /** What the hand has touched: leg, share of the way round it, share of the way down. Null beside the pair. */
  touch(x: number, y: number, camera: PerspectiveCamera): readonly [0 | 1, number, number] | null {
    const { pack } = this;
    if (!pack) return null;
    const { cloth } = pack;
    const m = this.view.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ).elements;
    const at = (i: number): number => m[i] ?? 0;
    const { x: px, y: py, z: pz } = this.world.uniforms.uStand.value;
    const [c, s] = [Math.cos(this.uniforms.uYaw.value), Math.sin(this.uniforms.uYaw.value)];
    const t = this.uniforms.uMorph.value;
    // how many metres one unit of the screen is, a metre away from the lens
    const wide = 1 / (camera.projectionMatrix.elements[5] ?? 1);
    const step = cloth.point.length > 24000 ? 2 : 1;
    let [best, near] = [-1, Infinity];
    for (let i = 0; i < cloth.point.length; i += step) {
      if ((cloth.piece[i] ?? 9) > 3) continue;
      const k = (cloth.point[i] ?? 0) * 4;
      const lx = mix(this.one[k] ?? 0, this.two[k] ?? 0, t);
      const wy = mix(this.one[k + 1] ?? 0, this.two[k + 1] ?? 0, t) + py;
      const lz = mix(this.one[k + 2] ?? 0, this.two[k + 2] ?? 0, t);
      const wx = lx * c + lz * s + px;
      const wz = -lx * s + lz * c + pz;
      const w = at(3) * wx + at(7) * wy + at(11) * wz + at(15);
      const dx = ((at(0) * wx + at(4) * wy + at(8) * wz + at(12)) / w - x) * camera.aspect;
      const dy = (at(1) * wx + at(5) * wy + at(9) * wz + at(13)) / w - y;
      const d = (dx * dx + dy * dy) * (w * wide) ** 2;
      // within a finger's width the cloth nearest to the lens is the one that is touched
      if (d > 0.00015) continue;
      const score = w + d * 90;
      if (score < near) [best, near] = [i, score];
    }
    if (best < 0) return null;
    const piece = cloth.piece[best] ?? 0;
    const share = Math.min(1, Math.max(0, 1 - (cloth.flat[best * 2] ?? 0) / 0.33));
    const v = (0.3 - (cloth.flat[best * 2 + 1] ?? 0)) / 1.06;
    return [(piece % 2) as 0 | 1, (piece < 2 ? 2 + 44 * share : 94 - 44 * share) / 96, v];
  }
  private readonly view = new Matrix4();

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
  /** Three numbers of a table between the two moments of a step, or of sitting down. */
  private moment(k: number, out: Vector3): Vector3 {
    const [a = 0, b = 0] = this.pair_;
    const [one, two] = [this.now?.tables[a], this.now?.tables[b]];
    const at = (axis: number): number =>
      mix(one?.[k + axis] ?? 0, two?.[k + axis] ?? 0, this.uniforms.uStepMix.value);
    return out.set(at(0), at(1), at(2));
  }
  where(spot: Spot, out: Vector3, walking = this.sitting): Vector3 {
    const k = this.find(spot) * 4;
    const { uMorph, uFlat, uSheet, uStep } = this.uniforms;
    const at = (axis: number): number =>
      mix(this.one[k + axis] ?? 0, this.two[k + axis] ?? 0, uMorph.value);
    const [x = 0, y = 0, pull = 0] = this.knee.subarray(k, k + 3);
    out.set(at(0), at(1), at(2));
    out.lerp(FLAT.set(x, y, 0).add(uSheet.value), pull * uFlat.value);
    if (walking && this.now && uStep.value > 0) out.lerp(this.moment(k, FLAT), uStep.value);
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
    // past the end of the way the cloth is stretched a little further, and comes back
    const one = t === 1 ? b : a;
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
    const { double, fresh } = this;
    const { uYaw, uMorph, uFlat, uFrom, uTo, uStep, uStepA, uStepMix } = this.uniforms;
    const names = (uFrom.value?.id ?? 0) * 1000 + (uTo.value?.id ?? 0);
    return [
      uYaw.value,
      uMorph.value,
      names + uFlat.value / 2,
      uStep.value,
      (uStepA.value?.id ?? 0) + uStepMix.value,
      double.visible ? fresh.uStand.value.z : 99,
      this.world.uniforms.uStand.value.y,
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
