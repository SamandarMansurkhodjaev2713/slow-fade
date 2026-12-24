import { isLine, type Line } from './order';
import { readJson, write } from './store';

/** The pair this visitor has ordered. Everything on the site knows about it until the cloth is changed for a new one. */
let own: Line | null = (() => {
  const saved = readJson('mine');
  return isLine(saved) ? saved : null;
})();
export const mine = (): Line | null => own;
export function keep(line: Line | null): void {
  own = line;
  write('mine', line ? JSON.stringify(line) : null);
}
