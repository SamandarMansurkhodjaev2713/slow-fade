import { clamp } from '../motion/ease';

/** Time to rip the seam open and to sew it shut again, seconds. */
const RIP = 0.62;
const SEW = 0.42;
const STEP = 15;

/** The wrong side of the cloth: three white threads out of four, the blue only looks through. */
function lining(): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 24;
  const g = tile.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ccd4e0';
  g.fillRect(0, 0, 24, 24);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const blue = (x + y) % 4 === 0;
      g.fillStyle = blue ? '#8296b8' : (x + y) % 4 === 2 ? '#dde3ec' : '#d4dbe6';
      g.fillRect(x * 3, y * 3, 3, 2.3);
    }
  return g.createPattern(tile, 'repeat');
}

/**
 * The menu is behind a seam. Stitches give way one after another from the button down, the cloth
 * parts under its own tension, and the red thread of the selvedge shows on both edges.
 */
export class Seam {
  private readonly dialog = document.querySelector<HTMLDialogElement>('dialog.seam');
  private readonly button = document.querySelector<HTMLButtonElement>('[data-menu]');
  private readonly canvas = document.querySelector<HTMLCanvasElement>('.rip');
  private readonly lining = document.querySelector<HTMLElement>('.lining');
  private readonly labels = [...document.querySelectorAll<HTMLElement>('.lining [data-tag]')];
  private readonly pattern = lining();
  private open = false;
  /** Where a link of the menu has led on this very page: that is where the focus goes. */
  private led: HTMLElement | null = null;
  /** Only whoever opened it from the keyboard needs to be shown where the focus has gone. */
  private byKey = false;
  private at = 0;
  private last = 0;
  private frame = 0;
  private size = { w: 0, h: 0, x: 0, ratio: 1 };
  private tops: number[] = [];
  onStitch: (popped: boolean) => void = () => undefined;

  constructor() {
    const { dialog, button } = this;
    if (!dialog || !button) return;
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (e) => {
      this.byKey = e.detail === 0;
      this.set(true);
    });
    dialog.querySelector('[data-close]')?.addEventListener('click', () => this.set(false));
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.set(false);
    });
    dialog.addEventListener('click', (e) => {
      const link = e.target instanceof Element ? e.target.closest('nav a') : null;
      if (link instanceof HTMLAnchorElement && link.hash && link.pathname === location.pathname) {
        this.led = document.getElementById(link.hash.slice(1));
        this.set(false);
      }
      // the bare lining is the way out as well
      else if (!link && e.target instanceof Element && !e.target.closest('a, button, .small'))
        if (!this.pinched) this.set(false);
    });
    this.pinch(dialog);
    addEventListener('resize', () => {
      this.stretch();
      if (dialog.open) this.measure();
    });
    // the lining is laid out in a quiet moment: opening the menu only has to tear the seam
    const idle = window.requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 1500));
    idle(() => {
      if (dialog.open) return;
      this.stretch();
      this.draw(0.5);
      this.draw(0);
    });
  }
  /** A finger pulls the edges of the seam back together, towards the side it was opened from. */
  private pinched = false;
  private pinch(dialog: HTMLDialogElement): void {
    let from: { x: number; y: number; at: number } | null = null;
    dialog.addEventListener('pointerdown', (e) => {
      this.pinched = false;
      from =
        e.pointerType === 'touch' && this.open ? { x: e.clientX, y: e.clientY, at: this.at } : null;
    });
    dialog.addEventListener('pointermove', (e) => {
      if (!from || !this.open) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (!this.pinched && (dx < 14 || dx < Math.abs(dy) * 1.4)) return;
      if (!this.pinched) {
        // caught while it is still being ripped, it obeys the finger from there
        cancelAnimationFrame(this.frame);
        [this.pinched, from.at] = [true, this.at];
      }
      this.at = clamp(from.at - Math.max(0, dx - 14) / this.size.w, 0.02, 0.9999);
      this.draw(this.at);
    });
    for (const type of ['pointerup', 'pointercancel'] as const)
      dialog.addEventListener(type, () => {
        from = null;
        if (!this.pinched) return;
        if (this.at < 0.8) this.set(false);
        else this.go();
      });
  }
  private go(): void {
    this.last = performance.now();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.run);
  }
  private stretch(): void {
    const { canvas } = this;
    if (!canvas) return;
    const [w, h] = [innerWidth, innerHeight];
    const ratio = Math.min(devicePixelRatio, 1.5);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    this.size = { w, h, x: w * 0.9, ratio };
  }
  private measure(): void {
    if (!this.size.w) this.stretch();
    const b = this.button?.getBoundingClientRect();
    this.size.x = b ? b.left + b.width / 2 : this.size.w * 0.9;
    this.tops = this.labels.map((l) => {
      const r = l.getBoundingClientRect();
      return r.top + r.height / 2;
    });
  }
  set(open: boolean): void {
    const { dialog, button } = this;
    if (!dialog || open === this.open) return;
    this.open = open;
    button?.setAttribute('aria-expanded', String(open));
    if (open && !dialog.open) {
      dialog.showModal();
      // the browser lays the lining out in this frame, the thread is cut in the next one
      this.fresh = true;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.at = open ? 1 : 0;
    this.go();
  }
  private fresh = false;
  private give(to: HTMLElement | null | undefined): void {
    if (!to) return;
    to.classList.toggle('quiet', !this.byKey);
    to.addEventListener('blur', () => to.classList.remove('quiet'), { once: true });
    to.focus({ preventScroll: true });
  }
  private readonly run = (now: number): void => {
    if (this.fresh) {
      this.fresh = false;
      this.measure();
      this.give(this.dialog?.querySelector<HTMLElement>('nav a'));
      this.last = now;
      this.frame = requestAnimationFrame(this.run);
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const was = this.at;
    this.at = clamp(this.at + (this.open ? dt / RIP : -dt / SEW));
    this.draw(this.at);
    const n = Math.floor(this.size.h / STEP / 4);
    if (Math.floor(was * n) !== Math.floor(this.at * n)) this.onStitch(this.open);
    if (this.at < 1 && this.open) this.frame = requestAnimationFrame(this.run);
    else if (!this.open && this.at > 0) this.frame = requestAnimationFrame(this.run);
    else if (!this.open) {
      this.dialog?.close();
      // not every browser counts a pressed button as focused
      const to = this.led ?? this.button;
      this.led = null;
      this.give(to);
    }
  };

  /** How far the cloth has parted at height y (0..1), 0..1. The tear runs down ahead of the gap. */
  private gap(y: number, at: number): number {
    const t = clamp(at * 1.62 - y * 0.62);
    return 1 - (1 - t) ** 3;
  }
  private draw(at: number): void {
    const g = this.canvas?.getContext('2d');
    if (!g) return;
    const { w, h, x, ratio } = this.size;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    const margin = Math.min(26, w * 0.03);
    // the seam starts under the button and swings to the edges of the screen as it opens
    const left = (y: number): number =>
      x - (x - margin) * this.gap(y, at) + Math.sin(y * 9 + 1) * 5 * this.gap(y, at);
    const right = (y: number): number =>
      x + (w - x - margin) * this.gap(y, at) + Math.sin(y * 8) * 5 * this.gap(y, at);
    const rows = 28;
    const trace = (edge: (y: number) => number, shift: number, back = false): void => {
      for (let i = 0; i <= rows; i++) {
        const y = (back ? rows - i : i) / rows;
        g.lineTo(edge(y) + shift, y * h);
      }
    };
    const end = Math.min(1, at * 1.62) * h;
    g.beginPath();
    trace(left, 0);
    trace(right, 0, true);
    g.closePath();
    g.fillStyle = this.pattern ?? '#d4dbe6';
    g.fill();
    g.save();
    g.clip();
    for (const [edge, inward] of [
      [left, 1],
      [right, -1],
    ] as const) {
      // shade of the raised cloth, then its white edge with the red thread
      for (const [width, alpha] of [
        [90, 0.07],
        [56, 0.09],
        [34, 0.14],
      ] as const) {
        g.beginPath();
        trace(edge, inward * 14);
        g.lineWidth = width;
        g.strokeStyle = `rgb(14 24 54 / ${alpha})`;
        g.stroke();
      }
      g.beginPath();
      trace(edge, inward * 7);
      g.lineWidth = 16;
      g.strokeStyle = '#f3f5f7';
      g.stroke();
      g.beginPath();
      trace(edge, inward * 9);
      g.lineWidth = 3;
      g.strokeStyle = '#b3140f';
      g.stroke();
    }
    g.restore();
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    for (let y = 8, i = 0; y < h; y += STEP, i++) {
      const open = this.gap(y / h, at);
      if (y > end + 1 || open < 0.004) {
        // still holding
        g.strokeStyle = '#d08a2a';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + STEP * 0.62);
        if (at > 0.001) g.stroke();
        continue;
      }
      // broken ends stay in the cloth and curl away from the pull
      const curl = 7 + 5 * Math.sin(i * 2.4);
      g.strokeStyle = i % 3 ? '#d08a2a' : '#b8741d';
      for (const [edge, side] of [
        [left, 1],
        [right, -1],
      ] as const) {
        const e = edge(y / h) + side * 15;
        g.beginPath();
        g.moveTo(e - side * 7, y);
        g.quadraticCurveTo(
          e + side * curl * 0.6,
          y - curl * 0.7 * Math.sin(i * 1.7),
          e + side * curl,
          y + curl * 0.5,
        );
        g.stroke();
      }
    }
    // the labels are sewn to the lining: nothing of them is seen before the cloth over them has parted
    if (this.lining) {
      const points: [number, number][] = [];
      for (let i = 0; i <= rows; i++) {
        const y = i / rows;
        const middle = (left(y) + right(y)) / 2;
        points[i] = [Math.min(left(y) + 14, middle), y];
        points[rows * 2 + 1 - i] = [Math.max(right(y) - 14, middle), y];
      }
      this.lining.style.clipPath =
        at >= 1
          ? ''
          : `polygon(${points.map(([px, y]) => `${px.toFixed(1)}px ${y === 1 ? '100%' : `${(y * h).toFixed(1)}px`}`).join()})`;
    }
    this.labels.forEach((label, i) => {
      const show = clamp((this.gap((this.tops[i] ?? 0) / h, at) - 0.36) * 2.6);
      label.style.transform =
        show >= 1
          ? ''
          : `translateX(${((1 - show) * 34).toFixed(1)}px) rotate(${((1 - show) * 3).toFixed(2)}deg)`;
    });
  }
}
