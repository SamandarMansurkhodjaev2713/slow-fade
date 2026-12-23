import { read, write } from './store';

/**
 * Where the visitor has rubbed. Two maps: one of the ten centimetres of knee on the first screen,
 * thread by thread, and one of the whole pair, column by column.
 */
export const CLOSE = 320;
/** Width of the close map in metres of cloth. */
export const CLOSE_SIZE = 0.1;
export const BODY_W = 96;
export const BODY_H = 160;

/** Cloth the hand cannot wear further: the white middle is still thread, not a hole. */
const LIMIT = 215;

class Marks {
  readonly close = new Uint8Array(CLOSE * CLOSE);
  /** Left leg on the left half, right leg on the right half. */
  readonly body = new Uint8Array(BODY_W * 2 * BODY_H);
  count = 0;
  stopped = read('stop') === '1';
  returning = false;
  private readonly watchers = new Set<() => void>();
  private timer = 0;

  constructor() {
    // a page may be left in the middle of a rub
    addEventListener('pagehide', () => this.flush());
    const saved = read('marks');
    if (!saved) return;
    const [count = '0', close = '', body = ''] = saved.split('|');
    this.count = Number(count) || 0;
    unpack(close, this.close);
    unpack(body, this.body);
    this.returning = this.count > 0;
  }
  watch(fn: () => void): void {
    this.watchers.add(fn);
  }
  /** x and y in metres from the middle of the close map, y up. */
  rubClose(x: number, y: number, radius: number, force: number): boolean {
    const s = CLOSE / CLOSE_SIZE;
    return this.stamp(
      this.close,
      CLOSE,
      CLOSE,
      (x + CLOSE_SIZE / 2) * s,
      (CLOSE_SIZE / 2 - y) * s,
      radius * s,
      radius * s,
      force,
    );
  }
  /** side: 0 left leg, 1 right. u: share of the way round, v: share of the way down. */
  rubBody(side: 0 | 1, u: number, v: number, force: number, size = 1): boolean {
    return this.stamp(
      this.body,
      BODY_W * 2,
      BODY_H,
      (u + side) * BODY_W,
      v * BODY_H,
      3.4 * size,
      4.2 * size,
      force,
      side * BODY_W,
      (side + 1) * BODY_W,
    );
  }
  stroke(): void {
    this.count++;
    this.save();
  }
  clear(): void {
    this.close.fill(0);
    this.body.fill(0);
    this.count = 0;
    this.returning = false;
    write('marks', null);
    this.tell();
  }
  setStopped(on: boolean): void {
    this.stopped = on;
    write('stop', on ? '1' : null);
  }
  private stamp(
    map: Uint8Array,
    w: number,
    h: number,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    force: number,
    x0 = 0,
    x1 = w,
  ): boolean {
    if (this.stopped) return false;
    let changed = false;
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y++)
      for (
        let x = Math.max(x0, Math.floor(cx - rx));
        x <= Math.min(x1 - 1, Math.ceil(cx + rx));
        x++
      ) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d >= 1) continue;
        const i = y * w + x;
        const was = map[i] ?? 0;
        // the first passes take the most: what is left holds on harder
        map[i] = Math.min(LIMIT, was + force * (1 - d) ** 1.5 * (1 - was / 255) * 255);
        changed = true;
      }
    if (changed) {
      this.tell();
      this.save();
    }
    return changed;
  }
  private tell(): void {
    for (const fn of this.watchers) fn();
  }
  private save(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.flush, 500);
  }
  private readonly flush = (): void => {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = 0;
    write('marks', `${this.count}|${pack(this.close)}|${pack(this.body)}`);
  };
}

/** Four bits a point, with runs of zeros folded: most of the cloth is untouched. */
function pack(map: Uint8Array): string {
  let out = '';
  let zeros = 0;
  const flush = (): void => {
    if (zeros) out += `.${zeros.toString(36)},`;
    zeros = 0;
  };
  for (const v of map) {
    const q = v >> 4;
    if (!q) {
      zeros++;
      continue;
    }
    flush();
    out += q.toString(16);
  }
  flush();
  return out;
}
function unpack(text: string, map: Uint8Array): void {
  let at = 0;
  for (let i = 0; i < text.length && at < map.length; i++) {
    if (text[i] === '.') {
      const end = text.indexOf(',', i);
      if (end < 0) return;
      at += parseInt(text.slice(i + 1, end), 36) || 0;
      i = end;
    } else map[at++] = (parseInt(text[i] ?? '0', 16) || 0) * 17;
  }
}

export const marks = new Marks();
