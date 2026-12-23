import { onLanguage } from '../content';
import { marks } from '../state/marks';

/** The switches: new cloth, no more fading, no more walking, and the sound in the menu. */
export function startSettings(pace: (walking: boolean) => void, hear: (on: boolean) => void): void {
  const find = <T extends HTMLElement>(q: string): T | null => document.querySelector<T>(q);
  const flip = (button: HTMLElement, on: boolean): void => {
    button.setAttribute('aria-pressed', String(on));
    // the text node stays the same one, so that the language can still find it
    if (button.firstChild) button.firstChild.nodeValue = button.dataset[on ? 'on' : 'off'] ?? '';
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
  const sound = find('[data-sound]');
  sound?.addEventListener('click', () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    flip(sound, on);
    hear(on);
  });
  onLanguage(() => {
    for (const b of [stop, walk, sound]) if (b) flip(b, b.getAttribute('aria-pressed') === 'true');
  });
}
