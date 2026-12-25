// node scripts/taper.mjs <shape.bin> <out.bin>: takes the legs in below the
// crotch, each round its own middle, so that the narrow cut can be told from the straight one at a glance.
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { gunzipSync, gzipSync } from 'node:zlib';

const [from, to] = process.argv.slice(2);
const raw = gunzipSync(readFileSync(from));
const size = raw.readUInt32LE(0);
const head = JSON.parse(raw.subarray(4, 4 + size).toString());
const body = Buffer.from(raw.subarray(4 + size));
const { points: count, phases, unit } = head;
if (phases !== 1) throw new Error('one moment is expected');
const block = (name) => {
  const [at, n, type] = head.blocks[name];
  const width = Number(type[2]);
  const get = (i) => {
    let v = 0;
    for (let b = 0; b < width; b++) v |= body[at + b * n + i] << (8 * b);
    return type[1] === 'i' ? (v << (32 - 8 * width)) >> (32 - 8 * width) : v;
  };
  const set = (i, v) => {
    const top = 2 ** (8 * width - 1);
    if (v >= top || v < -top) throw new Error(`a step of ${v} does not fit`);
    for (let b = 0; b < width; b++) body[at + b * n + i] = (v >> (8 * b)) & 255;
  };
  return { get, set };
};
const parent = block('parent');
const steps = block('points');
const at = [0, 1, 2].map((axis) => {
  const v = new Int32Array(count);
  for (let i = 0; i < count; i++)
    v[i] = steps.get(axis * count + i) + (i ? v[i - parent.get(i)] : 0);
  return v;
});
const [x, y, z] = at;
const low = y.reduce((a, b) => Math.min(a, b), Infinity);
const high = (i) => (y[i] - low) * unit;

// the middle of each leg, every two centimetres of height, evened out over its neighbours
const TALL = 0.02;
const rows = 60;
const middle = [0, 1].map((side) => {
  const box = Array.from({ length: rows }, () => [Infinity, -Infinity, Infinity, -Infinity]);
  for (let i = 0; i < count; i++) {
    if (Number(x[i] >= 0) !== side) continue;
    const b = box[Math.min(rows - 1, Math.floor(high(i) / TALL))];
    b[0] = Math.min(b[0], x[i]);
    b[1] = Math.max(b[1], x[i]);
    b[2] = Math.min(b[2], z[i]);
    b[3] = Math.max(b[3], z[i]);
  }
  const mid = box.map(([a, b, c, d]) => (b > a ? [(a + b) / 2, (c + d) / 2] : null));
  return mid.map((_, r) => {
    const near = mid.slice(Math.max(0, r - 3), r + 4).filter(Boolean);
    return near.length
      ? [0, 1].map((k) => near.reduce((s, m) => s + m[k], 0) / near.length)
      : [0, 0];
  });
});
// how much of the girth is left at which height: the shin is taken in most, for that is where the cloth
// that has slid down on the shoe would make the leg look wide again
const TAKEN = [
  [0, 0.87],
  [0.06, 0.82],
  [0.13, 0.77],
  [0.25, 0.79],
  [0.44, 0.87],
  [0.7, 1],
];
const smooth = (t) => t * t * (3 - 2 * t);
const share = (h) => {
  const k = TAKEN.findIndex(([y]) => y > h);
  if (k < 0) return 1;
  const [[y0, s0], [y1, s1]] = [TAKEN[Math.max(0, k - 1)], TAKEN[k]];
  return s0 + (s1 - s0) * smooth(Math.min(1, Math.max(0, (h - y0) / (y1 - y0 || 1))));
};
for (let i = 0; i < count; i++) {
  const h = high(i);
  const s = share(h);
  if (s === 1) continue;
  const leg = middle[Number(x[i] >= 0)];
  const r = Math.min(rows - 2, Math.max(0, h / TALL - 0.5));
  const [a, f] = [Math.floor(r), r % 1];
  const cx = leg[a][0] * (1 - f) + leg[a + 1][0] * f;
  const cz = leg[a][1] * (1 - f) + leg[a + 1][1] * f;
  x[i] = Math.round(cx + (x[i] - cx) * s);
  z[i] = Math.round(cz + (z[i] - cz) * s);
}
at.forEach((v, axis) => {
  for (let i = 0; i < count; i++)
    steps.set(axis * count + i, v[i] - (i ? v[i - parent.get(i)] : 0));
});
writeFileSync(to, gzipSync(Buffer.concat([raw.subarray(0, 4 + size), body]), { level: 9 }));
