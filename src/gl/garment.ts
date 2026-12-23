import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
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
  type Texture,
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
import { loadPack, type Pack } from './pack';
import { hide } from './print';
import type { World } from './world';

const ACROSS = 128;
/** Where on the flat front the first screen is: piece, metres in from the side seam, metres up from the crotch. */
export const KNEE: Spot = [1, 0.12, -0.32];
/** A place on the pattern. The same place on the worn pair is found once and then followed. */
export type Spot = readonly [piece: number, x: number, y: number];

/** How much of its width a leg keeps at the thigh, the knee and the hem. The straight one is as sewn. */
const LEGS: Record<Cut, readonly [number, number, number]> = {
  straight: [1, 1, 1],
  taper: [1.02, 0.88, 0.74],
  wide: [1.1, 1.26, 1.36],
};
const BINS = 48;
/** Heights on the standing pair, metres: middle of the knee, crotch, where the hip begins. */
const [AT_KNEE, CROTCH, HIP] = [0.42, 0.7, 0.86];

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

/**
 * The pair. Eleven thousand points of cloth are moved here, on the processor; the graphics card
 * hangs pockets, seams and four thousand stitches on them.
 */
export class Garment {
  readonly group = new Group();
  readonly uniforms = {
    uPoints: { value: null as Texture | null },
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
  private table = new Float32Array(0);
  private texture: DataTexture | null = null;
  /** Points as they are now, before the pair is turned and put on its place. */
  private now = new Float32Array(0);
  private leg: { point: number; side: number }[] = [];
  /** Middle of each leg at each height, both sides, for each moment of the step. */
  private bones = new Float32Array(0);
  private flat: { point: number; x: number; y: number; pull: number }[] = [];
  private readonly spots = new Map<string, number>();
  private pose_ = '';
  private readonly parts: Mesh[] = [];

  constructor(
    private readonly world: World,
    private readonly models: string,
  ) {
    this.group.visible = false;
    world.scene.add(this.group);
  }
  get ready(): boolean {
    return this.pack !== null;
  }
  get walks(): boolean {
    return (this.pack?.phases ?? 1) > 1;
  }
  get period(): number {
    return this.pack?.period || 1.1;
  }
  get stride(): number {
    return this.pack?.stride ?? 0;
  }

  async load(fine: boolean): Promise<void> {
    const [pack, picture] = await Promise.all([
      loadPack(`${this.models}pair.bin`),
      fetch(`${this.models}relief.webp`)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' })),
    ]);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [picture.width, picture.height];
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
    picture.close();
    this.sew(pack, canvas, fine);
  }

  private sew(pack: Pack, picture: HTMLCanvasElement, fine: boolean): void {
    const u = this.uniforms;
    const { count, cloth, parts, stitches, relief } = pack;
    const rows = Math.ceil(count / ACROSS);
    this.table = new Float32Array(ACROSS * rows * 2 * 4);
    this.now = new Float32Array(count * 3);
    const t = new DataTexture(this.table, ACROSS, rows * 2, RGBAFormat, FloatType);
    t.minFilter = t.magFilter = NearestFilter;
    this.texture = u.uPoints.value = t;
    u.uRows.value = rows;
    const r = new CanvasTexture(picture);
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
    g.setAttribute('fade', measures(cloth.fade, 4));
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
    const [rings, sides] = fine ? [5, 6] : [3, 5];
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
    this.pose(0, 'straight', 'straight', 0, 0);
  }

  /** What has to be known about the pattern before anything moves. */
  private measure(pack: Pack): void {
    const { cloth, count, phases, points } = pack;
    const seen = new Set<number>();
    const [piece, kx, ky] = KNEE;
    const sign = pack.mirror[piece] ?? 1;
    cloth.point.forEach((point, i) => {
      if (cloth.piece[i] !== piece || seen.has(point)) return;
      const x = ((cloth.flat[i * 2] ?? 0) - kx) * sign;
      const y = (cloth.flat[i * 2 + 1] ?? 0) - ky;
      const pull = 1 - smooth(span(Math.hypot(x, y), 0.088, 0.17));
      if (pull <= 0) return;
      seen.add(point);
      this.flat.push({ point, x, y, pull });
    });
    for (let i = 0; i < count; i++) {
      if ((points[i * 3 + 1] ?? 0) < HIP) this.leg.push({ point: i, side: 0 });
    }
    // the crotch parts the legs; above it each point goes with the leg it hangs over
    const sided = new Int8Array(count);
    cloth.point.forEach((point, i) => (sided[point] = (cloth.piece[i] ?? 0) % 2 ? 1 : -1));
    this.leg = this.leg.filter((l) => {
      l.side = sided[l.point] ?? 0;
      return l.side !== 0;
    });
    this.bones = new Float32Array(phases * BINS * 4);
    const n = new Float32Array(BINS * 2);
    for (let p = 0; p < phases; p++) {
      n.fill(0);
      const at = p * BINS * 4;
      for (const { point, side } of this.leg) {
        const k = (p * count + point) * 3;
        const bin = Math.min(BINS - 1, Math.floor(((points[k + 1] ?? 0) / HIP) * BINS));
        const s = side > 0 ? 0 : 1;
        const o = at + (bin * 2 + s) * 2;
        this.bones[o] = (this.bones[o] ?? 0) + (points[k] ?? 0);
        this.bones[o + 1] = (this.bones[o + 1] ?? 0) + (points[k + 2] ?? 0);
        n[bin * 2 + s] = (n[bin * 2 + s] ?? 0) + 1;
      }
      for (let b = 0; b < BINS * 2; b++)
        for (const k of [0, 1])
          this.bones[at + b * 2 + k] = (this.bones[at + b * 2 + k] ?? 0) / Math.max(1, n[b] ?? 1);
    }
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
  /** Where a place on the pattern is now, turned and standing on the street. */
  where(spot: Spot, out: Vector3): Vector3 {
    const k = this.find(spot) * 3;
    return this.place(out.set(this.now[k] ?? 0, this.now[k + 1] ?? 0.5, this.now[k + 2] ?? 0));
  }
  /** From the pair's own measures to the street. */
  place(p: Vector3): Vector3 {
    const [c, s] = [Math.cos(this.uniforms.uYaw.value), Math.sin(this.uniforms.uYaw.value)];
    return p.set(p.x * c + p.z * s, p.y, -p.x * s + p.z * c).add(this.world.uniforms.uStand.value);
  }

  /**
   * Moves the cloth. `from`, `to` and `t` take the legs in or let them out; `roll` is how much of the
   * knee is still the flat sheet of the first screen, hung at `sheet`.
   */
  pose(phase: number, from: Cut, to: Cut, t: number, roll: number, sheet?: Vector3): void {
    const { pack, now, table } = this;
    if (!pack || !this.texture) return;
    const key = [this.walks ? phase : 0, from, to, from === to ? 0 : t, roll].join();
    if (key === this.pose_) return;
    this.pose_ = key;
    const { count, phases, points } = pack;
    const f = (((phase % 1) + 1) % 1) * phases;
    const p0 = Math.floor(f) % phases;
    const p1 = (p0 + 1) % phases;
    const k1 = phases > 1 ? f - Math.floor(f) : 0;
    if (!k1) now.set(points.subarray(p0 * count * 3, (p0 + 1) * count * 3));
    else {
      // a curve through four moments: a leg has no corners in time
      const at = (k: number): number => ((p0 + k + phases) % phases) * count * 3;
      const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
      const [q, r] = [k1 * k1, k1 * k1 * k1];
      const [wa, wb, wc, wd] = [
        -0.5 * r + q - 0.5 * k1,
        1.5 * r - 2.5 * q + 1,
        -1.5 * r + 2 * q + 0.5 * k1,
        0.5 * r - 0.5 * q,
      ];
      for (let i = 0; i < count * 3; i++)
        now[i] =
          (points[a + i] ?? 0) * wa +
          (points[b + i] ?? 0) * wb +
          (points[c + i] ?? 0) * wc +
          (points[d + i] ?? 0) * wd;
    }
    this.tailor(from, to, t, p0, p1, k1);
    if (roll > 0 && sheet)
      for (const { point, x, y, pull } of this.flat) {
        const k = point * 3;
        const w = pull * roll;
        now[k] = mix(now[k] ?? 0, sheet.x + x, w);
        now[k + 1] = mix(now[k + 1] ?? 0, sheet.y + y, w);
        now[k + 2] = mix(now[k + 2] ?? 0, sheet.z, w);
      }

    // normals, and everything into one table for the graphics card
    const N = ACROSS * this.uniforms.uRows.value * 4;
    table.fill(0, N);
    const { cloth, band } = pack;
    const add = (a: number, b: number, c: number): void => {
      const [i, j, k] = [a * 3, b * 3, c * 3];
      const [ax, ay, az] = [now[i] ?? 0, now[i + 1] ?? 0, now[i + 2] ?? 0];
      const [ux, uy, uz] = [(now[j] ?? 0) - ax, (now[j + 1] ?? 0) - ay, (now[j + 2] ?? 0) - az];
      const [vx, vy, vz] = [(now[k] ?? 0) - ax, (now[k + 1] ?? 0) - ay, (now[k + 2] ?? 0) - az];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (let p = 0; p < 3; p++) {
        const o = N + (p === 0 ? a : p === 1 ? b : c) * 4;
        table[o] = (table[o] ?? 0) + nx;
        table[o + 1] = (table[o + 1] ?? 0) + ny;
        table[o + 2] = (table[o + 2] ?? 0) + nz;
      }
    };
    const { index, point } = cloth;
    for (let i = 0; i < index.length; i += 3)
      add(point[index[i] ?? 0] ?? 0, point[index[i + 1] ?? 0] ?? 0, point[index[i + 2] ?? 0] ?? 0);
    for (let i = 0; i < band.length; i += 3) add(band[i] ?? 0, band[i + 1] ?? 0, band[i + 2] ?? 0);
    for (let i = 0; i < count; i++) {
      const [k, o] = [i * 3, i * 4];
      table[o] = now[k] ?? 0;
      table[o + 1] = now[k + 1] ?? 0;
      table[o + 2] = now[k + 2] ?? 0;
      table[o + 3] = mix(pack.open[p0 * count + i] ?? 0, pack.open[p1 * count + i] ?? 0, k1) / 252;
      const n = N + o;
      const l = Math.hypot(table[n] ?? 0, table[n + 1] ?? 0, table[n + 2] ?? 0) || 1;
      for (let e = 0; e < 3; e++) table[n + e] = (table[n + e] ?? 0) / l;
    }
    this.texture.needsUpdate = true;
  }

  /** Takes the legs in or lets them out round their own middle, the way a tailor would. */
  private tailor(from: Cut, to: Cut, t: number, p0: number, p1: number, k1: number): void {
    if (from === 'straight' && (to === 'straight' || t <= 0)) return;
    const { now, bones } = this;
    const [a, b] = [LEGS[from], LEGS[to]];
    const [thigh, knee, hem] = [0, 1, 2].map((i) => mix(a[i] ?? 1, b[i] ?? 1, t));
    for (const { point, side } of this.leg) {
      const k = point * 3;
      const y = now[k + 1] ?? 0;
      const wide =
        y > AT_KNEE
          ? mix(
              mix(knee ?? 1, thigh ?? 1, smooth(span(y, AT_KNEE, CROTCH))),
              1,
              smooth(span(y, CROTCH, HIP)),
            )
          : mix(hem ?? 1, knee ?? 1, smooth(span(y, 0.03, AT_KNEE)));
      const f = Math.min(BINS - 1.001, Math.max(0, (y / HIP) * BINS - 0.5));
      const bin = Math.floor(f);
      const s = side > 0 ? 0 : 1;
      const bone = (axis: number): number => {
        const at = (p: number, n: number): number => bones[(p * BINS + n) * 4 + s * 2 + axis] ?? 0;
        return mix(
          mix(at(p0, bin), at(p0, bin + 1), f - bin),
          mix(at(p1, bin), at(p1, bin + 1), f - bin),
          k1,
        );
      };
      const [cx, cz] = [bone(0), bone(1)];
      let x = cx + ((now[k] ?? 0) - cx) * wide;
      // the legs may touch, but they do not go through each other
      if (y < CROTCH + 0.06 && wide > 1)
        x =
          side *
          Math.max(side * x, mix(0.004, side * x, smooth(span(y, CROTCH - 0.02, CROTCH + 0.06))));
      now[k] = x;
      now[k + 2] = cz + ((now[k + 2] ?? 0) - cz) * wide;
    }
  }
  /** Materials, for whoever prepares shaders ahead of time. */
  get meshes(): readonly Mesh[] {
    return this.parts;
  }
  get materials(): RawShaderMaterial[] {
    return this.parts.map((m) => m.material as RawShaderMaterial);
  }
}
