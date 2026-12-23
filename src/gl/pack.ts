import type { Cut } from '../state/cuts';
import { tailored } from './tailor';

/**
 * A sewn pair as the pattern cutter packed it: points of the simulated cloth, the flat pattern they
 * were cut from, and everything a machinist adds. Added parts know which three points they hang on,
 * so one table of points moves the whole pair.
 */
export interface Pack {
  readonly count: number;
  readonly phases: number;
  /** Seconds for one step cycle and metres it covers. Zero for a pair that stands. */
  readonly period: number;
  readonly stride: number;
  /** Inside leg and front rise on the flat, metres. */
  readonly inseam: number;
  readonly rise: number;
  readonly mirror: readonly number[];
  readonly relief: Relief;
  readonly shapes: Readonly<Record<Cut, Shape>>;
  readonly cloth: {
    readonly point: Uint16Array;
    readonly piece: Uint8Array;
    readonly flat: Float32Array;
    readonly index: Uint16Array;
  };
  /** Triangles of the band: it is drawn as a part, but its points still need normals. */
  readonly band: Uint16Array;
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
/** One cut on one body. Every cut keeps the same points in the same order, so one can turn into another. */
export interface Shape {
  /** Phase after phase, x y z for each point. */
  readonly points: Float32Array;
  /** How much sky a point sees, 0 to 252. */
  readonly open: Uint8Array;
  /** Rubbed by the world, and crest or hollow of a fold: two numbers a point. */
  readonly worn: Uint8Array;
}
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
  readonly period: number;
  readonly stride: number;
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

function shapeOf({ head, read }: File): Shape {
  const { points: count, phases } = head;
  const parent = read('parent');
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
  const fade = read('fade');
  const worn = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) worn.set([fade[i] ?? 0, fade[count + i] ?? 128], i * 2);
  return { points, open, worn };
}
export const loadShape = async (url: string): Promise<Shape> => shapeOf(await unpack(url));

export async function loadPack(url: string): Promise<Pack> {
  const file = await unpack(url);
  const { head, read } = file;
  /** Rows of a table become columns: x x x y y y z z z to xyz xyz xyz. */
  const woven = <T extends { [i: number]: number }>(
    name: string,
    rows: number,
    out: T,
    scale: number | ((i: number) => number) = 1,
    wide = rows,
  ): T => {
    const v = read(name);
    const n = v.length / rows;
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < n; i++)
        out[i * wide + r] = (v[r * n + i] ?? 0) * (typeof scale === 'number' ? scale : scale(i));
    return out;
  };
  const summed = (name: string): Uint16Array => {
    const v = read(name);
    let sum = 0;
    return Uint16Array.from(v, (d) => (sum += d));
  };

  const point = Uint16Array.from(read('dpoint'));
  const piece = Uint8Array.from(read('dpiece'));
  const side = new Int8Array(head.points);
  point.forEach((p, i) => (side[p] = (piece[i] ?? 0) % 2 ? 1 : -1));
  const straight = shapeOf(file);
  const kind = Uint8Array.from(read('pmat'));
  const m = kind.length;
  const smat = read('smat');
  const n = smat.length;
  const look = new Uint8Array(n * 4);
  const [slen, stone] = [read('slen'), read('stone')];
  for (let i = 0; i < n; i++) look.set([slen[i] ?? 0, stone[i] ?? 0, smat[i] ?? 0, 0], i * 4);

  return {
    count: head.points,
    phases: head.phases,
    period: head.period,
    stride: head.stride,
    inseam: head.L,
    rise: head.rise,
    mirror: head.mirror,
    relief: head.relief,
    shapes: {
      straight,
      taper: tailored(straight, side, 'taper'),
      wide: tailored(straight, side, 'wide'),
    },
    cloth: {
      point,
      piece,
      flat: woven('duv', 2, new Float32Array(point.length * 2), head.uv),
      index: summed('tris'),
    },
    band: summed('band'),
    parts: {
      on: woven('ptri', 3, new Uint16Array(m * 4), 1, 4),
      share: woven('pw', 2, new Uint16Array(m * 2)),
      off: woven('poff', 3, new Int16Array(m * 4), 1, 4),
      normal: woven('pn', 3, new Int8Array(m * 4), 1, 4),
      flat: woven('puv', 2, new Float32Array(m * 2), (i) =>
        PICTURES.has(kind[i] ?? 0) ? 1 / 20000 : 4e-5,
      ),
      edge: Uint8Array.from(read('pedge')),
      kind,
      fade: woven('pfade', 3, new Uint8Array(m * 4), 1, 4),
      index: summed('pidx'),
    },
    stitches: {
      count: n,
      on: woven('stri', 3, new Uint16Array(n * 4), 1, 4),
      share: woven('sw', 2, new Uint8Array(n * 4), 1, 4),
      off: woven('soff', 3, new Int16Array(n * 4), 1, 4),
      along: woven('sdir', 3, new Int8Array(n * 4), 1, 4),
      up: woven('sn', 3, new Int8Array(n * 4), 1, 4),
      look,
    },
  };
}
