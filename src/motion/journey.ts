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
  }
  measure(): void {
    const y = scrollY;
    // a place is reached when its text stands in the middle of the screen
    this.tops = this.places.map((p, i) => {
      if (!i) return 0;
      const r = p.getBoundingClientRect();
      return r.top + y + (r.height - innerHeight) / 2;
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
