import { CanvasTexture, LinearFilter, NoColorSpace } from 'three';
import { follow } from '../motion/ease';
import { Bench } from './bench';
import { scaleOf, type Scenery, Stage } from './stage';

/** Half the height of the picture in metres, at the same count of threads as the first screen. */
const halfOf = (w: number, h: number): number => h * scaleOf(w) * 0.5;

/** Threads laid lengthwise before any goes across. */
const WARP = 6;

abstract class Table implements Scenery {
  protected readonly stage: Stage;
  protected readonly bench: Bench;
  constructor(canvas: HTMLCanvasElement, fibres?: number) {
    this.stage = new Stage(canvas);
    this.bench = new Bench(this.stage.world, fibres);
    const u = this.stage.world.uniforms;
    u.uSun.value.set(-0.62, 0.52, 0.62).normalize();
    u.uShade.value = 0;
  }
  protected async open(): Promise<void> {
    const { world } = this.stage;
    await Promise.all([world.compile(this.bench.scene, this.bench.camera), world.ready]);
    if (document.documentElement.classList.contains('flat')) return;
    world.warm(this.bench.scene, this.bench.camera);
    this.stage.play(this);
    document.documentElement.classList.add('live', 'ready');
  }
  abstract tick(dt: number): boolean;
  resize(w: number, h: number): void {
    this.bench.resize(w, h);
    this.bench.frame(halfOf(w, h));
  }
  protected draw(): void {
    this.bench.draw();
  }
}

/** One thread over its own cloth. It gets darker from the outside in, one dip after another. */
export class Mill extends Table {
  private dips = 12;
  private shown = 0;
  private drift = 0;
  constructor(canvas: HTMLCanvasElement) {
    super(canvas, innerWidth < 700 ? 520 : 900);
    this.bench.yarn.visible = true;
    this.bench.uniforms.uQuiet.value = 0.42;
    void this.open();
  }
  dip(n: number): void {
    this.dips = n;
    this.stage.loop.wake();
  }
  tick(dt: number): boolean {
    const { calm, width, height } = this.stage;
    const b = this.bench.uniforms;
    this.shown = calm ? this.dips : follow(this.shown, this.dips, 3.2, dt);
    this.drift += calm ? 0 : dt * 0.22;
    b.uDips.value = this.shown;
    b.uYarn.value.set(0.55 + Math.sin(this.drift) * 0.02, this.drift, 0.55);
    const tall = width / height < 0.9;
    this.bench.hang(
      tall ? 0.1 : 0.44,
      tall ? 0.46 : 0.02,
      tall ? 0.36 : 0.66,
      -0.2,
      tall ? -0.42 : -0.6,
      this.drift * 0.16,
    );
    this.draw();
    return !calm && scrollY < height;
  }
}

/** The missing page: a worn-through place that is darned by going back and forth across it. */
export class Hole extends Table {
  static readonly NEED = 15;
  private readonly canvas = document.createElement('canvas');
  private readonly map: CanvasTexture;
  private rows = 0;
  private side = 0;
  constructor(
    canvas: HTMLCanvasElement,
    private readonly laid: (done: boolean) => void,
  ) {
    super(canvas, 1);
    [this.canvas.width, this.canvas.height] = [512, 375];
    this.map = new CanvasTexture(this.canvas);
    this.map.colorSpace = NoColorSpace;
    this.map.minFilter = LinearFilter;
    this.map.generateMipmaps = false;
    this.bench.uniforms.uDarn.value = this.map;
    this.bench.uniforms.uHole.value = 1;
    void this.open();
  }
  /** Screen position in halves from the middle; a thread is laid each time the hand gets across. */
  cross(x: number, y: number): void {
    if (Math.abs(y) > 0.7) return;
    const side = x > 0.16 ? 1 : x < -0.16 ? -1 : 0;
    if (!side || side === this.side) return;
    if (this.side) this.lay();
    this.side = side;
  }
  /** First the long threads, then the ones that go over and under them. */
  lay(): void {
    const g = this.canvas.getContext('2d');
    if (!g || this.rows >= Hole.NEED) return;
    const { width: w, height: h } = this.canvas;
    const wobble = (n: number): number => Math.sin(n * 12.9 + this.rows * 4.1) * 2.2;
    g.lineCap = 'round';
    // a doubled thread: one pass of the needle there, one back
    for (const twin of [0, 1]) {
      if (this.rows < WARP) {
        const x = w * (0.2 + ((this.rows + twin * 0.5) / (WARP - 0.5)) * 0.6);
        for (let i = 0; i < 12; i++)
          this.stitch(
            g,
            x + wobble(i),
            h * (0.08 + i * 0.07),
            x + wobble(i + 1),
            h * (0.15 + i * 0.07),
          );
        continue;
      }
      const n = (this.rows - WARP) * 2 + twin;
      const y = h * (0.13 + (n / (2 * (Hole.NEED - WARP) - 1)) * 0.74);
      const x = (k: number): number => w * (0.1 + (k / 60) * 0.8);
      const gap = (0.3 / (WARP - 0.5) / 0.8) * 60;
      for (let i = 1; i <= 60; i++) {
        // over one thread of the first set, under the next, the other way round in the next row
        const post = Math.round((i - 7.5) / gap);
        const inside = i > 6 && i < 54;
        if (!inside || (post + n) % 2 === 0)
          this.stitch(g, x(i - 1), y + wobble(i - 1) * 0.5, x(i), y + wobble(i) * 0.5);
      }
    }
    this.rows++;
    this.map.needsUpdate = true;
    this.laid(this.rows >= Hole.NEED);
    this.stage.loop.wake();
  }
  private stitch(
    g: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): void {
    for (const [width, colour] of [
      [12, 'rgb(0 0 0 / 0.16)'],
      [8, 'rgb(92 92 92)'],
      [5, 'rgb(170 170 170)'],
      [2, 'rgb(235 235 235)'],
    ] as const) {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
  }
  override resize(w: number, h: number): void {
    super.resize(w, h);
    this.bench.frame(Math.min(halfOf(w, h), 0.034));
  }
  tick(): boolean {
    this.draw();
    return false;
  }
}
