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
    this.quickest = Math.min(this.quickest * 1.0004, Math.max(dt, 1 / 165));
    if (dt > this.quickest * 1.6) this.slow++;
    if (now - this.since > 2200) {
      const late = this.slow / this.frames;
      if (this.frames > 20) {
        if (late > 0.14 && this.goal > 0.7) {
          this.top = Math.max(0.7, this.goal - 0.04);
          this.goal = Math.max(0.68, this.goal * 0.88);
        } else if (late < 0.02) this.goal = Math.min(this.top, this.goal * 1.04);
      }
      this.slow = this.frames = 0;
      this.since = now;
    }
    if (this.share === this.goal) return;
    this.share =
      Math.abs(this.share - this.goal) < 0.002 ? this.goal : follow(this.share, this.goal, 2.2, dt);
    this.world.sharpen(this.share);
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
