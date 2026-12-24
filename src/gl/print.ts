import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';
import { CLOSE_SIZE } from '../state/marks';

export const FACE = 'Franklin, "Franklin C", sans-serif';

export function texture(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

/**
 * The heading of the first screen as a pattern for the loom. Letters are copied from where the
 * browser put them, one by one, so the woven title sits exactly on the real, invisible one.
 */
export class Words {
  private readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;
  constructor(private readonly size = 1024) {
    this.canvas.width = this.canvas.height = size;
    this.texture = texture(this.canvas);
  }
  weave(sources: readonly Element[], metresPerPixel: number, width: number, height: number): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const { size } = this;
    const scale = (metresPerPixel / CLOSE_SIZE) * size;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#fff';
    g.setTransform(
      scale,
      0,
      0,
      scale,
      size / 2 - (width / 2) * scale,
      size / 2 - (height / 2) * scale,
    );
    for (const source of sources) this.copy(g, source);
    this.texture.needsUpdate = true;
  }
  private copy(g: CanvasRenderingContext2D, source: Element): void {
    const style = getComputedStyle(source);
    g.font = `${style.fontWeight} ${style.fontSize} ${FACE}`;
    const range = document.createRange();
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = g.measureText('S');
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? '';
      for (let i = 0; i < text.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width || !text[i]?.trim()) continue;
        g.fillText(text[i] ?? '', r.left, r.top + (r.height + up - down) / 2 + scrollY);
      }
    }
  }
}

/** What is pressed into the leather patch: depth, white is deep. */
export function hide(): CanvasTexture {
  const canvas = document.createElement('canvas');
  const [w, h] = ([canvas.width, canvas.height] = [512, 346]);
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    // the stamp was not hit quite evenly: its edge is soft
    g.filter = 'blur(1.4px)';
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 3;
    g.strokeRect(43, 43, w - 86, h - 86);
    g.textAlign = 'center';
    g.font = `800 84px ${FACE}`;
    g.fillText('Slow Fade', w / 2, 158);
    g.font = `700 32px ${FACE}`;
    g.fillText('14 oz raw selvedge', w / 2, 214);
    g.font = `700 27px ${FACE}`;
    g.fillText('lot 31', w / 2, 262);
  }
  return texture(canvas);
}

/** Pixels of the plate on either side of an edge in which the slope is kept. */
const WIDE = 12;

/** Numbers stencilled on the wall. Each is painted once and kept. Below nought the wall is bare. */
export class Signs {
  private readonly plates = new Map<number, CanvasTexture>();
  get(months: number): CanvasTexture {
    const made = this.plates.get(months);
    if (made) return made;
    const canvas = document.createElement('canvas');
    const [width, height] = ([canvas.width, canvas.height] = [1328, 512]);
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, width, height);
      if (months >= 0) this.slope(g, String(months), width, height);
    }
    const t = texture(canvas);
    this.plates.set(months, t);
    return t;
  }
  /**
   * Not the figure itself but how far every point is from its edge: grey is the edge, white is deep
   * inside. A picture of a figure turns to steps when it is looked at closely, a slope never does.
   */
  private slope(g: CanvasRenderingContext2D, text: string, width: number, height: number): void {
    const inner = document.createElement('canvas');
    [inner.width, inner.height] = [width, height];
    const own = inner.getContext('2d');
    if (!own) return;
    for (const c of [g, own]) {
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.font = `800 626px ${FACE}`;
    }
    const [x, y] = [width / 2, height * 0.93];
    const grey = (v: number): string => `rgb(${v * 255} ${v * 255} ${v * 255})`;
    for (let w = WIDE; w > 0; w--) {
      g.strokeStyle = grey(0.5 - (0.5 * w) / (WIDE + 1));
      g.lineWidth = w * 2;
      g.strokeText(text, x, y);
    }
    own.fillStyle = '#fff';
    own.fillText(text, x, y);
    own.globalCompositeOperation = 'source-atop';
    for (let w = WIDE; w > 0; w--) {
      own.strokeStyle = grey(0.5 + (0.5 * w) / (WIDE + 1));
      own.lineWidth = w * 2;
      own.strokeText(text, x, y);
    }
    g.drawImage(inner, 0, 0);
  }
  /** Lets go of all but these. */
  keep(...months: number[]): void {
    for (const [m, t] of this.plates)
      if (!months.includes(m)) {
        t.dispose();
        this.plates.delete(m);
      }
  }
}

/** What stands between the numbers. Each picture is 1.4 metres of wall and 2.1 metres up from the slabs. */
export const THINGS = 4;
export function things(scale: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  const [w, h] = [1.4, 2.1];
  canvas.width = Math.round(w * scale * THINGS);
  canvas.height = Math.round(h * scale);
  const g = canvas.getContext('2d');
  if (!g) return texture(canvas);
  const noise = (n: number): number => (((Math.sin(n * 127.1) * 43758.5453) % 1) + 1) % 1;
  /** Metres from the middle of the thing and up from the pavement. */
  const box = (
    x: number,
    y: number,
    bw: number,
    bh: number,
    fill: string | CanvasGradient,
  ): void => {
    g.fillStyle = fill;
    g.fillRect(x, -y - bh, bw, bh);
  };
  const at = (i: number): void =>
    g.setTransform(scale, 0, 0, scale, (i + 0.5) * w * scale, h * scale);
  /** Sunk into the wall: shade from above and from the left, a lit sill. */
  const recess = (x: number, y: number, bw: number, bh: number): void => {
    box(x - 0.035, y, bw + 0.07, bh + 0.035, '#8b8f96');
    box(x, y, bw, bh, '#23262c');
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgb(8 10 16 / ${0.12 * (1 - i / 14)})`;
      g.fillRect(x - 0.05, -y - bh - 0.035, bw + 0.1, 0.035 + i * 0.006);
    }
  };
  const soft = (x: number, y: number, bw: number, bh: number, dark: number): void => {
    const s = g.createLinearGradient(0, -y - bh, 0, -y);
    s.addColorStop(0, `rgb(6 8 14 / ${dark})`);
    s.addColorStop(1, 'rgb(6 8 14 / 0)');
    box(x, y, bw, bh, s);
  };
  const wave = (n: number): number => {
    const [i, f] = [Math.floor(n), n - Math.floor(n)];
    const k = f * f * (3 - 2 * f);
    return noise(i) * (1 - k) + noise(i + 1) * k;
  };
  /** Paint goes first where a board is thin: along its edge, more and more towards the ground. */
  const edge = (
    x: number,
    y: number,
    bh: number,
    into: number,
    bare: string,
    seed: number,
  ): void => {
    g.fillStyle = bare;
    g.beginPath();
    g.lineTo(x, -y);
    for (let s = 0; s <= bh; s += 0.005) {
      const up = s / bh;
      const n =
        0.62 * wave(seed + s * 7) + 0.26 * wave(seed * 1.7 + s * 38) + 0.12 * wave(seed + s * 140);
      g.lineTo(x + into * Math.max(0, n - 0.42 - 0.2 * up) * (0.085 - 0.045 * up), -y - s);
    }
    g.lineTo(x, -y - bh);
    g.fill();
  };
  /** And where hands have been: thickest in the middle, single specks round it. */
  const touched = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    bare: string,
    seed: number,
  ): void => {
    g.fillStyle = bare;
    for (let i = 0; i < 150; i++) {
      const [a, b, c] = [noise(seed + i), noise(seed + i + 0.31), noise(seed + i + 0.67)];
      const [r, turn] = [a ** 0.8, b * 6.283];
      const [cx, cy] = [x + Math.cos(turn) * r * rx, -y + Math.sin(turn) * r * ry];
      const size = (1 - r) ** 1.6 * (0.3 + c) * 0.021 + 0.0012;
      g.globalAlpha = 0.45 + 0.5 * c;
      g.beginPath();
      for (let k = 0; k < 12; k++) {
        const t = (k / 12) * 6.283;
        const rough = 0.4 + noise(i * 11.3 + k * 1.7);
        g.lineTo(cx + Math.cos(t) * size * 0.62 * rough, cy + Math.sin(t) * size * 1.7 * rough);
      }
      g.fill();
    }
    g.globalAlpha = 1;
  };

  // a plank door, blue once
  at(0);
  recess(-0.46, 0.05, 0.92, 2.02);
  // a worn granite threshold, no wider than the opening
  box(-0.46, 0, 0.92, 0.05, '#5d6168');
  box(-0.46, 0.044, 0.92, 0.006, '#858a91');
  for (let i = 0; i < 6; i++) {
    const x = -0.44 + i * 0.147;
    const blue = ['#31486e', '#2b4166', '#37507a', '#2e456b', '#334b72', '#2a3f62'][i] ?? '#31486e';
    box(x, 0.06, 0.143, 1.98, blue);
    box(x + 0.139, 0.06, 0.006, 1.98, '#0d1424');
    box(x, 0.06, 0.004, 1.98, '#5b75a3');
    edge(x + 0.003, 0.06, 1.96, 1, '#8d8578', i * 7.3 + 3);
    edge(x + 0.139, 0.06, 1.96, -1, '#857d71', i * 5.9 + 40);
  }
  for (const y of [0.36, 1.62]) {
    box(-0.44, y, 0.56, 0.055, '#1b1f28');
    box(-0.44, y + 0.045, 0.56, 0.008, '#59606e');
    for (let i = 0; i < 4; i++) box(-0.4 + i * 0.15, y + 0.02, 0.018, 0.018, '#6f7684');
  }
  touched(0.31, 0.98, 0.12, 0.24, '#8d8578', 11);
  touched(-0.02, 0.12, 0.42, 0.07, '#857d71', 210);
  box(0.3, 0.96, 0.05, 0.15, '#7a4423');
  box(0.305, 1.02, 0.115, 0.022, '#c98a5a');
  box(-0.12, 1.02, 0.24, 0.05, '#15181f');
  box(-0.12, 1.058, 0.24, 0.012, '#7e8693');
  soft(-0.46, 1.4, 0.92, 0.67, 0.55);

  // shutters, closed for the winter
  at(1);
  box(-0.62, 0.5, 1.24, 0.07, '#a7aab0');
  box(-0.62, 0.485, 1.24, 0.018, '#565b64');
  recess(-0.54, 0.57, 1.08, 1.45);
  for (const side of [-1, 1]) {
    const x = side < 0 ? -0.53 : 0.005;
    box(x, 0.58, 0.525, 1.43, '#6d3b1f');
    box(x, 0.58, 0.006, 1.43, '#a8693f');
    box(x + 0.519, 0.58, 0.006, 1.43, '#2b1409');
    for (let i = 0; i < 24; i++) {
      const y = 0.66 + i * 0.054;
      const s = g.createLinearGradient(0, -y - 0.05, 0, -y);
      s.addColorStop(0, '#94552e');
      s.addColorStop(0.72, '#5b2f17');
      s.addColorStop(1, '#180b05');
      box(x + 0.06, y, 0.405, 0.05, s);
    }
    edge(x + 0.005, 0.58, 1.43, 1, '#a8977f', side * 9.1 + 60);
    edge(x + 0.52, 0.58, 1.43, -1, '#a8977f', side * 6.7 + 90);
    for (const y of [0.78, 1.7]) box(side < 0 ? x : x + 0.4, y, 0.125, 0.04, '#1a1c22');
  }
  touched(0, 1.2, 0.09, 0.2, '#a8977f', 330);
  box(-0.06, 1.2, 0.12, 0.022, '#23262e');
  soft(-0.54, 1.5, 1.08, 0.52, 0.5);

  // the workshop: by day a dark window, by night somebody is still sewing
  for (const night of [false, true]) {
    at(night ? 3 : 2);
    box(-0.62, 0.36, 1.24, 0.07, '#a7aab0');
    box(-0.62, 0.345, 1.24, 0.018, '#565b64');
    recess(-0.56, 0.43, 1.12, 1.6);
    const glow = g.createLinearGradient(0, -2.03, 0, -0.43);
    if (night) {
      glow.addColorStop(0, '#ffe3a8');
      glow.addColorStop(0.3, '#ffc874');
      glow.addColorStop(1, '#c97a2c');
    } else {
      glow.addColorStop(0, '#4b5564');
      glow.addColorStop(0.4, '#232a36');
      glow.addColorStop(1, '#10141c');
    }
    box(-0.52, 0.47, 1.04, 1.52, glow);
    const ink = night ? '#2a1408' : '#0b0e15';
    if (night) {
      const lamp = g.createRadialGradient(0.16, -1.42, 0.02, 0.16, -1.42, 0.75);
      lamp.addColorStop(0, 'rgb(255 250 225 / 1)');
      lamp.addColorStop(0.25, 'rgb(255 226 160 / .75)');
      lamp.addColorStop(1, 'rgb(255 190 100 / 0)');
      box(-0.52, 0.47, 1.04, 1.52, lamp);
    }
    // a rail with two pairs on it
    box(-0.52, 1.62, 1.04, 0.014, ink);
    g.fillStyle = night ? '#1b2036' : ink;
    for (const x of [-0.4, -0.17]) {
      g.beginPath();
      for (const [a, b] of [
        [0, 1.6],
        [0.17, 1.6],
        [0.185, 1.3],
        [0.165, 0.86],
        [0.1, 0.86],
        [0.09, 1.25],
        [0.075, 0.86],
        [0.01, 0.86],
        [-0.012, 1.3],
      ] as const)
        g.lineTo(x + a, -b);
      g.fill();
      box(x + 0.05, 1.6, 0.012, 0.05, ink);
      box(x + 0.12, 1.6, 0.012, 0.05, ink);
    }
    // the machine on its table
    g.fillStyle = ink;
    box(-0.52, 0.47, 1.04, 0.2, ink);
    box(-0.02, 0.67, 0.44, 0.035, ink);
    box(0.32, 0.7, 0.075, 0.23, ink);
    box(0.02, 0.86, 0.36, 0.075, ink);
    box(0.02, 0.73, 0.055, 0.16, ink);
    box(0.042, 0.69, 0.01, 0.06, ink);
    for (const [x, y, r] of [
      [0.415, 0.9, 0.055],
      [0.25, 0.975, 0.022],
    ] as const) {
      g.beginPath();
      g.arc(x, -y, r, 0, 7);
      g.fill();
    }
    box(0.245, 0.93, 0.01, 0.1, ink);
    if (!night) {
      // the sky across the glass
      g.fillStyle = 'rgb(170 190 215 / .16)';
      g.beginPath();
      for (const [a, b] of [
        [-0.52, 1.1],
        [0.3, 1.99],
        [0.52, 1.99],
        [0.52, 1.72],
        [-0.3, 0.67],
        [-0.52, 0.67],
      ] as const)
        g.lineTo(a, -b);
      g.fill();
    }
    // iron glazing bars
    for (const x of [-0.52, -0.183, 0.153, 0.49]) box(x, 0.47, 0.03, 1.52, '#1d2129');
    for (const y of [0.47, 0.975, 1.48, 1.96]) box(-0.52, y, 1.04, 0.03, '#1d2129');
    for (const x of [-0.52, -0.183, 0.153, 0.49])
      box(x, 0.47, 0.005, 1.52, night ? '#8a5524' : '#59606c');
    if (!night) soft(-0.56, 1.6, 1.12, 0.43, 0.5);
  }
  return texture(canvas);
}
