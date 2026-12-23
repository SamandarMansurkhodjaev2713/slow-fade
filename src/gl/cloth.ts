import { CanvasTexture, LinearFilter, NoColorSpace } from 'three';
import { follow } from '../motion/ease';
import { Bench } from './bench';
import { scaleOf, type Scenery, Stage } from './stage';

/** Half the height of the picture in metres, at the same count of threads as the first screen. */
const halfOf = (w: number, h: number): number => h * scaleOf(w) * 0.5;

abstract class Table implements Scenery {
  protected readonly stage: Stage;
  protected readonly bench: Bench;
  constructor(canvas: HTMLCanvasElement, fibres?: number) {
    this.stage = new Stage(canvas);
    this.bench = new Bench(this.stage.world, fibres);
    const u = this.stage.world.uniforms;
    u.uSun.value.set(-0.62, 0.52, 0.62).normalize();
    u.uShade.value = 0;
    this.bench.uniforms.uView.value.z = 9;
  }
  protected async open(): Promise<void> {
    const { world } = this.stage;
    await world.renderer.compileAsync(this.bench.scene, this.bench.camera);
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
  static readonly NEED = 13;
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
    const wobble = (n: number): number => Math.sin(n * 12.9 + this.rows * 4.1) * 3;
    g.lineCap = 'round';
    if (this.rows < 5) {
      const x = w * (0.26 + (this.rows / 4) * 0.48);
      for (let i = 0; i < 8; i++)
        this.stitch(
          g,
          x + wobble(i),
          h * (0.1 + i * 0.1),
          x + wobble(i + 1),
          h * (0.2 + i * 0.1),
          13,
        );
    } else {
      const n = this.rows - 5;
      const y = h * (0.17 + (n / 7) * 0.66);
      for (let i = 1; i < 23; i++) {
        const over = (Math.floor((i + 1) / 2.4) + n) % 2 === 0 || i < 3 || i > 19;
        const x = (k: number): number => w * (0.12 + (k / 22) * 0.76);
        if (over) this.stitch(g, x(i - 1), y + wobble(i - 1) * 0.7, x(i), y + wobble(i) * 0.7, 15);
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
    wide: number,
  ): void {
    for (const [width, colour] of [
      [wide + 7, 'rgb(0 0 0 / 0.25)'],
      [wide, 'rgb(150 150 150)'],
      [wide * 0.45, 'rgb(255 255 255)'],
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
