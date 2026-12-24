import './styles/base.css';
import './styles/home.css';
import './styles/pages.css';
import { Sound } from './audio/cloth';
import { onLanguage, words } from './content';
import type { Mill } from './gl/cloth';
import type { Fitting } from './gl/fitting';
import type { Home } from './gl/home';
import { isCut } from './state/cuts';
import { marks } from './state/marks';
import { bindSize } from './state/size';
import { Hem } from './ui/hem';
import { startLost } from './ui/lost';
import { startMill } from './ui/mill';
import { startOrder } from './ui/order';
import { startPair } from './ui/pair';
import { Seam } from './ui/seam';
import { startSettings } from './ui/settings';
import { Tongue } from './ui/tongue';
import { startTurn } from './ui/turn';

const html = document.documentElement;
const page = html.dataset['page'];
/** The scripts sit in assets/, one level under the root of the site, wherever that is served from. */
const models = new URL(import.meta.env.DEV ? '/models/' : '../models/', import.meta.url).href;

/**
 * Asks the very canvas that will be drawn on: a second context, made only to see whether there can be
 * one, costs a visible hitch at the worst moment.
 */
const drawable = (canvas: HTMLCanvasElement | null): boolean => {
  try {
    return (
      'DecompressionStream' in window &&
      (!canvas ||
        canvas.getContext('webgl2', {
          alpha: true,
          antialias: false,
          depth: true,
          stencil: false,
          powerPreference: 'high-performance',
        }) !== null)
    );
  } catch {
    return false;
  }
};

const tongue = new Tongue();
const seam = new Seam();
const sound = new Sound();
tongue.onTurn = () => sound.play('turn');
seam.onStitch = (popped) => sound.play(popped ? 'pop' : 'sew');
document.addEventListener('pointerdown', (e) => {
  if (e.target instanceof Element && e.target.closest('.patch')) sound.play('rivet');
});
/** Whatever walks on this page. */
let walker: { setWalking(on: boolean): void } | null = null;
startSettings(
  (walking) => walker?.setWalking(walking),
  (on) => sound.set(on),
);
void document.fonts.load('800 40px Franklin').finally(() => html.classList.add('fonts'));

// on a phone the header steps aside while the page goes down
let from = scrollY;
addEventListener(
  'scroll',
  () => {
    const by = scrollY - from;
    if (Math.abs(by) < 14) return;
    from = scrollY;
    html.classList.toggle('tucked', by > 0 && scrollY > 120);
  },
  { passive: true },
);

const main = document.querySelector<HTMLElement>('main');
const canvas = document.querySelector<HTMLCanvasElement>('#world');
const breath = (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => setTimeout(done));
  });
/** The words are on screen before the heavy part is even asked for, and before the graphics card is. */
const later = async (fn: () => Promise<void>): Promise<void> => {
  await breath();
  if (!drawable(canvas)) return void html.classList.add('flat');
  await breath();
  await fn();
};

if (main && page === 'order') startOrder(main);

if (main && isCut(page)) {
  let fitting: Fitting | null = null;
  let months = 0;
  startPair(main, page, (m) => {
    months = m;
    fitting?.setMonths(m);
  });
  startTurn(main, (by) => fitting?.spin(by) ?? 0);
  if (canvas)
    void later(async () => {
      const { Fitting } = await import('./gl/fitting');
      walker = fitting = new Fitting(canvas, models, page);
      fitting.setMonths(months);
    });
}

if (main && page === 'mill') {
  let mill: Mill | null = null;
  let dips = 12;
  startMill(main, (n) => {
    dips = n;
    mill?.dip(n);
  });
  if (canvas)
    void later(async () => {
      const { Mill } = await import('./gl/cloth');
      mill = new Mill(canvas);
      mill.dip(dips);
    });
}

if (main && canvas && page === 'lost')
  startLost(main, canvas, drawable(canvas), () => sound.play('pop'));

if (main && page === 'home') {
  let home: Home | null = null;
  bindSize(main, () => home?.relabel());
  const hem = new Hem(main, { pull: (to) => home?.pull(to) });
  const hint = document.querySelector<HTMLElement>('[data-hint]');
  let state = marks.returning ? 'back' : matchMedia('(pointer: coarse)').matches ? 'touch' : '';
  const tell = (): void => {
    const text = hint?.dataset[state];
    // the text node stays the same one, so that the language can still find it
    if (hint?.firstChild && text) hint.firstChild.nodeValue = text;
  };
  tell();
  onLanguage(tell);
  // a label with nothing on it says so
  const line = document.querySelector<HTMLElement>('[data-label-text]');
  const sewn = (): void => {
    const text = marks.count ? words().label.text : line?.dataset['none'];
    if (line?.firstChild && text) line.firstChild.nodeValue = text;
  };
  sewn();
  onLanguage(sewn);
  marks.watch(sewn);
  if (canvas)
    void later(async () => {
      const { startHome } = await import('./gl/home');
      walker = home = await startHome(canvas, models, {
        marked: () => {
          state = 'marked';
          tell();
        },
        sound: (what, force) => sound.play(what, force),
        hem: (at) => hem.show(at),
      });
    });
}
