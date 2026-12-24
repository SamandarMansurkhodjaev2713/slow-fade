// node scripts/cuff.mjs <cuff.bin> <base.bin> <out.bin>: the turning up of the hem without the cloth above it.
// Between the moments the pair above the hem only moves up and down, so a height a moment is enough.
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { gunzipSync, gzipSync } from 'node:zlib';

const [from, base, to] = process.argv.slice(2);
const open = (path) => {
  const raw = gunzipSync(readFileSync(path));
  const size = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + size).toString());
  const bytes = (name) => {
    const [start, n, type] = head.blocks[name];
    return raw.subarray(4 + size + start, 4 + size + start + n * Number(type[2]));
  };
  /** Number i of a block of two bytes each, low bytes first. */
  const two = (name, i) => {
    const n = head.blocks[name][1];
    const b = bytes(name);
    return ((b[i] | (b[i + n] << 8)) << 16) >> 16;
  };
  return { head, bytes, two };
};
const cuff = open(from);
const still = open(base);
const { points, phases, unit, hide } = cuff.head;
// the root of every point is point 0, so its height says how far the pair has moved
let sum = 0;
const lift = Array.from({ length: phases }, (_, p) => {
  sum += cuff.two('points', (p * 3 + 1) * points);
  return Math.round((sum - still.two('points', points)) * unit * 1e4) / 1e4;
});
const parts = [];
const blocks = {};
let at = 0;
for (const [name, [, n, type]] of Object.entries(cuff.head.blocks)) {
  if (name === 'points' || name === 'ao') continue;
  const bytes = cuff.bytes(name);
  parts.push(bytes);
  blocks[name] = [at, n, type];
  at += bytes.length;
}
const text = Buffer.from(JSON.stringify({ phases, lift, hide, blocks }));
const length = Buffer.alloc(4);
length.writeUInt32LE(text.length);
writeFileSync(to, gzipSync(Buffer.concat([length, text, ...parts]), { level: 9 }));
process.stdout.write(`${lift.join(' ')}\n`);
