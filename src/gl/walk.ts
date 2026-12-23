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
  /** Column, row, metres of cloth per column, side. */
  readonly cloth: Float32Array;
  readonly wear: Uint8Array;
  /** Ground covered by one full step cycle, metres, and how long it takes, seconds. */
  readonly stride: number;
  readonly period: number;
  readonly rowHeights: Float32Array;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly ambient: Uint8Array;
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
  const ambient = bytes.slice(total * 2, total * 2 + count * phases);
  for (let i = count; i < ambient.length; i++)
    ambient[i] = (ambient[i] ?? 0) + (ambient[i - count] ?? 0);
  const wear = bytes.slice(total * 2 + count * phases, total * 2 + count * phases + count * 2);

  const cloth = new Float32Array(count * 4);
  const index: number[] = [];
  let at = 0;
  for (let side = 0; side < 2; side++)
    for (const [sheet, first] of [
      [seat, 0],
      [leg, seatRows],
    ] as const) {
      const base = at;
      for (let r = 0; r < sheet.rows; r++)
        for (let c = 0; c < sheet.cols; c++, at++) {
          const row = first + r;
          // the leg starts at the inseam, half a gusset before the front centre column
          const column = sheet === leg ? c - gusset / 2 : c;
          cloth.set([column, row, head.pitch[row] ?? 0.008, side], at * 4);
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
    cloth,
    wear,
    ambient,
    positions,
    index: new Uint16Array(index),
    stride: head.stride,
    period: head.period,
    rowHeights: new Float32Array(head.rows),
    normals: new Float32Array(total),
  };
  settle(walk);
  findNormals(walk);
  return walk;
}

/** Nobody is in the shoes, so the lowest hem of the step comes down to a finger above the slabs. */
function settle({ positions }: { readonly positions: Float32Array }): void {
  let low = Infinity;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i] ?? 0);
  for (let i = 1; i < positions.length; i += 3) positions[i] = (positions[i] ?? 0) - low + 0.012;
}

/** Points on a shared edge exist twice in the grid, so they pool their normals. */
function findNormals({ positions, normals, index, count, phases }: Walk): void {
  const twin = new Uint16Array(count);
  const seen = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const key = `${positions[i * 3]},${positions[i * 3 + 1]},${positions[i * 3 + 2]}`;
    const first = seen.get(key);
    twin[i] = first ?? i;
    if (first === undefined) seen.set(key, i);
  }
  for (let p = 0; p < phases; p++) {
    const o = p * count * 3;
    const P = positions.subarray(o, o + count * 3);
    const N = normals.subarray(o, o + count * 3);
    for (let t = 0; t < index.length; t += 3) {
      const [a = 0, b = 0, c = 0] = [index[t], index[t + 1], index[t + 2]];
      const [ax = 0, ay = 0, az = 0] = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]];
      const [ux, uy, uz] = [
        (P[b * 3] ?? 0) - ax,
        (P[b * 3 + 1] ?? 0) - ay,
        (P[b * 3 + 2] ?? 0) - az,
      ];
      const [vx, vy, vz] = [
        (P[c * 3] ?? 0) - ax,
        (P[c * 3 + 1] ?? 0) - ay,
        (P[c * 3 + 2] ?? 0) - az,
      ];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const v of [a, b, c]) {
        const k = (twin[v] ?? v) * 3;
        N[k] = (N[k] ?? 0) + nx;
        N[k + 1] = (N[k + 1] ?? 0) + ny;
        N[k + 2] = (N[k + 2] ?? 0) + nz;
      }
    }
    for (let i = 0; i < count; i++) {
      const k = (twin[i] ?? i) * 3;
      const [x = 0, y = 0, z = 0] = [N[k], N[k + 1], N[k + 2]];
      const l = Math.hypot(x, y, z) || 1;
      N[i * 3] = x / l;
      N[i * 3 + 1] = y / l;
      N[i * 3 + 2] = z / l;
    }
  }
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

/** Writes the cloth at `phase` (0..1 of a step cycle) into positions + ambient and normals, four floats a point. */
export function poseWalk(walk: Walk, phase: number, place: Float32Array, face: Float32Array): void {
  const { count, phases, positions: P, normals: N, ambient: A } = walk;
  const f = (((phase % 1) + 1) % 1) * phases;
  const i = Math.floor(f);
  const [wa, wb, wc, wd] = spline(f - i);
  const at = (k: number): number => ((i + k + phases) % phases) * count;
  const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
  for (let v = 0, o = 0; v < count; v++, o += 4) {
    const [pa, pb, pc, pd] = [(a + v) * 3, (b + v) * 3, (c + v) * 3, (d + v) * 3];
    for (let k = 0; k < 3; k++) {
      place[o + k] =
        (P[pa + k] ?? 0) * wa +
        (P[pb + k] ?? 0) * wb +
        (P[pc + k] ?? 0) * wc +
        (P[pd + k] ?? 0) * wd;
      face[o + k] =
        (N[pa + k] ?? 0) * wa +
        (N[pb + k] ?? 0) * wb +
        (N[pc + k] ?? 0) * wc +
        (N[pd + k] ?? 0) * wd;
    }
    place[o + 3] = ((A[b + v] ?? 255) * (1 - (f - i)) + (A[c + v] ?? 255) * (f - i)) / 248;
  }
}
