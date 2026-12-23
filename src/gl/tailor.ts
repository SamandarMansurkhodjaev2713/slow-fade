import type { Walk } from './walk';

/** What a sewn part is made of. The numbers are read by the shader. */
export const STUFF = { denim: 0, thread: 1, copper: 2, leather: 3, turned: 4, dark: 5 } as const;
type Stuff = (typeof STUFF)[keyof typeof STUFF];

/** A place on the cloth: side (1 is the wearer's left), column from the front centre, metres down from the waist. */
export type Spot = readonly [side: 0 | 1, column: number, down: number];

const FLOATS = 14;

/**
 * Sews parts onto the cloth. Every vertex remembers which square of the walk it sits on and how far
 * above it, so pockets, loops and rivets ride the folds instead of floating near them.
 */
export class Tailor {
  private readonly data: number[] = [];
  private readonly faces: number[] = [];
  private readonly stitches: number[] = [];
  constructor(private readonly walk: Walk) {}

  row(down: number): number {
    const h = this.walk.rowHeights;
    const last = h.length - 1;
    let i = 0;
    while (i < last - 1 && (h[i + 1] ?? 0) <= down) i++;
    return i + (down - (h[i] ?? 0)) / ((h[i + 1] ?? 1) - (h[i] ?? 0));
  }
  /** Metres of cloth in one column at this height. */
  pitch(down: number): number {
    const { walk } = this;
    const r = Math.max(0, Math.min(walk.rowHeights.length - 1, Math.round(this.row(down))));
    const seat = walk.seat.cols * walk.seat.rows;
    const at =
      r < walk.seat.rows ? r * walk.seat.cols : seat + (r - walk.seat.rows + 1) * walk.leg.cols;
    return walk.cloth[at * 4 + 2] ?? 0.008;
  }
  /** Square of the grid under a spot: first corner, points in a row, and the place inside it. */
  private cell([side, column, down]: Spot): readonly [number, number, number, number] {
    const { seat, leg, count } = this.walk;
    const base = (side * count) / 2;
    const row = this.row(down);
    if (row < seat.rows - 1) {
      const r = Math.max(0, Math.floor(row));
      const c = Math.max(0, Math.min(seat.cols - 2, Math.floor(column)));
      return [base + r * seat.cols + c, seat.cols, column - c, row - r];
    }
    const shift = (leg.cols - seat.cols) / 2;
    const around = leg.cols - 1;
    const x = (((column + shift) % around) + around) % around;
    const y = row - seat.rows + 1;
    const r = Math.max(0, Math.min(leg.rows - 2, Math.floor(y)));
    const c = Math.min(around - 1, Math.floor(x));
    return [base + seat.cols * seat.rows + r * leg.cols + c, leg.cols, x - c, y - r];
  }
  vertex(
    spot: Spot,
    offset: readonly [number, number, number],
    normal: readonly [number, number, number],
    cloth: readonly [number, number],
    stuff: Stuff,
    tone = 1,
  ): number {
    this.data.push(...this.cell(spot), ...offset, ...normal, ...cloth, stuff, tone);
    return this.data.length / FLOATS - 1;
  }
  private quad(a: number, b: number, c: number, d: number): void {
    this.faces.push(a, b, c, a, c, d);
  }
  /** Walks a line in steps of equal length and calls back with each spot, its direction and the metres so far. */
  private trace(
    line: readonly Spot[],
    step: number,
    visit: (spot: Spot, along: readonly [number, number], at: number) => void,
  ): void {
    let left = 0;
    let gone = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      if (!a || !b) continue;
      const pitch = this.pitch((a[2] + b[2]) / 2);
      const [dx, dy] = [(b[1] - a[1]) * pitch, b[2] - a[2]];
      const length = Math.hypot(dx, dy);
      let d = left;
      for (; d <= length; d += step) {
        const t = d / length;
        visit(
          [a[0], a[1] + (b[1] - a[1]) * t, a[2] + dy * t],
          [dx / length, dy / length],
          gone + d,
        );
      }
      left = d - length;
      gone += length;
    }
  }
  /** Moves a line sideways across the cloth. */
  offset(line: readonly Spot[], by: number): Spot[] {
    return line.map((p, i) => {
      const a = line[Math.max(0, i - 1)] ?? p;
      const b = line[Math.min(line.length - 1, i + 1)] ?? p;
      const pitch = this.pitch(p[2]);
      const [dx, dy] = [(b[1] - a[1]) * pitch, b[2] - a[2]];
      const l = Math.hypot(dx, dy) || 1;
      return [p[0], p[1] - (dy / l) * (by / pitch), p[2] + (dx / l) * by];
    });
  }

  /** Eight stitches an inch of thick orange thread. */
  stitch(line: readonly Spot[], step = 0.0032): void {
    this.trace(line, step, (spot, [dx, dy]) => {
      const jitter = Math.sin(this.stitches.length * 12.9898) * 0.06;
      this.stitches.push(...this.cell(spot), Math.atan2(-dy, dx) + jitter, step * 0.4);
    });
  }
  /** A strip of cloth folded and laid on top: seams, hems, bands. */
  ribbon(
    line: readonly Spot[],
    width: number,
    height: number,
    stuff: Stuff = STUFF.denim,
    tone = 1,
  ): void {
    const edge = Math.min(0.0009, width / 4);
    const profile = [
      [-width / 2, 0, -0.9, 0.3],
      [-width / 2 + edge * 0.4, height * 0.75, -0.6, 0.8],
      [-width / 2 + edge * 2, height, 0, 1],
      [width / 2 - edge * 2, height, 0, 1],
      [width / 2 - edge * 0.4, height * 0.75, 0.6, 0.8],
      [width / 2, 0, 0.9, 0.3],
    ] as const;
    let before: number[] | null = null;
    this.trace(line, 0.006, ([side, column, down], [dx, dy], at) => {
      const pitch = this.pitch(down);
      const ring = profile.map(([x, h, nx, nz]) =>
        this.vertex(
          [side, column - (dy * x) / pitch, down + dx * x],
          [0, 0, h],
          [-dy * nx, -dx * nx, nz],
          [x, at],
          stuff,
          tone,
        ),
      );
      if (before)
        for (let i = 0; i < ring.length - 1; i++)
          this.quad(before[i] ?? 0, before[i + 1] ?? 0, ring[i + 1] ?? 0, ring[i] ?? 0);
      before = ring;
    });
  }
  /** A piece of cloth with thickness. `shape` maps the unit square to a spot. */
  piece(
    columns: number,
    rows: number,
    height: (s: number, t: number) => number,
    shape: (s: number, t: number) => Spot,
    cloth: (s: number, t: number) => readonly [number, number],
    stuff: Stuff,
    closed = false,
  ): void {
    const grid: number[][] = [];
    for (let j = -1; j <= rows + 1; j++) {
      const line: number[] = [];
      for (let i = closed ? 0 : -1; i <= columns + (closed ? 0 : 1); i++) {
        const [s, t] = [Math.min(1, Math.max(0, i / columns)), Math.min(1, Math.max(0, j / rows))];
        const skirt = i < 0 || j < 0 || i > columns || j > rows;
        const n: [number, number, number] = [
          i <= 0 && !closed ? -0.6 : i >= columns && !closed ? 0.6 : 0,
          j <= 0 ? 0.6 : j >= rows ? -0.6 : 0,
          1,
        ];
        line.push(
          this.vertex(
            shape(s, t),
            [0, 0, skirt ? 0 : height(s, t)],
            n,
            cloth(s, t),
            stuff,
            skirt ? 0.5 : 1,
          ),
        );
      }
      grid.push(line);
    }
    for (let j = 0; j < grid.length - 1; j++)
      for (let i = 0; i < (grid[j]?.length ?? 0) - 1; i++)
        this.quad(
          grid[j]?.[i] ?? 0,
          grid[j]?.[i + 1] ?? 0,
          grid[j + 1]?.[i + 1] ?? 0,
          grid[j + 1]?.[i] ?? 0,
        );
  }
  /** Something turned on a lathe and pressed into the cloth: it stays stiff while the cloth moves. */
  stud(
    spot: Spot,
    profile: readonly (readonly [radius: number, height: number])[],
    stuff: Stuff,
    sides = 20,
  ): void {
    const rings = profile.map(([r, h], i) => {
      const [r0, h0] = profile[Math.max(0, i - 1)] ?? [r, h];
      const [r1, h1] = profile[Math.min(profile.length - 1, i + 1)] ?? [r, h];
      const l = Math.hypot(r1 - r0, h1 - h0) || 1;
      const [out, up] = [(h0 - h1) / l, (r1 - r0) / l];
      const flip = up < 0 || (up === 0 && out < 0) ? -1 : 1;
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        return this.vertex(
          spot,
          [c * r, s * r, h],
          [c * out * flip, s * out * flip, Math.abs(up)],
          [c * r, s * r],
          stuff,
        );
      });
    });
    for (let i = 0; i < rings.length - 1; i++)
      for (let k = 0; k < sides; k++)
        this.quad(
          rings[i]?.[k] ?? 0,
          rings[i]?.[k + 1] ?? 0,
          rings[i + 1]?.[k + 1] ?? 0,
          rings[i + 1]?.[k] ?? 0,
        );
  }

  parts(): { readonly data: Float32Array; readonly index: Uint32Array; readonly floats: number } {
    return {
      data: new Float32Array(this.data),
      index: new Uint32Array(this.faces),
      floats: FLOATS,
    };
  }
  seams(): Float32Array {
    return new Float32Array(this.stitches);
  }
}

const RIVET = [
  [0.0047, 0],
  [0.0047, 0.0007],
  [0.0042, 0.0013],
  [0.003, 0.0014],
  [0.0026, 0.0011],
  [0.002, 0.0012],
  [0.0014, 0.0022],
  [0, 0.0025],
] as const;
const BUTTON = [
  [0.006, 0.0015],
  [0.0086, 0.003],
  [0.0088, 0.004],
  [0.008, 0.005],
  [0.0068, 0.0049],
  [0.0062, 0.0042],
  [0.003, 0.0042],
  [0.0024, 0.005],
  [0, 0.0053],
] as const;

/** Everything a pair of five-pocket jeans needs, in the order a machinist adds it. */
export function sew(walk: Walk): Tailor {
  const t = new Tailor(walk);
  const last = walk.rowHeights[walk.rowHeights.length - 1] ?? 0.985;
  const sides = [0, 1] as const;
  const line = (n: number, f: (s: number) => Spot): Spot[] =>
    Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const double = (path: readonly Spot[], gap: number): void => {
    t.stitch(t.offset(path, -gap / 2));
    t.stitch(t.offset(path, gap / 2));
  };

  for (const side of sides) {
    // legs first: a flat-felled inseam, and an outseam that is only pressed open
    const inseam = line(40, (s) => [side, -8, 0.262 + s * (last - 0.262 - 0.002)]);
    t.ribbon(inseam, 0.011, 0.0014);
    double(inseam, 0.0066);
    t.ribbon(
      line(40, (s) => [side, 30, 0.112 + s * (last - 0.112 - 0.036)]),
      0.0032,
      0.001,
    );

    // front pockets
    const mouth = line(18, (s) => [
      side,
      11.5 + 18 * Math.sin((s * Math.PI) / 2),
      0.04 + 0.078 * (1 - Math.cos((s * Math.PI) / 2)),
    ]);
    t.ribbon(t.offset(mouth, 0.0052), 0.0125, 0.0022);
    t.stitch(t.offset(mouth, 0.0026));
    t.stitch(t.offset(mouth, 0.0088));
    t.stud([side, 12.6, 0.0475], RIVET, STUFF.copper);
    t.stud([side, 28.4, 0.1235], RIVET, STUFF.copper);

    // yoke, seat seam, back pocket
    const yoke = line(16, (s) => [side, 30 + 30 * s, 0.076 + 0.046 * s ** 1.2]);
    t.ribbon(yoke, 0.0105, 0.0015);
    double(yoke, 0.0064);
    const [w, h, top, middle] = [0.152, 0.162, 0.139, 45.5];
    const pitch = t.pitch(0.2);
    const pocket = (x: number, y: number): Spot => {
      const lean = (y - 0.5) * 0.01;
      return [
        side,
        middle - (x * w * (1 - 0.1 * y) + lean) / pitch,
        top + y * h - y * 0.03 * Math.abs(x) * 2 + x * 0.008,
      ];
    };
    t.piece(
      16,
      16,
      (_, y) => (y < 0.09 ? 0.0034 : 0.0024),
      (x, y) => pocket(x - 0.5, y),
      (x, y) => [(x - 0.5) * w, -y * h],
      STUFF.denim,
    );
    const inset = 0.5 - 0.0045 / w;
    const outline = [
      ...line(14, (s) => pocket(-inset, 0.012 + s * 0.955)),
      ...line(6, (s) => pocket(-inset + s * inset, 0.968)),
      ...line(6, (s) => pocket(s * inset, 0.968)),
      ...line(14, (s) => pocket(inset, 0.967 - s * 0.955)),
    ];
    t.stitch(outline);
    const inner = 0.5 - 0.0112 / w;
    t.stitch([
      ...line(14, (s) => pocket(-inner, 0.012 + s * 0.915)),
      ...line(6, (s) => pocket(-inner + s * inner, 0.928)),
      ...line(6, (s) => pocket(s * inner, 0.928)),
      ...line(14, (s) => pocket(inner, 0.927 - s * 0.915)),
    ]);
    t.stitch(line(10, (s) => pocket((s - 0.5) * 0.94, 0.072)));
    // the house mark: one slow wave, falling to the outside like a fade
    for (const gap of [0, 0.036])
      t.stitch(
        line(26, (s) =>
          pocket((s - 0.5) * 0.93, 0.4 + gap + 0.16 * Math.sin(s * Math.PI * 0.92) ** 2 - 0.1 * s),
        ),
      );
    for (const x of [-inset + 0.012, inset - 0.012])
      t.stitch(
        line(2, (s) => pocket(x, 0.012 + s * 0.05)),
        0.0012,
      );

    // turn-up: the inside of the cloth, with the two edges the loom closed
    const depth = 0.04;
    const girth = t.pitch(last) * 76;
    const steps = [
      [-depth, 0.0006],
      [-depth + 0.0008, 0.0036],
      [-depth * 0.5, 0.0042],
      [0.0006, 0.0038],
      [0.0032, 0.0014],
      [0.001, -0.0016],
      [-0.012, -0.002],
    ] as const;
    t.piece(
      76,
      steps.length - 1,
      (_, y) => steps[Math.round(y * (steps.length - 1))]?.[1] ?? 0,
      (x, y) => [side, x * 76 - 8, last + (steps[Math.round(y * (steps.length - 1))]?.[0] ?? 0)],
      (x, y) => [(x - 0.5) * girth, -(steps[Math.round(y * (steps.length - 1))]?.[0] ?? 0)],
      STUFF.turned,
      true,
    );

    // waistband: cut across the cloth, so its twill runs the other way
    const band = line(60, (s) => [side, s * 60, 0.0195]);
    t.ribbon(band, 0.0405, 0.0026);
    t.stitch(line(60, (s) => [side, s * 60, 0.0028]));
    t.stitch(line(60, (s) => [side, s * 60, 0.0368]));
  }
  // seat seam once, and a fly on the wearer's left
  const seat = line(14, (s) => [1, 59.9, 0.119 + s * 0.112]);
  t.ribbon(seat, 0.0105, 0.0015);
  double(seat, 0.0064);
  const front = line(14, (s) => [1, 0.15, 0.039 + s * 0.19]);
  t.ribbon(front, 0.005, 0.0021);
  t.stitch(line(8, (s) => [1, 0.75, 0.165 + s * 0.064]));
  const fly = (inset: number): Spot[] => [
    ...line(10, (s): Spot => [1, 4.7 - inset, 0.04 + s * 0.085]),
    ...line(10, (s): Spot => [
      1,
      (4.7 - inset) * Math.cos((s * Math.PI) / 2) + 0.35,
      0.125 + (0.044 - inset * 0.007) * Math.sin((s * Math.PI) / 2),
    ]),
  ];
  t.stitch(fly(0));
  t.stitch(fly(0.75));
  // coin pocket on the wearer's right
  t.ribbon(
    line(8, (s) => [0, 16.2 + s * 12, 0.0655 + s * 0.004]),
    0.006,
    0.0014,
  );
  t.stitch(line(8, (s) => [0, 16.4 + s * 12, 0.0675 + s * 0.004]));

  for (const [side, column] of [
    [1, 13.2],
    [0, 13.2],
    [1, 30.5],
    [0, 30.5],
    [1, 59.4],
  ] as const) {
    const wide = 0.0125 / t.pitch(0.02);
    const arch = (y: number): number =>
      0.0034 + 0.0032 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - 0.08) / 0.84)));
    t.piece(
      3,
      12,
      (_, y) => arch(y),
      (x, y) => [side, column + (x - 0.5) * wide, -0.0015 + y * 0.055],
      (x, y) => [(x - 0.5) * 0.0125, -y * 0.055],
      STUFF.denim,
    );
  }
  // leather, stitched on the right at the back
  const [from, to] = [44.5, 55];
  t.piece(
    10,
    6,
    () => 0.0042,
    (x, y) => [0, from + x * (to - from), 0.0015 + y * 0.05],
    (x, y) => [x, y],
    STUFF.leather,
  );
  const [x0, x1, y0, y1] = [from + 0.35, to - 0.35, 0.0045, 0.0485];
  for (const [a, b] of [
    [x0, y0, x1, y0],
    [x1, y0, x1, y1],
    [x1, y1, x0, y1],
    [x0, y1, x0, y0],
  ].map(([a = 0, b = 0, c = 0, d = 0]): [Spot, Spot] => [
    [0, a, b],
    [0, c, d],
  ]))
    t.stitch([a, b]);
  t.stud([1, 0.9, 0.0195], BUTTON, STUFF.copper, 28);
  return t;
}
