import { clamp, smooth } from './ease';

/** Where the page is between its marked places: 2.5 is half way from the third place to the fourth. */
export class Journey {
  private tops: number[] = [];
  /** Pixels a place lasts on either side of its middle, for those where the hand has something to do. */
  private stays: number[] = [];
  private high = innerHeight;
  private said = 0;
  /** The page opens in the middle of a place, not on its way there: the words of the others are not seen. */
  private thrown = true;
  private readonly places: HTMLElement[];
  private readonly glass = document.querySelector('[data-glass]');
  readonly names: readonly string[];

  constructor() {
    this.places = [...document.querySelectorAll<HTMLElement>('[data-at]')];
    this.names = this.places.map((p) => p.dataset['at'] ?? '');
    document.documentElement.classList.add('thrown');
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
    /** May they be read now? The clean patch on the wall behind them asks the same. */
    on: boolean;
    /** How much of that patch has been painted: it needs a moment, like the words. */
    painted: number;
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
        on: this.texts[i]?.on ?? true,
        painted: this.texts[i]?.painted ?? 0,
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
    const thrown = at === this.said ? this.thrown : Math.abs(at - this.said) > 0.5;
    if (thrown !== this.thrown) document.documentElement.classList.toggle('thrown', thrown);
    this.thrown = thrown;
    this.said = at;
    // between the last number and the thread the lens is so near that only a line can say what this is
    const deep = this.index('why') - at;
    this.glass?.classList.toggle('on', deep > 0.2 && deep < 0.8);
    this.texts.forEach((t, i) => {
      if (!t) return;
      // a line is either there or not: half-seen words are only noise
      const on = Math.abs(at - i) < 0.16;
      if (on === t.on) return;
      t.on = on;
      t.el.classList.toggle('off', !on);
    });
  }
  /**
   * The wall keeps a clean patch behind the words that are being read, and behind no others. Says
   * whether some patch is still wet.
   */
  patches(
    dt: number,
    clean: (
      slot: 0 | 1,
      share: number,
      box: { left: number; top: number; right: number; bottom: number },
    ) => void,
  ): boolean {
    let slot: 0 | 1 | 2 = 0;
    let wet = false;
    const { thrown } = this;
    for (const t of this.texts) {
      if (!t) continue;
      const to = t.on ? 1 : 0;
      const next = t.painted + Math.sign(to - t.painted) * (dt / 0.2);
      t.painted = thrown || Math.abs(to - t.painted) <= dt / 0.2 ? to : next;
      wet ||= t.painted !== to;
      if (!t.painted || slot === 2) continue;
      clean(slot, smooth(t.painted), t);
      slot = slot ? 2 : 1;
    }
    return wet;
  }
  index(name: string): number {
    return this.names.indexOf(name);
  }
  /** Goes to a place, or to a share of it, 0 to 1, as `through` counts them. */
  go(name: string, share = 0.5, beside = 0.2): void {
    const i = this.index(name);
    if (i < 0) return;
    const stay = (this.stays[i] ?? 0) + this.high * beside;
    scrollTo({ top: (this.tops[i] ?? 0) + (share - 0.5) * 2 * stay, behavior: 'instant' });
  }
  /** How much of a place has gone by, 0 to 1. `beside`: screens on either side that belong to it. */
  through(name: string, y: number, beside = 0.2): number {
    const i = this.index(name);
    const stay = (this.stays[i] ?? 0) + this.high * beside;
    return clamp((y - (this.tops[i] ?? 0)) / (2 * stay) + 0.5);
  }
  /** `hold`: the share of the way spent standing at each end. */
  at(y: number): number {
    const { tops, stays } = this;
    const last = tops.length - 1;
    for (let i = 0; i < last; i++) {
      const a = (tops[i] ?? 0) + (stays[i] ?? 0);
      const b = (tops[i + 1] ?? 0) - (stays[i + 1] ?? 0);
      if (y >= b && i < last - 1) continue;
      // out of the cloth it goes in one pull: half-way there is nothing to look at
      const hold = i ? 0.26 : 0.36;
      const f = clamp((y - a) / Math.max(1, b - a));
      return i + smooth(clamp((f - hold) / (1 - 2 * hold)));
    }
    return 0;
  }
}
