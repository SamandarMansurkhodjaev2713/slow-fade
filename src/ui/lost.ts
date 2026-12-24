import { onLanguage, words } from '../content';

export function startLost(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  able: boolean,
  hear: () => void,
): void {
  const how = root.querySelector('[data-how]');
  const button = root.querySelector<HTMLButtonElement>('[data-lay]');
  if (!how || !button) return;
  if (!able) {
    button.hidden = true;
    how.remove();
    return;
  }
  let done = false;
  const tell = (): void => {
    how.textContent = done ? words().lost.done : words().lost.how;
  };
  onLanguage(tell);
  void import('../gl/cloth')
    .then(({ Hole }) => {
      const hole = new Hole(canvas, (whole) => {
        hear();
        if (!whole) return;
        done = true;
        tell();
        if (document.activeElement === button) root.querySelector<HTMLElement>('.acts a')?.focus();
        button.hidden = true;
      });
      button.addEventListener('click', () => hole.lay());
      addEventListener(
        'pointermove',
        (e) => hole.cross((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
        { passive: true },
      );
    })
    .catch(() => {
      // nothing to darn, but the way back is there
      document.documentElement.classList.add('flat');
      button.hidden = true;
      how.remove();
    });
}
