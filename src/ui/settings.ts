import { marks } from '../state/marks';

/** The three switches in the footer: new cloth, no more fading, no more walking. */
export function startSettings(pace: (walking: boolean) => void): void {
  const find = <T extends HTMLElement>(q: string): T | null => document.querySelector<T>(q);
  const flip = (button: HTMLElement, on: boolean): void => {
    button.setAttribute('aria-pressed', String(on));
    button.textContent = button.dataset[on ? 'on' : 'off'] ?? '';
  };
  const ask = find('.ask');
  const fresh = find('[data-fresh]');
  const stop = find('[data-stop]');
  const walk = find('[data-pace]');
  const shut = (): void => {
    if (ask) ask.hidden = true;
    fresh?.focus();
  };
  fresh?.addEventListener('click', () => {
    if (!ask) return;
    ask.hidden = false;
    ask.querySelector('button')?.focus();
  });
  find('[data-keep]')?.addEventListener('click', shut);
  find('[data-raw]')?.addEventListener('click', () => {
    marks.clear();
    shut();
  });
  if (stop) {
    if (marks.stopped) flip(stop, true);
    stop.addEventListener('click', () => {
      marks.setStopped(!marks.stopped);
      flip(stop, marks.stopped);
    });
  }
  walk?.addEventListener('click', () => {
    const still = walk.getAttribute('aria-pressed') !== 'true';
    flip(walk, still);
    pace(!still);
  });
}
