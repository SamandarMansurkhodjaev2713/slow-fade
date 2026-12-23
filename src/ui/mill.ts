import { onLanguage, words } from '../content';

/** From raw indigo to bare cotton, the same steps the shaders use. */
const RAMP = [
  [17, 21, 38],
  [30, 42, 70],
  [76, 96, 126],
  [130, 149, 171],
  [196, 204, 210],
] as const;
const MONTHS = [0, 6, 12, 24] as const;

function shade(at: number, light: number): string {
  const f = Math.min(3.999, Math.max(0, at) * 4);
  const [a, b] = [RAMP[Math.floor(f)] ?? RAMP[0], RAMP[Math.floor(f) + 1] ?? RAMP[4]];
  return `rgb(${a.map((v, i) => Math.round((v + ((b[i] ?? v) - v) * (f % 1)) * light)).join(' ')})`;
}

export function startMill(root: HTMLElement, dip: (n: number) => void): void {
  const input = root.querySelector<HTMLInputElement>('[data-vat]');
  const count = root.querySelector('[data-dips]');
  const note = root.querySelector('[data-note]');
  const canvas = root.querySelector<HTMLCanvasElement>('[data-swatches]');
  if (!input || !count || !note || !canvas) return;

  /** Four pieces of the same twill: few dips start pale and lose the rest of it sooner. */
  const swatches = (n: number): void => {
    const g = canvas.getContext('2d');
    if (!g) return;
    const { width, height } = canvas;
    const [step, piece] = [width / MONTHS.length, width / MONTHS.length - 10];
    const raw = 0.95 * Math.exp(-n * 0.32);
    g.clearRect(0, 0, width, height);
    MONTHS.forEach((months, i) => {
      const at = raw + (months / 24) * (0.42 + 0.5 * Math.exp(-n * 0.18));
      const [warp, dark] = [shade(at, 1), shade(at, 0.72)];
      for (let y = 0; y < height; y += 5)
        for (let x = 0; x < piece; x += 5) {
          const k = (x / 5 + y / 5) % 4;
          g.fillStyle = k === 0 ? shade(0.7 + at * 0.3, 1) : k === 1 ? dark : warp;
          g.fillRect(i * step + x, y, 4.4, 4.4);
        }
    });
  };
  const show = (): void => {
    const n = Number(input.value);
    const t = words().mill;
    count.textContent = t.count(n);
    note.textContent = t.notes[n < 3 ? 0 : n < 6 ? 1 : n < 9 ? 2 : n < 12 ? 3 : 4] ?? '';
    swatches(n);
    dip(n);
  };
  input.addEventListener('input', show);
  onLanguage(show);
  show();
}
