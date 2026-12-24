import { type Cut, isCut, LEGS, priceOf, WAISTS, type Weight, WEIGHTS } from './cuts';
import { PREFIX, readJson, stored, write } from './store';

export interface Line {
  readonly cut: Cut;
  readonly waist: number;
  readonly leg: number;
  readonly weight: Weight;
  readonly count: number;
}
export const DELIVERY = 12;
export const FREE_FROM = 250;
/** Of one kind in one order. */
export const MOST = 9;

export const isLine = (v: unknown): v is Line => {
  if (typeof v !== 'object' || v === null) return false;
  const l = v as Record<string, unknown>;
  const among = (list: readonly number[], n: unknown): boolean =>
    typeof n === 'number' && list.includes(n);
  return (
    isCut(l['cut']) &&
    among(WAISTS, l['waist']) &&
    among(LEGS, l['leg']) &&
    among(WEIGHTS, l['weight']) &&
    typeof l['count'] === 'number' &&
    l['count'] > 0
  );
};

/** Without storage the order lives as long as the page, so the last line is also kept in the address. */
let lines: readonly Line[] = (() => {
  const saved = readJson('order');
  if (Array.isArray(saved)) return saved.filter(isLine);
  const [cut, waist, leg, weight] = (new URLSearchParams(location.search).get('pair') ?? '').split(
    '-',
  );
  const line = { cut, waist: Number(waist), leg: Number(leg), weight: Number(weight), count: 1 };
  return isLine(line) ? [line] : [];
})();

export const order = (): readonly Line[] => lines;
export const pairs = (): number => lines.reduce((n, l) => n + l.count, 0);

const waiting: (() => void)[] = [];
/** Called whenever the list changes: here, in another tab, or while this page lay in the history. */
export function onOrder(tell: () => void): void {
  waiting.push(tell);
}
const again = (): void => {
  const saved = readJson('order');
  lines = Array.isArray(saved) ? saved.filter(isLine) : [];
  for (const tell of waiting) tell();
};
addEventListener('storage', (e) => {
  if (e.key === `${PREFIX}order` || e.key === null) again();
});
addEventListener('pageshow', (e) => {
  if (e.persisted && stored()) again();
});
const same = (a: Line, b: Line): boolean =>
  a.cut === b.cut && a.waist === b.waist && a.leg === b.leg && a.weight === b.weight;
function save(next: readonly Line[]): void {
  lines = next;
  write('order', next.length ? JSON.stringify(next) : null);
  for (const tell of waiting) tell();
  // an order that is paid or emptied must not come back with the address
  const url = new URL(location.href);
  if (next.length || !url.searchParams.has('pair')) return;
  url.searchParams.delete('pair');
  history.replaceState(history.state, '', url);
}
export function add(line: Line): void {
  const old = lines.find((l) => same(l, line));
  save(
    old
      ? lines.map((l) => (l === old ? { ...l, count: Math.min(MOST, l.count + line.count) } : l))
      : [...lines, line],
  );
}
export function change(index: number, by: number): void {
  save(
    lines
      .map((l, i) => (i === index ? { ...l, count: Math.min(MOST, l.count + by) } : l))
      .filter((l) => l.count > 0),
  );
}
export const clear = (): void => save([]);

export function sums(): {
  readonly pairs: number;
  readonly delivery: number;
  readonly total: number;
} {
  const pairs = lines.reduce((s, l) => s + priceOf(l.cut, l.weight) * l.count, 0);
  const delivery = pairs >= FREE_FROM || !pairs ? 0 : DELIVERY;
  return { pairs, delivery, total: pairs + delivery };
}
export const address = (l: Line): string => `${l.cut}-${l.waist}-${l.leg}-${l.weight}`;
