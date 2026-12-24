import { onLanguage, words } from '../content';
import type { Content } from '../content/en';
import { marks } from '../state/marks';
import { keep, mine } from '../state/mine';

/** The switches: new cloth, no more fading, no more walking, and the sound in the header. */
export function startSettings(
  pace: (walking: boolean) => void,
  heard: boolean,
  hear: (on: boolean) => void,
): void {
  const find = <T extends HTMLElement>(q: string): T | null => document.querySelector<T>(q);
  const flip = (button: HTMLElement, on: boolean): void => {
    button.setAttribute('aria-pressed', String(on));
    // the text node stays the same one, so that the language can still find it
    if (button.firstChild) button.firstChild.nodeValue = button.dataset[on ? 'on' : 'off'] ?? '';
  };
  const ask = find('.ask');
  const foot = find('.foot');
  const said = find('[data-said]');
  let line: keyof Content['foot'] | null = null;
  let fall = 0;
  /** Every switch answers in words, in the place of the small print next to it. */
  const say = (what: typeof line): void => {
    line = what;
    if (said) said.textContent = what ? words().foot[what] : '';
    foot?.classList.toggle('says', !!what);
    clearTimeout(fall);
    if (what) fall = window.setTimeout(() => say(null), 6000);
  };
  const fresh = find('[data-fresh]');
  const stop = find('[data-stop]');
  const walk = find('[data-pace]');
  const shut = (): void => {
    if (ask) ask.hidden = true;
    foot?.classList.remove('asks');
    fresh?.focus({ preventScroll: true });
  };
  fresh?.addEventListener('click', () => {
    if (!ask) return;
    // there is nothing to lose yet, so there is nothing to ask about
    if (!marks.count && !mine()) return say('clean');
    say(null);
    ask.hidden = false;
    foot?.classList.add('asks');
    ask.querySelector('button')?.focus({ preventScroll: true });
  });
  find('[data-keep]')?.addEventListener('click', shut);
  find('[data-raw]')?.addEventListener('click', () => {
    marks.clear();
    if (mine()) {
      keep(null);
      location.reload();
    }
    shut();
    say('cleaned');
  });
  if (stop) {
    if (marks.stopped) flip(stop, true);
    stop.addEventListener('click', () => {
      marks.setStopped(!marks.stopped);
      flip(stop, marks.stopped);
      say(marks.stopped ? 'fixed' : 'fading');
    });
  }
  walk?.addEventListener('click', () => {
    const still = walk.getAttribute('aria-pressed') !== 'true';
    flip(walk, still);
    pace(!still);
    say(still ? 'stands' : 'walks');
  });
  const sound = find('[data-sound]');
  sound?.setAttribute('aria-pressed', String(heard));
  sound?.addEventListener('click', () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    sound.setAttribute('aria-pressed', String(on));
    hear(on);
  });
  onLanguage(() => {
    if (line) say(line);
    for (const b of [stop, walk]) if (b) flip(b, b.getAttribute('aria-pressed') === 'true');
  });
}
