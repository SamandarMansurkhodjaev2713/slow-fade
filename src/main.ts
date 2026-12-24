import './styles/base.css';
import './styles/home.css';
import './styles/pages.css';
import { Sound } from './audio/cloth';
import { onLanguage, words } from './content';
import type { Mill } from './gl/cloth';
import type { Fitting } from './gl/fitting';
import type { Home } from './gl/home';
import { patience } from './motion/patience';
import { isCut } from './state/cuts';
import { marks } from './state/marks';
import { bindSize } from './state/size';
import { Hem } from './ui/hem';
import { startMine } from './ui/mine';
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
    if (!('DecompressionStream' in window)) return false;
    if (!canvas) return true;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return false;
    // where the processor plays the graphics card, a printed page is better than three pictures a second
    const told = gl.getExtension('WEBGL_debug_renderer_info');
    const card = String(gl.getParameter(told ? told.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (!/swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)) return true;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return false;
  } catch {
    return false;
  }
};

const tongue = new Tongue();
startMine();
/** The page is made in short pieces: between them the browser may paint, and hear a finger. */
const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
await pause();
const seam = new Seam();
const sound = new Sound();
tongue.onTurn = () => sound.play('turn');
seam.onStitch = (popped) => sound.play(popped ? 'pop' : 'sew');
document.addEventListener('pointerdown', (e) => {
  const patch = e.target instanceof Element ? e.target.closest('.patch') : null;
  if (patch && patch.getAttribute('aria-disabled') !== 'true') sound.play('rivet');
});
// a room with looms in it, a fitting room, a page about water: quieter than the street
if (page !== 'home')
  sound.breathe({ wind: 0.5, leaves: 0, lamp: page === 'mill' ? 0.8 : 0, wrapped: 0.55 });
/** Whatever walks on this page. */
let walker: { setWalking(on: boolean): void } | null = null;
startSettings(
  (walking) => walker?.setWalking(walking),
  sound.on,
  (on) => sound.set(on),
);
// a link to the very page that is open: up to its top, and nothing is loaded again
document.addEventListener('click', (e) => {
  const link = e.target instanceof Element ? e.target.closest('a') : null;
  if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const here = location.pathname.replace(/index\.html$/, '');
  if (link.host !== location.host || link.pathname !== here || link.hash || link.search) return;
  e.preventDefault();
  scrollTo({ top: 0, behavior: 'instant' });
});
void document.fonts.load('800 40px Franklin').finally(() => html.classList.add('fonts'));

// on a phone the header steps aside while the page goes down
let from = -1;
addEventListener(
  'scroll',
  () => {
    const by = from < 0 ? 0 : scrollY - from;
    if (from < 0) from = scrollY;
    if (Math.abs(by) < 14) return;
    from = scrollY;
    html.classList.toggle('tucked', by > 0 && scrollY > 120);
  },
  { passive: true },
);

await pause();
const main = document.querySelector<HTMLElement>('main');
const canvas = document.querySelector<HTMLCanvasElement>('#world');
const breath = (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => setTimeout(done));
  });
/** The page without a picture is shorter: a link into the middle of it has to be followed again. */
const printed = (): void => {
  if (html.classList.contains('flat')) return;
  // whoever has read up to some place goes on reading there
  const read = html.classList.contains('live') && scrollY > innerHeight * 0.5;
  const here = read ? document.querySelector('.stop:has(.words:not(.off))') : null;
  html.classList.remove('live');
  html.classList.add('flat');
  (here ?? document.getElementById(location.hash.slice(1)))?.scrollIntoView();
};
/** The words are on screen before the heavy part is even asked for, and before the graphics card is. */
const later = async (fn: () => Promise<void>): Promise<void> => {
  await breath();
  if (!drawable(canvas)) return printed();
  await breath();
  // a slow line: the pictures are printed ones, and nobody waits any longer
  void patience().then(() => html.classList.contains('live') || printed());
  // a graphics card may be taken away for a moment. If it does not come back, the page does without it
  let gone = false;
  canvas?.addEventListener('webglcontextlost', () => {
    gone = true;
    void patience(3000).then(() => gone && printed());
  });
  canvas?.addEventListener('webglcontextrestored', () => (gone = false));
  // a picture that cannot be drawn leaves the printed page, never an empty one
  await fn().catch((e: unknown) => {
    printed();
    reportError(e);
  });
};
/** On a train a file may get lost on its way: it is asked for once more. */
const twice = <T>(get: () => Promise<T>): Promise<T> =>
  get().catch(() => new Promise((done) => setTimeout(done, 900)).then(get));

if (main && page === 'order') startOrder(main, (well) => sound.play(well ? 'sold' : 'wrong'));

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
      const { Fitting } = await twice(() => import('./gl/fitting'));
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
      const { Mill } = await twice(() => import('./gl/cloth'));
      mill = new Mill(canvas);
      mill.dip(dips);
    });
}

if (main && canvas && page === 'lost') {
  const able = drawable(canvas);
  if (!able) printed();
  startLost(main, canvas, able, () => sound.play('pop'));
}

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
      const { startHome } = await twice(() => import('./gl/home'));
      walker = home = await startHome(canvas, models, {
        marked: () => {
          state = 'marked';
          tell();
        },
        sound: (what, force) => sound.play(what, force),
        hem: (at) => hem.show(at),
        air: (air) => sound.breathe(air),
        lost: printed,
      });
    });
}

html.classList.add('able');
(window as { early?: HTMLElement }).early?.click();
