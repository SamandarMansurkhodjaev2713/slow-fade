import { smooth, span } from '../motion/ease';
/**
 * A sewn pair as the pattern cutter packed it: points of the simulated cloth, the flat pattern they
 * were cut from, and everything a machinist adds. Added parts know which three points they hang on,
 * so one table of points moves the whole pair.
 */
export interface Pack {
  readonly count: number;
  /** Inside leg and front rise on the flat, metres. */
  readonly inseam: number;
  readonly rise: number;
  readonly mirror: readonly number[];
  readonly relief: Relief;
  readonly shape: Shape;
  readonly cloth: Pattern;
  readonly parts: {
    readonly on: Uint16Array;
    readonly share: Uint16Array;
    readonly off: Int16Array;
    readonly normal: Int8Array;
    readonly flat: Float32Array;
    readonly edge: Uint8Array;
    readonly kind: Uint8Array;
    readonly fade: Uint8Array;
    readonly index: Uint16Array;
  };
  readonly stitches: {
    readonly count: number;
    readonly on: Uint16Array;
    readonly share: Uint8Array;
    readonly off: Int16Array;
    readonly along: Int8Array;
    readonly up: Int8Array;
    readonly look: Uint8Array;
  };
}
/** Texels in a row of a table. The same number stands in the shader. */
export const ACROSS = 128;
/**
 * One cut on one body, a table for every moment of the step. The first half of a table holds places
 * and how much sky they see, the second half normals and wear. Every cut keeps the same points in the
 * same order, so one can turn into another.
 */
export type Shape = readonly Float32Array[];
export interface Relief {
  readonly origin: readonly [number, number];
  readonly size: readonly [number, number];
  readonly half: number;
  readonly main: number;
  readonly strip: number;
  readonly yoke: readonly [number, number, number, number];
}
interface Header {
  readonly points: number;
  readonly phases: number;
  readonly unit: number;
  readonly uv: number;
  readonly mirror: readonly number[];
  readonly relief: Relief;
  readonly L: number;
  readonly rise: number;
  readonly lift?: readonly number[];
  readonly hide?: Turning['hide'];
  readonly blocks: Readonly<Record<string, readonly [number, number, string]>>;
}
/** Parts whose pattern runs from 0 to 1 instead of metres: hide, printed label, woven tab. */
const PICTURES = new Set([5, 6, 9]);

interface File {
  readonly head: Header;
  /** Numbers of one block. Their low bytes are stored together, then the high ones. */
  readonly read: (name: string) => Int32Array;
}
async function unpack(url: string): Promise<File> {
  const reply = await fetch(url);
  if (!reply.ok || !reply.body) throw new Error(`${reply.status} ${url}`);
  const raw = await new Response(
    reply.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  const size = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Header;
  const start = 4 + size;
  const read = (name: string): Int32Array => {
    const [at, n, type] = head.blocks[name] ?? [0, 0, '<u1'];
    const width = Number(type[2]);
    const bytes = new Uint8Array(raw, start + at, n * width);
    const out = new Int32Array(n);
    for (let b = 0; b < width; b++)
      for (let i = 0, k = b * n; i < n; i++, k++)
        out[i] = (out[i] ?? 0) | ((bytes[k] ?? 0) << (8 * b));
    const spare = 32 - 8 * width;
    if (type[1] === 'i' && spare)
      for (let i = 0; i < n; i++) out[i] = ((out[i] ?? 0) << spare) >> spare;
    return out;
  };
  return { head, read };
}

/** Points of a cut as they are in the file, before they are worked into tables. */
export interface Bare {
  /** Phase after phase, x y z for each point. */
  readonly points: Float32Array;
  /** How much sky a point sees, 0 to 252. */
  readonly open: Uint8Array;
  /** Rubbed by the world, and crest or hollow of a fold: two numbers a point. */
  readonly worn: Uint8Array;
}
/** A file of moves alone leaves out what it shares with the pair that was opened first. */
function bare({ head, read }: File): Bare {
  const { points: count, phases } = head;
  const parent = head.blocks['parent'] || !first ? read('parent') : first.parent;
  const steps = read('points');
  const points = new Float32Array(phases * count * 3);
  const sum = new Int32Array(count * 3);
  const move = new Int32Array(count);
  let low = Infinity;
  for (let p = 0; p < phases; p++)
    for (let axis = 0; axis < 3; axis++)
      for (let i = 0, at = (p * 3 + axis) * count; i < count; i++, at++) {
        const d = (steps[at] ?? 0) + (i ? (move[i - (parent[i] ?? 1)] ?? 0) : 0);
        move[i] = d;
        const k = i * 3 + axis;
        const v = (sum[k] = (sum[k] ?? 0) + d) * head.unit;
        points[(p * count + i) * 3 + axis] = v;
        if (axis === 1) low = Math.min(low, v);
      }
  // the lowest folded edge is two millimetres under the lowest point of cloth: that is where the slabs are
  for (let i = 1; i < points.length; i += 3) points[i] = (points[i] ?? 0) - low + 0.0022;
  const ao = read('ao');
  const open = new Uint8Array(phases * count);
  for (let i = 0; i < ao.length; i++)
    open[i] = Math.min(252, ((i >= count ? (open[i - count] ?? 0) / 4 : 0) + (ao[i] ?? 0)) * 4);
  if (!head.blocks['fade'] && first) return { points, open, worn: first.bare.worn };
  const fade = read('fade');
  const worn = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) worn.set([fade[i] ?? 0, fade[count + i] ?? 128], i * 2);
  return { points, open, worn };
}
/** What the cloth is cut from, and which three points make each triangle. */
export interface Pattern {
  readonly count: number;
  /** One entry for every drawn corner: its point, its piece, its place on the piece. */
  readonly point: Uint16Array;
  readonly piece: Uint8Array;
  readonly flat: Float32Array;
  readonly index: Uint16Array;
  /** Triangles by number of point, cloth first and then the band. */
  readonly corners: Uint16Array;
}
/** The pair that was opened first. Kept for the cuts and the steps that come later. */
let first: { readonly pattern: Pattern; readonly bare: Bare; readonly parent: Int32Array } | null =
  null;

function tables({ points, open, worn }: Bare, corners: Uint16Array): Shape {
  const count = worn.length / 2;
  const N = ACROSS * Math.ceil(count / ACROSS) * 4;
  const out: Float32Array[] = [];
  for (let base = 0; base < points.length; base += count * 3) {
    const table = new Float32Array(N * 2);
    const at = (i: number, axis: number): number => points[base + i * 3 + axis] ?? 0;
    for (let t = 0; t < corners.length; t += 3) {
      const abc = corners.subarray(t, t + 3);
      const [a = 0, b = 0, c = 0] = abc;
      const [ux, uy, uz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
      const [vx, vy, vz] = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const corner of abc)
        n.forEach((v, e) => {
          const o = N + corner * 4 + e;
          table[o] = (table[o] ?? 0) + v;
        });
    }
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      table.set([at(i, 0), at(i, 1), at(i, 2), (open[base / 3 + i] ?? 0) / 252], o);
      const n = table.subarray(N + o, N + o + 3);
      const l = Math.hypot(...n) || 1;
      n.forEach((v, e) => (n[e] = v / l));
      // whole steps of rubbing, and the fold in what is left over
      table[N + o + 3] = (worn[i * 2] ?? 0) + (worn[i * 2 + 1] ?? 0) / 256;
    }
    out.push(table);
  }
  return out;
}
export const loadShape = async (url: string): Promise<Shape> =>
  first ? tables(bare(await unpack(url)), first.pattern.corners) : [];
/**
 * At full stride both hems of an empty pair hang in the air: there are no shoes to fill the gap. The
 * hips come down a little further than on a body, and the walk gets its weight back.
 */
function settled(steps: Bare, share: number, stand = share > 0.8): Bare {
  const { points, open, worn } = steps;
  const moment = (points.length / open.length) * (worn.length / 2);
  for (let base = 0; base < points.length; base += moment) {
    let low = Infinity;
    for (let i = base + 1; i < base + moment; i += 3) low = Math.min(low, points[i] ?? 0);
    const down = Math.max(0, low - 0.0022) * share;
    for (let i = base + 1; i < base + moment; i += 3) points[i] = (points[i] ?? 0) - down;
    if (!stand) continue;
    // each leg on its own comes down to the slabs: two centimetres that a shin does not show
    const gap = [Infinity, Infinity];
    const leg = (i: number): 0 | 1 => ((points[i - 1] ?? 0) < 0 ? 0 : 1);
    for (let i = base + 1; i < base + moment; i += 3)
      gap[leg(i)] = Math.min(gap[leg(i)] ?? 0, (points[i] ?? 0) - 0.0022);
    for (let i = base + 1; i < base + moment; i += 3) {
      const y = points[i] ?? 0;
      points[i] = y - Math.max(0, gap[leg(i)] ?? 0) * (1 - smooth(span(y, 0.1, 0.34)));
    }
  }
  return steps;
}
/** The moments of a walk, one round of two steps, or of sitting down. A seated pair lets its hems down to the slabs. */
export const loadWalk = async (url: string, share: number): Promise<Shape> =>
  first ? tables(settled(bare(await unpack(url)), share), first.pattern.corners) : [];
/** Rows of a table become columns: x x x y y y z z z to xyz xyz xyz. */
function woven<T extends { [i: number]: number }>(
  { read }: File,
  name: string,
  rows: number,
  out: T,
  scale: number | ((i: number) => number) = 1,
  wide = rows,
): T {
  const v = read(name);
  const n = v.length / rows;
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < n; i++)
      out[i * wide + r] = (v[r * n + i] ?? 0) * (typeof scale === 'number' ? scale : scale(i));
  return out;
}
function summed({ read }: File, name: string): Uint16Array {
  let sum = 0;
  return Uint16Array.from(read(name), (d) => (sum += d));
}
function patternOf(file: File): Pattern {
  const { head, read } = file;
  const point = Uint16Array.from(read('dpoint'));
  const index = summed(file, 'tris');
  const band = summed(file, 'band');
  const corners = new Uint16Array(index.length + band.length);
  index.forEach((i, k) => (corners[k] = point[i] ?? 0));
  corners.set(band, index.length);
  return {
    count: head.points,
    point,
    piece: Uint8Array.from(read('dpiece')),
    flat: woven(file, 'duv', 2, new Float32Array(point.length * 2), head.uv),
    index,
    corners,
  };
}

/** What is sewn on: the numbers that do not change while a hem is being turned up. */
function sewnOf(file: File): Omit<Pack['parts'], 'off' | 'normal'> {
  const { read } = file;
  const kind = Uint8Array.from(read('pmat'));
  const m = kind.length;
  return {
    on: woven(file, 'ptri', 3, new Uint16Array(m * 4), 1, 4),
    share: woven(file, 'pw', 2, new Uint16Array(m * 2)),
    flat: woven(file, 'puv', 2, new Float32Array(m * 2), (i) =>
      PICTURES.has(kind[i] ?? 0) ? 1 / 20000 : 4e-5,
    ),
    edge: Uint8Array.from(read('pedge')),
    kind,
    fade: woven(file, 'pfade', 3, new Uint8Array(m * 4), 1, 4),
    index: summed(file, 'pidx'),
  };
}
function threadOf(file: File): Pick<Pack['stitches'], 'count' | 'on' | 'share' | 'look'> {
  const { read } = file;
  const smat = read('smat');
  const n = smat.length;
  const look = new Uint8Array(n * 4);
  const [slen, stone] = [read('slen'), read('stone')];
  for (let i = 0; i < n; i++) look.set([slen[i] ?? 0, stone[i] ?? 0, smat[i] ?? 0, 0], i * 4);
  return {
    count: n,
    on: woven(file, 'stri', 3, new Uint16Array(n * 4), 1, 4),
    share: woven(file, 'sw', 2, new Uint8Array(n * 4), 1, 4),
    look,
  };
}
/** Numbers x y z of moment after moment, a table for each. */
function moments<T extends Int8Array | Int16Array>(
  { read }: File,
  name: string,
  phases: number,
  make: (n: number) => T,
): readonly T[] {
  const v = read(name);
  const n = v.length / phases / 3;
  return Array.from({ length: phases }, (_, p) => {
    const out = make(n * 4);
    for (let axis = 0; axis < 3; axis++)
      for (let i = 0; i < n; i++) out[i * 4 + axis] = v[(p * 3 + axis) * n + i] ?? 0;
    return out;
  });
}
/** The hem of the straight pair being turned up, from let down to sewn, and what it stands in for. */
export interface Turning {
  /** How much higher the pair stands at each moment, metres. */
  readonly lift: readonly number[];
  /** Ranges of the pair's own parts and stitches that must not be drawn meanwhile: from, to. */
  readonly hide: Readonly<Record<'pidx' | 'stitch', readonly (readonly [number, number])[]>>;
  readonly parts: Omit<Pack['parts'], 'off' | 'normal'>;
  readonly off: readonly Int16Array[];
  readonly normal: readonly Int8Array[];
  readonly stitches: Pick<Pack['stitches'], 'count' | 'on' | 'share' | 'look'>;
  readonly at: readonly Int16Array[];
  readonly along: readonly Int8Array[];
  readonly up: readonly Int8Array[];
}
export async function loadTurning(url: string): Promise<Turning> {
  const file = await unpack(url);
  const { phases, lift = [], hide = { pidx: [], stitch: [] } } = file.head;
  const [int16, int8] = [(n: number) => new Int16Array(n), (n: number) => new Int8Array(n)];
  return {
    lift,
    hide,
    parts: sewnOf(file),
    off: moments(file, 'poff', phases, int16),
    normal: moments(file, 'pn', phases, int8),
    stitches: threadOf(file),
    at: moments(file, 'soff', phases, int16),
    along: moments(file, 'sdir', phases, int8),
    up: moments(file, 'sn', phases, int8),
  };
}

export async function loadPack(url: string): Promise<Pack> {
  const file = await unpack(url);
  const { head, read } = file;
  const pattern = patternOf(file);
  first = { pattern, bare: bare(file), parent: read('parent') };
  const [parts, stitches] = [sewnOf(file), threadOf(file)];
  const m = parts.kind.length;
  const n = stitches.count;
  return {
    count: head.points,
    inseam: head.L,
    rise: head.rise,
    mirror: head.mirror,
    relief: head.relief,
    shape: tables(first.bare, pattern.corners),
    cloth: pattern,
    parts: {
      ...parts,
      off: woven(file, 'poff', 3, new Int16Array(m * 4), 1, 4),
      normal: woven(file, 'pn', 3, new Int8Array(m * 4), 1, 4),
    },
    stitches: {
      ...stitches,
      off: woven(file, 'soff', 3, new Int16Array(n * 4), 1, 4),
      along: woven(file, 'sdir', 3, new Int8Array(n * 4), 1, 4),
      up: woven(file, 'sn', 3, new Int8Array(n * 4), 1, 4),
    },
  };
}
