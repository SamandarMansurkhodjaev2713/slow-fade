// node scripts/shape.mjs <pack.bin> <out.bin>: keeps of a packed pair only what another cut changes,
// its points, the light they see and their wear. The pattern, parts and stitches come with the straight one.
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { gunzipSync, gzipSync } from 'node:zlib';

const [from, to] = process.argv.slice(2);
const raw = gunzipSync(readFileSync(from));
const size = raw.readUInt32LE(0);
const head = JSON.parse(raw.subarray(4, 4 + size).toString());
const parts = [];
const blocks = {};
let at = 0;
for (const name of ['parent', 'points', 'ao', 'fade']) {
  const [start, n, type] = head.blocks[name];
  const bytes = n * Number(type[2]);
  parts.push(raw.subarray(4 + size + start, 4 + size + start + bytes));
  blocks[name] = [at, n, type];
  at += bytes;
}
const { points, phases, unit } = head;
const text = Buffer.from(JSON.stringify({ points, phases, unit, blocks }));
const length = Buffer.alloc(4);
length.writeUInt32LE(text.length);
writeFileSync(to, gzipSync(Buffer.concat([length, text, ...parts]), { level: 9 }));
