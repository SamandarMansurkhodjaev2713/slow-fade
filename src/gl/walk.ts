import type { Bare, Pattern } from './pack';

const CELL = 0.02;
type Three = readonly [number, number, number];

/** Three points of the coarse cloth and the share of each: where a point of the fine cloth hangs. */
interface Hook {
  readonly on: Uint16Array;
  readonly share: Float32Array;
}

/** Shares of the corners a, b, c at (x, y), pulled back to the triangle when the place is outside. */
function shares(
  x: number,
  y: number,
  [ax, ay, bx, by, cx, cy]: readonly [number, number, number, number, number, number],
): { w: Three; out: number } {
  const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy) || 1e-12;
  const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
  const b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
  const c = 1 - a - b;
  const out = Math.max(0, -Math.min(a, b, c));
  const [p, q, r] = [Math.max(0, a), Math.max(0, b), Math.max(0, c)];
  const sum = p + q + r;
  return { w: [p / sum, q / sum, r / sum], out };
}

/** Finds on the coarse pattern the place of every fine point. The band has no pattern: there the nearest points count. */
function hang(fine: Pattern, still: Bare, coarse: Pattern, rough: Bare): Hook {
  const count = fine.count;
  const hook: Hook = { on: new Uint16Array(count * 3), share: new Float32Array(count * 3) };
  const least = new Float32Array(count).fill(Infinity);
  const grid = new Map<string, number[]>();
  const { flat, index, piece, point } = coarse;
  const uv = (i: number, e: 0 | 1): number => flat[i * 2 + e] ?? 0;
  const corner = (t: number, e: number): number => index[t + e] ?? 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)];
    const span = (e: 0 | 1): readonly [number, number] => {
      const all = [uv(a, e), uv(b, e), uv(c, e)];
      return [Math.floor(Math.min(...all) / CELL), Math.floor(Math.max(...all) / CELL)];
    };
    const [[x0, x1], [y0, y1]] = [span(0), span(1)];
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = `${piece[a]} ${x} ${y}`;
        const list = grid.get(key);
        if (list) list.push(t);
        else grid.set(key, [t]);
      }
  }
  fine.point.forEach((at, i) => {
    if ((least[at] ?? 0) <= 0) return;
    const [x, y] = [fine.flat[i * 2] ?? 0, fine.flat[i * 2 + 1] ?? 0];
    const [gx, gy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let ring = 0; ring < 2 && (least[at] ?? 0) > 0.6; ring++)
      for (let dx = -ring; dx <= ring; dx++)
        for (let dy = -ring; dy <= ring; dy++)
          for (const t of grid.get(`${fine.piece[i]} ${gx + dx} ${gy + dy}`) ?? []) {
            const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)];
            const { w, out } = shares(x, y, [
              uv(a, 0),
              uv(a, 1),
              uv(b, 0),
              uv(b, 1),
              uv(c, 0),
              uv(c, 1),
            ]);
            if (out >= (least[at] ?? 0)) continue;
            least[at] = out;
            hook.on.set([point[a] ?? 0, point[b] ?? 0, point[c] ?? 0], at * 3);
            hook.share.set(w, at * 3);
          }
  });
  const place = (b: Bare, i: number, e: number): number => b.points[i * 3 + e] ?? 0;
  for (let i = 0; i < count; i++) {
    if ((least[i] ?? 0) < Infinity) continue;
    const near: { k: number; d: number }[] = [];
    for (let k = 0; k < coarse.count; k++) {
      const d = Math.hypot(
        place(still, i, 0) - place(rough, k, 0),
        place(still, i, 1) - place(rough, k, 1),
        place(still, i, 2) - place(rough, k, 2),
      );
      if (near.length < 3) near.push({ k, d });
      else if (d < (near[2]?.d ?? 0)) near[2] = { k, d };
      near.sort((p, q) => p.d - q.d);
    }
    const w = near.map(({ d }) => 1 / (d * d + 1e-8));
    const sum = w.reduce((p, q) => p + q, 0);
    near.forEach(({ k }, e) => {
      hook.on[i * 3 + e] = k;
      hook.share[i * 3 + e] = (w[e] ?? 0) / sum;
    });
  }
  return hook;
}

/** For every coarse point three directions: up the grain, across it, out of the cloth. */
function frames(cloth: Pattern, points: Float32Array, base: number): Float32Array {
  const up = new Float32Array(cloth.count * 3);
  const out = new Float32Array(cloth.count * 3);
  const at = (i: number, e: number): number => points[base + i * 3 + e] ?? 0;
  const add = (to: Float32Array, i: number, v: Three): void =>
    v.forEach((n, e) => (to[i * 3 + e] = (to[i * 3 + e] ?? 0) + n));
  for (let t = 0; t < cloth.corners.length; t += 3) {
    const [a = 0, b = 0, c = 0] = cloth.corners.subarray(t, t + 3);
    const u: Three = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
    const v: Three = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
    const n = cross(u, v);
    let grain: Three = [0, 0, 0];
    if (t < cloth.index.length) {
      const f = (e: number, k: 0 | 1): number => cloth.flat[(cloth.index[t + e] ?? 0) * 2 + k] ?? 0;
      const [du, dv] = [f(1, 0) - f(0, 0), f(2, 0) - f(0, 0)];
      const s = Math.sign(du * (f(2, 1) - f(0, 1)) - dv * (f(1, 1) - f(0, 1))) || 1;
      grain = [
        (v[0] * du - u[0] * dv) * s,
        (v[1] * du - u[1] * dv) * s,
        (v[2] * du - u[2] * dv) * s,
      ];
    }
    for (const i of [a, b, c]) {
      add(out, i, n);
      add(up, i, grain);
    }
  }
  const all = new Float32Array(cloth.count * 9);
  for (let i = 0; i < cloth.count; i++) {
    const n = unit([out[i * 3] ?? 0, out[i * 3 + 1] ?? 0, out[i * 3 + 2] ?? 0]);
    const g = unit([up[i * 3] ?? 0, up[i * 3 + 1] ?? 0, up[i * 3 + 2] ?? 0]);
    all.set([...g, 0, 0, 0, ...n], i * 9);
  }
  return all;
}
const cross = (a: Three, b: Three): Three => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Three, b: Three): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Three): Three => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * A step was worked out on a coarse cloth. The fine one is hung on it: every fold keeps its shape and
 * turns with the piece of leg it lies on.
 */
export function dress(fine: Pattern, still: Bare, coarse: Pattern, rough: Bare, steps: Bare): Bare {
  const { count } = fine;
  const { on, share } = hang(fine, still, coarse, rough);
  const phases = steps.points.length / rough.points.length;
  const points = new Float32Array(phases * count * 3);
  const open = new Uint8Array(phases * count);
  /** The place a point hangs on, and the frame there. */
  const spot = (all: Float32Array, base: number, turns: Float32Array, i: number) => {
    const p: [number, number, number] = [0, 0, 0];
    const f = new Float32Array(9);
    for (let e = 0; e < 3; e++) {
      const [k, w] = [on[i * 3 + e] ?? 0, share[i * 3 + e] ?? 0];
      for (let a = 0; a < 3; a++) p[a] = (p[a] ?? 0) + w * (all[base + k * 3 + a] ?? 0);
      for (let a = 0; a < 9; a++) f[a] = (f[a] ?? 0) + w * (turns[k * 9 + a] ?? 0);
    }
    const n = unit([f[6] ?? 0, f[7] ?? 0, f[8] ?? 0]);
    const g: Three = [f[0] ?? 0, f[1] ?? 0, f[2] ?? 0];
    const lean = dot(g, n);
    const u = unit([g[0] - n[0] * lean, g[1] - n[1] * lean, g[2] - n[2] * lean]);
    return { p, u, v: cross(n, u), n };
  };
  const stand = frames(coarse, rough.points, 0);
  const off = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const { p, u, v, n } = spot(rough.points, 0, stand, i);
    const d: Three = [
      (still.points[i * 3] ?? 0) - p[0],
      (still.points[i * 3 + 1] ?? 0) - p[1],
      (still.points[i * 3 + 2] ?? 0) - p[2],
    ];
    off.set([dot(d, u), dot(d, v), dot(d, n)], i * 3);
  }
  for (let s = 0; s < phases; s++) {
    const base = s * rough.points.length;
    const turns = frames(coarse, steps.points, base);
    for (let i = 0; i < count; i++) {
      const { p, u, v, n } = spot(steps.points, base, turns, i);
      const [x, y, z] = [off[i * 3] ?? 0, off[i * 3 + 1] ?? 0, off[i * 3 + 2] ?? 0];
      points.set(
        p.map((q, e) => q + (u[e] ?? 0) * x + (v[e] ?? 0) * y + (n[e] ?? 0) * z),
        (s * count + i) * 3,
      );
      let light = still.open[i] ?? 0;
      for (let e = 0; e < 3; e++) {
        const k = on[i * 3 + e] ?? 0;
        light +=
          (share[i * 3 + e] ?? 0) *
          ((steps.open[s * coarse.count + k] ?? 0) - (rough.open[k] ?? 0));
      }
      open[s * count + i] = Math.min(252, Math.max(0, light));
    }
  }
  return { points, open, worn: still.worn };
}
