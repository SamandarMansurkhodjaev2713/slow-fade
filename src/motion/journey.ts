import { clamp, smooth } from './ease';

/** Where the page is between its marked places: 2.5 is half way from the third place to the fourth. */
export class Journey {
  private tops: number[] = [];
  /** Pixels a place lasts on either side of its middle, for those where the hand has something to do. */
  private stays: number[] = [];
  private high = innerHeight;
  private said = 0;
  private readonly places: HTMLElement[];
  readonly names: readonly string[];

  constructor() {
    this.places = [...document.querySelectorAll<HTMLElement>('[data-at]')];
    this.names = this.places.map((p) => p.dataset['at'] ?? '');
    this.measure();
    // a ticket may be reached with Tab while the camera is elsewhere: the page goes to its place
    document.addEventListener('focusin', (e) => {
      const i = this.texts.findIndex(
        (t) => t && e.target instanceof Node && t.el.contains(e.target),
      );
      if (i >= 0 && !this.texts[i]?.on) scrollTo({ top: this.tops[i] ?? 0, behavior: 'instant' });
    });
  }
  /** Where the words of each place stand on the screen, pixels. They do not move while they can be read. */
  private texts: ({
    el: HTMLElement;
    left: number;
    top: number;
    right: number;
    bottom: number;
    on: boolean;
    /** How far the page may be from the place while the words still stand still. */
    reach: number;
  } | null)[] = [];
  measure(): void {
    const y = scrollY;
    this.high = innerHeight;
    // a place is reached when its text stands in the middle of the screen
    this.tops = this.places.map((p, i) => {
      if (!i) return 0;
      const r = p.getBoundingClientRect();
      return r.top + y + (r.height - innerHeight) / 2;
    });
    this.stays = this.places.map((p) =>
      p.dataset['stay'] === undefined ? 0 : Math.max(0, (p.offsetHeight - innerHeight * 1.7) / 2),
    );
    this.texts = this.places.map((p, i) => {
      const el = p.querySelector<HTMLElement>('.words');
      if (!el) return null;
      const style = getComputedStyle(el);
      const { offsetHeight: height, offsetWidth: width } = el;
      const left =
        p.getBoundingClientRect().left + el.offsetLeft - (el.offsetParent === p ? 0 : p.offsetLeft);
      const top =
        style.top === 'auto'
          ? innerHeight - height - parseFloat(style.bottom)
          : parseFloat(style.top) - (style.transform === 'none' ? 0 : height / 2);
      return {
        el,
        left,
        top,
        right: left + width,
        bottom: top + height,
        // a ticket that lies still leaves before the next thing can cut through its lines; the last one
        // goes up with the page, over a picture that has come to rest
        reach:
          i === this.places.length - 1 || style.position === 'fixed'
            ? Infinity
            : Math.max(40, (p.offsetHeight - innerHeight) / 2 + 2),
        on: this.texts[i]?.on ?? true,
      };
    });
  }
  /**
   * Words are read standing still and leave before the camera moves on, so they never run over the
   * pair. They go by the page alone: however fast it is thrown, and whatever the camera is still busy
   * with, the words of the place where it stops are there.
   */
  speak(y: number): void {
    const at = this.at(y);
    // after a throw they are simply there: no time is spent on coming in
    if (Math.abs(at - this.said) > 0.5) document.documentElement.classList.add('thrown');
    else if (at !== this.said) document.documentElement.classList.remove('thrown');
    this.said = at;
    this.texts.forEach((t, i) => {
      if (!t) return;
      // a line is either there or not: half-seen words are only noise
      const on =
        Math.abs(at - i) < (t.on ? 0.2 : 0.13) && Math.abs(y - (this.tops[i] ?? 0)) <= t.reach;
      if (on === t.on) return;
      t.on = on;
      t.el.classList.toggle('off', !on);
    });
  }
  /** The two nearest places of words, as the camera stands now: the wall keeps a clean patch behind them. */
  patches(
    at: number,
    clean: (
      slot: 0 | 1,
      share: number,
      box: { left: number; top: number; right: number; bottom: number },
    ) => void,
  ): void {
    let slot: 0 | 1 = 0;
    this.texts.forEach((t, i) => {
      const near = clamp(1.75 - Math.abs(at - i) * 5.5);
      if (!t || !near || slot > 1) return;
      clean(slot, near, t);
      slot = 1;
    });
  }
  index(name: string): number {
    return this.names.indexOf(name);
  }
  /** How much of a place has gone by, 0 to 1. */
  through(name: string, y: number): number {
    const i = this.index(name);
    const stay = (this.stays[i] ?? 0) + this.high * 0.2;
    return clamp((y - (this.tops[i] ?? 0)) / (2 * stay) + 0.5);
  }
  /** `hold` is the share of the way spent standing at each end. */
  at(y: number, hold = 0.2): number {
    const { tops, stays } = this;
    const last = tops.length - 1;
    for (let i = 0; i < last; i++) {
      const a = (tops[i] ?? 0) + (stays[i] ?? 0);
      const b = (tops[i + 1] ?? 0) - (stays[i + 1] ?? 0);
      if (y >= b && i < last - 1) continue;
      const f = clamp((y - a) / Math.max(1, b - a));
      return i + smooth(clamp((f - hold) / (1 - 2 * hold)));
    }
    return 0;
  }
}
