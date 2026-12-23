/** The only frame loop on the page. It stops as soon as nobody asks for another frame. */
export type Tick = (dt: number, now: number) => boolean;

export class Loop {
  private id = 0;
  private last = 0;
  constructor(private readonly tick: Tick) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.sleep();
      else this.wake();
    });
  }
  readonly wake = (): void => {
    if (this.id || document.hidden) return;
    this.last = performance.now();
    this.id = requestAnimationFrame(this.run);
  };
  private readonly run = (now: number): void => {
    this.id = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (this.tick(dt, now)) this.id = requestAnimationFrame(this.run);
  };
  sleep(): void {
    cancelAnimationFrame(this.id);
    this.id = 0;
  }
}
