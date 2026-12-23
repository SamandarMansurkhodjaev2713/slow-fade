import './styles/base.css';
import './styles/home.css';
import './styles/pages.css';
import { onLanguage } from './content';
import type { Home } from './gl/home';
import { isCut } from './state/cuts';
import { marks } from './state/marks';
import { bindSize } from './state/size';
import { startOrder } from './ui/order';
import { startPair } from './ui/pair';
import { Seam } from './ui/seam';
import { startSettings } from './ui/settings';
import { Tongue } from './ui/tongue';

const html = document.documentElement;
const page = html.dataset['page'];
/** The scripts sit in assets/, one level under the root of the site, wherever that is served from. */
const models = new URL(import.meta.env.DEV ? '/models/' : '../models/', import.meta.url).href;

const drawable = (): boolean => {
  try {
    return (
      Boolean(document.createElement('canvas').getContext('webgl2')) &&
      'DecompressionStream' in window
    );
  } catch {
    return false;
  }
};

new Tongue();
new Seam();
let home: Home | null = null;
startSettings((walking) => home?.setWalking(walking));
void document.fonts.load('800 40px Franklin').finally(() => html.classList.add('fonts'));

const main = document.querySelector<HTMLElement>('main');
const canvas = document.querySelector<HTMLCanvasElement>('#world');
/** The words are on screen before the heavy part is even asked for. */
const later = (fn: () => void): void => {
  requestAnimationFrame(() => setTimeout(fn));
};

if (main && page === 'order') startOrder(main);
if (main && isCut(page))
  startPair(main, page, { weight: () => undefined, months: () => undefined });

if (main && page === 'home') {
  bindSize(main, () => undefined);
  const hint = document.querySelector<HTMLElement>('[data-hint]');
  let state = marks.returning ? 'back' : matchMedia('(pointer: coarse)').matches ? 'touch' : '';
  const tell = (): void => {
    const text = hint?.dataset[state];
    // the text node stays the same one, so that the language can still find it
    if (hint?.firstChild && text) hint.firstChild.nodeValue = text;
  };
  tell();
  onLanguage(tell);
  if (canvas && drawable())
    later(() => {
      void import('./gl/home').then(({ startHome }) => {
        home = startHome(canvas, models, {
          marked: () => {
            state = 'marked';
            tell();
          },
          ready: () => undefined,
        });
      });
    });
}
