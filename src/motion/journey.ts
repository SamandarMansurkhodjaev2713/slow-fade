import { clamp, smooth } from './ease';

/** Where the page is between its marked places: 2.5 is half way from the third place to the fourth. */
export class Journey {
  private tops: number[] = [];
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
    const foot = document.querySelector<HTMLElement>('.foot')?.offsetTop ?? Infinity;
    // a place is reached when its text stands in the middle of the screen
    this.tops = this.places.map((p, i) => {
      if (!i) return 0;
      const r = p.getBoundingClientRect();
      return r.top + y + (r.height - innerHeight) / 2;
    });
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
        // a ticket that lies still leaves before the footer can cut through its lines
        reach:
          style.position === 'fixed'
            ? foot - innerHeight + 110 - (this.tops[i] ?? 0)
            : Math.max(40, (p.offsetHeight - innerHeight) / 2 + 2),
        on: this.texts[i]?.on ?? true,
      };
    });
  }
  /**
   * Words are read standing still and leave before the camera moves on, so they never run over the
   * pair. The two nearest are reported: the wall keeps a clean patch behind them.
   */
  speak(
    at: number,
    y: number,
    clean: (
      slot: 0 | 1,
      share: number,
      box: { left: number; top: number; right: number; bottom: number },
    ) => void,
  ): void {
    let slot: 0 | 1 = 0;
    this.texts.forEach((t, i) => {
      if (!t) return;
      // a line is either there or not: half-seen words are only noise
      const far = Math.abs(at - i);
      const on = far < (t.on ? 0.2 : 0.13) && Math.abs(y - (this.tops[i] ?? 0)) <= t.reach;
      if (on !== t.on) {
        t.on = on;
        t.el.classList.toggle('off', !on);
      }
      const near = clamp(1.8 - far * 4);
      if (!near || slot > 1) return;
      clean(slot, near, t);
      slot = 1;
    });
  }
  index(name: string): number {
    return this.names.indexOf(name);
  }
  /** `hold` is the share of the way spent standing at each end. */
  at(y: number, hold = 0.2): number {
    const { tops } = this;
    const last = tops.length - 1;
    for (let i = 0; i < last; i++) {
      const [a = 0, b = 0] = [tops[i], tops[i + 1]];
      if (y >= b && i < last - 1) continue;
      const f = clamp((y - a) / Math.max(1, b - a));
      return i + smooth(clamp((f - hold) / (1 - 2 * hold)));
    }
    return 0;
  }
  /** The same without easing: for things that answer the hand directly. */
  raw(y: number): number {
    const { tops } = this;
    for (let i = 0; i < tops.length - 1; i++) {
      const [a = 0, b = 0] = [tops[i], tops[i + 1]];
      if (y < b || i === tops.length - 2) return i + clamp((y - a) / Math.max(1, b - a));
    }
    return 0;
  }
}
