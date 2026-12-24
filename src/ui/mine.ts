import { onLabel, onLanguage, words } from '../content';
import { mine } from '../state/mine';

/** Whoever has ordered a pair is not asked to choose one: the page speaks of the one that is theirs. */
export function startMine(): void {
  const own = mine();
  if (!own) return;
  const html = document.documentElement;
  html.classList.add('owner');
  const { cut, waist, leg } = own;
  const all = (q: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(q)];
  /** The text node stays the same one, so that the language can still find it. */
  const text = (el: Element | null | undefined, value: string): void => {
    const node = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    if (node) node.nodeValue = value;
  };
  const say = (): void => {
    const t = words();
    const { mine: m, cuts } = t;
    for (const a of all('.start, .care .patch, .inside .go, .cut.own .patch')) {
      a.setAttribute('href', './order.html');
      text(a.querySelector('span:not(.stud)') ?? a, m.yours);
    }
    text(document.querySelector('.hero .lead'), m.lead(cuts.names[cut], waist, leg));
    text(document.querySelector('.cut.own .price'), m.have);
  };
  document.querySelector(`.cut[data-cut="${cut}"]`)?.classList.add('own');
  for (const el of all('[data-woven]')) {
    el.textContent = `${waist} × ${leg}`;
    el.hidden = false;
  }
  say();
  onLanguage(say);
  onLabel(say);
}
