import { LEGS, WAISTS } from './cuts';
import { readJson, write } from './store';

/** The size chosen anywhere on the site is the size everywhere: on the label, on the pair, in the order. */
export interface Size {
  readonly waist: number;
  readonly leg: number;
}
let size: Size = (() => {
  const v = readJson('size') as Partial<Size> | null;
  const waist = WAISTS.find((w) => w === v?.waist) ?? 32;
  const leg = LEGS.find((l) => l === v?.leg) ?? 32;
  return { waist, leg };
})();
export const getSize = (): Size => size;
export function setSize(next: Size): void {
  size = next;
  write('size', JSON.stringify(next));
}
/** Keeps the radio buttons of a page and the stored size together. */
export function bindSize(root: ParentNode, changed: () => void): void {
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input[name=w], input[name=l]')];
  for (const i of inputs) {
    i.checked = Number(i.value) === (i.name === 'w' ? size.waist : size.leg);
    i.addEventListener('change', () => {
      setSize({ ...size, [i.name === 'w' ? 'waist' : 'leg']: Number(i.value) });
      changed();
    });
  }
  // on a phone the row slides: the chosen size is in the middle of it, not cut in half at its edge
  const row = inputs[0]?.closest<HTMLElement>('.sizes');
  if (!row) return;
  const middle = new ResizeObserver(() => {
    const chip = row.querySelector('input:checked')?.closest('label');
    if (!chip || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  });
  middle.observe(row);
}
