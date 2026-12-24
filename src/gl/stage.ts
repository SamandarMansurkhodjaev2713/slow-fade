import { clamp, follow } from '../motion/ease';
import { Loop } from '../motion/loop';
import { painter, World } from './world';

export interface Scenery {
  /** Moves everything by dt and draws. Says whether another frame is needed. */
  tick(dt: number): boolean;
  resize(width: number, height: number): void;
}

/** Metres of cloth in one pixel of a first screen: threads few enough to count, enough of them for letters. */
export const scaleOf = (width: number): number => 0.00043 / clamp(3.1 + width / 240, 4.6, 9.2);

/** The lowest share of the full sharpness. */
const LEAST = 0.58;

/** A canvas with a street in it: size, sharpness and frames, the same for every page. */
export class Stage {
  readonly world: World;
  readonly loop: Loop;
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  width = 0;
  height = 0;
  private best = 1;
  /** Share of the full sharpness along each side: where it is, where it is going, how high it may go. */
  private share = 1;
  private goal = 1;
  private top = 1;
  private slow = 0;
  private frames = 0;
  private quickest = 1;
  private since = 0;
  private spent = 0;
  /** The mean frame before the last loss of sharpness, and how many losses in a row have not helped. */
  private before = 0;
  private vain = 0;
  /** The browser itself shows fewer pictures a second, whatever is drawn. */
  private capped = false;
  private scenery: Scenery | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    renderer = painter(canvas),
  ) {
    this.world = new World(renderer);
    this.loop = new Loop((dt, now) => {
      if (!this.scenery) return false;
      const more = this.scenery.tick(dt);
      this.adapt(dt, now);
      return more;
    });
    // the box is read when it changes, never while a frame is being made
    new ResizeObserver(() => this.fit()).observe(canvas);
  }
  play(scenery: Scenery): void {
    this.scenery = scenery;
    this.fit();
    this.loop.wake();
  }
  /** Nothing is drawn here any more. */
  stop(): void {
    this.scenery = null;
    this.loop.sleep();
  }
  private fit(): void {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    if (!w || !h) return;
    [this.width, this.height] = [w, h];
    this.best = Math.min(
      Math.max(devicePixelRatio, 1.3),
      w < 700 ? 2 : 1.6,
      Math.sqrt(3.4e6 / (w * h)),
    );
    this.world.resize(w, h, this.best);
    this.world.sharpen(this.share);
    this.scenery?.resize(w, h);
    this.loop.wake();
  }
  /** Pixels of the picture in one pixel of the page. */
  get ratio(): number {
    return this.best * this.share;
  }
  /**
   * Sharpness gives way before smoothness does. Late frames are counted over two seconds, and then
   * the share glides to its new value over a second or so: nobody should see it happen. The canvas
   * itself never changes its size.
   */
  private adapt(dt: number, now: number): void {
    this.frames++;
    this.spent += dt;
    this.quickest = Math.min(this.quickest * 1.0004, Math.max(dt, 1 / 165));
    // sixty pictures a second are wanted even of a machine that has never shown them
    const pace = this.capped ? this.quickest : Math.min(this.quickest, 1 / 58);
    if (dt > pace * 1.6) this.slow++;
    // a machine that is late with every other frame is not kept waiting
    const long = now - this.since;
    if (long > 2200 || (long > 700 && this.frames > 16 && this.slow > this.frames * 0.5)) {
      if (this.frames > 20 || long < 2200) this.judge(this.slow / this.frames);
      this.slow = this.frames = this.spent = 0;
      this.since = now;
    }
    if (this.share === this.goal) return;
    this.share =
      Math.abs(this.share - this.goal) < 0.002 ? this.goal : follow(this.share, this.goal, 2.2, dt);
    this.world.sharpen(this.share);
  }
  private judge(late: number): void {
    const mean = this.spent / this.frames;
    if (late < 0.02) this.goal = Math.min(this.top, this.goal * 1.04);
    if (late <= 0.14) return;
    // fewer pixels and not a frame more: something else holds it back, a battery being saved perhaps
    this.vain = this.before && mean > this.before * 0.93 ? this.vain + 1 : 0;
    this.before = mean;
    if (this.vain > 1 && late > 0.8) {
      this.capped = true;
      this.goal = this.top = 1;
      this.before = this.vain = 0;
    } else if (this.goal > LEAST) {
      this.top = Math.max(LEAST, this.goal - 0.04);
      this.goal = Math.max(LEAST, this.goal * (late > 0.5 ? 0.76 : 0.88));
    }
  }
}

/** Lets the page draw a frame between two pieces of work. */
export const breath = (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => setTimeout(done));
  });

/** The next moment when the browser has nothing better to do. */
export const idle = (): Promise<void> =>
  new Promise((done) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => done(), { timeout: 1200 });
    else setTimeout(done, 60);
  });
