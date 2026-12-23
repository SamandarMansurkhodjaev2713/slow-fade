import type { Cut } from '../state/cuts';

/**
 * The walk, measured by a cloth simulation: twelve moments of one step on a regular grid.
 * Each side has two sheets, the seat (rows down, front to back) and the leg (from the inseam round).
 */
export interface Walk {
  readonly cut: Cut;
  readonly count: number;
  readonly phases: number;
  readonly seat: { readonly cols: number; readonly rows: number };
  readonly leg: { readonly cols: number; readonly rows: number };
  readonly index: Uint16Array;
  /** Ground covered by one full step cycle, metres, and how long it takes, seconds. */
  readonly stride: number;
  readonly period: number;
  readonly positions: Float32Array;
}

interface Header {
  readonly size: readonly [number, number, number, number];
  readonly phases: number;
  readonly count: number;
  readonly unit: number;
  readonly pitch: readonly number[];
  readonly rows: readonly number[];
  readonly stride: number;
  readonly period: number;
}

export async function loadWalk(url: string, cut: Cut): Promise<Walk> {
  const reply = await fetch(url);
  if (!reply.ok || !reply.body) throw new Error(`${reply.status} ${url}`);
  const raw = await new Response(
    reply.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  const size = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Header;
  const { count, phases } = head;
  const [half, gusset, seatRows, legRows] = head.size;
  const seat = { cols: half + 1, rows: seatRows + 1 };
  const leg = { cols: half + gusset + 1, rows: legRows + 1 };

  // stored as differences from the previous step and the previous point, low bytes first
  const total = count * phases * 3;
  const bytes = new Uint8Array(raw, 4 + size);
  const positions = new Float32Array(total);
  const steps = new Int32Array(count * 3);
  for (let p = 0, at = 0; p < phases; p++)
    for (let axis = 0; axis < 3; axis++) {
      let run = 0;
      for (let i = 0; i < count; i++, at++) {
        const d = (((bytes[at] ?? 0) | ((bytes[total + at] ?? 0) << 8)) << 16) >> 16;
        run += d;
        const k = i * 3 + axis;
        steps[k] = (steps[k] ?? 0) + run;
        positions[(p * count + i) * 3 + axis] = (steps[k] ?? 0) * head.unit;
      }
    }
  const index: number[] = [];
  let at = 0;
  for (let side = 0; side < 2; side++)
    for (const sheet of [seat, leg]) {
      const base = at;
      for (let r = 0; r < sheet.rows; r++)
        for (let c = 0; c < sheet.cols; c++, at++) {
          if (r === sheet.rows - 1 || c === sheet.cols - 1) continue;
          const a = base + r * sheet.cols + c;
          const [b, d, e] = [a + 1, a + sheet.cols, a + sheet.cols + 1];
          if (side) index.push(a, d, b, b, d, e);
          else index.push(a, b, d, b, e, d);
        }
    }
  const walk = {
    cut,
    count,
    phases,
    seat,
    leg,
    positions,
    index: new Uint16Array(index),
    stride: head.stride,
    period: head.period,
  };
  settle(walk);
  return walk;
}

/** Nobody is in the shoes, so the lowest hem of the step comes down to a finger above the slabs. */
function settle({ positions }: { readonly positions: Float32Array }): void {
  let low = Infinity;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i] ?? 0);
  for (let i = 1; i < positions.length; i += 3) positions[i] = (positions[i] ?? 0) - low + 0.012;
}

/** Weights of the four nearest moments for a smooth, looping curve through all of them. */
function spline(t: number): readonly [number, number, number, number] {
  const a = t * t;
  const b = a * t;
  return [
    -0.5 * b + a - 0.5 * t,
    1.5 * b - 2.5 * a + 1,
    -1.5 * b + 2 * a + 0.5 * t,
    0.5 * b - 0.5 * a,
  ];
}

/** Writes the points at `phase` (0..1 of a step cycle), four floats each. */
export function poseWalk(walk: Walk, phase: number, place: Float32Array): void {
  const { count, phases, positions: P } = walk;
  const f = (((phase % 1) + 1) % 1) * phases;
  const i = Math.floor(f);
  const [wa, wb, wc, wd] = spline(f - i);
  const at = (k: number): number => ((i + k + phases) % phases) * count * 3;
  const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
  for (let v = 0, o = 0; o < count * 4; v += 3, o += 4)
    for (let k = v; k < v + 3; k++)
      place[o + k - v] =
        (P[a + k] ?? 0) * wa + (P[b + k] ?? 0) * wb + (P[c + k] ?? 0) * wc + (P[d + k] ?? 0) * wd;
}
