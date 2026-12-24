import { onLanguage, words } from '../content';
import { clamp, mix } from '../motion/ease';
import { BY_HEM, CUTS, type Cut } from '../state/cuts';

/** What the hand wants from the leg: 0 is the narrowest cut, 2 the widest. */
export interface Hand {
  /** null: the hand has let go, and the leg goes to the nearest cut. */
  readonly pull: (to: number | null) => void;
}
/** Pixels of the hand from one cut to the next. */
const REACH = 150;

/** One pair, three cuts: a leg is pulled out or in, on the cloth itself or along the measuring tape. */
export class Hem {
  private readonly rule: HTMLInputElement | null;
  private readonly tape: HTMLOutputElement | null;
  private readonly cuts: readonly HTMLElement[];
  private readonly go: HTMLAnchorElement | null;
  private at = 1;
  private now: Cut = 'straight';
  private held = false;

  constructor(
    root: HTMLElement,
    private readonly hand: Hand,
  ) {
    this.rule = root.querySelector('[data-hems]');
    this.tape = root.querySelector('[data-hem]');
    this.cuts = [...root.querySelectorAll<HTMLElement>('[data-cut]')];
    this.go = root.querySelector('.inside .go');
    const { rule } = this;
    rule?.addEventListener('input', () => {
      this.held = true;
      hand.pull(Number(rule.value));
    });
    rule?.addEventListener('change', () => this.let());
    // a key goes to the next cut, not to a hundredth of the way
    rule?.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      hand.pull(clamp(Math.round(this.at) + by, 0, 2));
      this.let();
    });
    const zone = root.querySelector<HTMLElement>('[data-pull]');
    if (zone) this.grip(zone);
    onLanguage(() => this.show(this.at, true));
  }
  private let(): void {
    this.held = false;
    this.hand.pull(null);
  }
  private grip(zone: HTMLElement): void {
    let from = 0;
    let start = 1;
    let side = 1;
    zone.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      zone.setPointerCapture(e.pointerId);
      from = e.clientX;
      start = this.at;
      // either leg can be pulled, and out is always wider
      side = e.clientX < this.middle() ? -1 : 1;
      this.held = true;
      zone.classList.add('held');
    });
    zone.addEventListener('pointermove', (e) => {
      if (!zone.hasPointerCapture(e.pointerId)) return;
      this.hand.pull(start + ((e.clientX - from) * side) / REACH);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      zone.addEventListener(end, () => {
        if (!this.held) return;
        zone.classList.remove('held');
        this.let();
      });
  }
  /** Where the pair stands on the screen, pixels from the left: on a wide one the words have the other half. */
  private middle(): number {
    return innerWidth * (innerWidth / innerHeight < 0.9 ? 0.5 : 0.59);
  }

  /** The leg has come to a new width: the tape reads it, and the ticket belongs to the nearest cut. */
  show(at: number, again = false): void {
    if (at === this.at && !again) return;
    this.at = at;
    const { rule, tape } = this;
    const [i, k] = [clamp(Math.floor(at), 0, 1), clamp(at, 0, 2)];
    const width = (n: number): number => CUTS[BY_HEM[n] ?? 'wide'].hem;
    const text = words().cuts.hem(Math.round(mix(width(i), width(i + 1), k - i)));
    if (tape && tape.value !== text) tape.value = text;
    const name = BY_HEM[Math.round(k)] ?? 'straight';
    if (rule) {
      if (!this.held || document.activeElement !== rule) rule.value = String(k);
      rule.setAttribute('aria-valuetext', `${words().cuts.names[name]}, ${text}`);
    }
    if (name === this.now && !again) return;
    this.now = name;
    for (const cut of this.cuts) cut.classList.toggle('on', cut.dataset['cut'] === name);
    if (this.go && !document.documentElement.classList.contains('owner'))
      this.go.href = `./${name}.html`;
  }
}
