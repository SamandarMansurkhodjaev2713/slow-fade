import { onLanguage, words } from '../content';
import {
  advise,
  type Cut,
  measure,
  type Own,
  priceOf,
  raw,
  soldOut,
  type Weight,
} from '../state/cuts';
import { mine } from '../state/mine';
import { add, address } from '../state/order';
import { bindSize, getSize, setSize } from '../state/size';
import { isMail, say } from './field';

export function startPair(root: HTMLElement, cut: Cut, worn: (months: number) => void): void {
  const find = <T extends HTMLElement>(q: string): T | null => root.querySelector<T>(q);
  const form = find<HTMLFormElement>('.choose');
  const button = find<HTMLButtonElement>('[data-add]');
  const after = find('[data-after]');
  const gone = find('.gone');
  if (!form || !button || !after || !gone) return;
  let weight: Weight = 14;
  let advice: ReturnType<typeof advise> = null;
  const own = mine()?.cut === cut ? mine() : null;
  const have = find('.have');
  const text = (el: Element | null, value: string): void => {
    if (el && el.textContent !== value) el.textContent = value;
  };

  const show = (): void => {
    const t = words().pair;
    const { waist, leg } = getSize();
    const none = soldOut(weight, waist);
    gone.hidden = !none;
    if (none) text(find('[data-gone]'), t.gone(waist));
    // nobody is asked to buy the very pair they have
    const same = own?.weight === weight && own.waist === waist && own.leg === leg;
    button.hidden = none || same;
    if (have) have.hidden = !same;
    if (same) text(find('[data-have]'), words().mine.pair(waist, leg));
    text(button.querySelector('span'), t.add(priceOf(cut, weight)));
    const soaked = measure(cut, waist, leg);
    const sewn = raw(soaked);
    const cell = (v: number): string =>
      words().lang === 'ru' ? v.toFixed(1).replace('.', ',') : v.toFixed(1);
    for (const row of root.querySelectorAll<HTMLElement>('[data-row]')) {
      const key = row.dataset['row'] as keyof typeof soaked;
      const [a, b] = row.querySelectorAll('td');
      text(a ?? null, cell(sewn[key]));
      text(b ?? null, cell(soaked[key]));
    }
    text(
      find('[data-months]'),
      t.months(Number(find<HTMLInputElement>('[data-worn]')?.value ?? 0)),
    );
  };
  bindSize(root, () => {
    after.textContent = '';
    show();
  });
  for (const i of root.querySelectorAll<HTMLInputElement>('input[name=oz]')) {
    if (own) i.checked = Number(i.value) === own.weight;
    if (i.checked) weight = Number(i.value) as Weight;
    i.addEventListener('change', () => {
      weight = Number(i.value) as Weight;
      after.textContent = '';
      show();
    });
  }
  find<HTMLInputElement>('[data-worn]')?.addEventListener('input', (e) => {
    worn(Number((e.target as HTMLInputElement).value));
    show();
  });

  let last = -1e4;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // a double press is one pair, not two
    if (button.hidden || e.timeStamp - last < 700) return;
    last = e.timeStamp;
    const line = { cut, weight, ...getSize(), count: 1 };
    add(line);
    button.classList.add('hit');
    setTimeout(() => button.classList.remove('hit'), 130);
    const link = document.createElement('a');
    link.className = 'line';
    link.href = `order.html?pair=${address(line)}`;
    link.textContent = words().pair.toOrder;
    after.replaceChildren(`${words().pair.added}. `, link);
    // on a small screen the answer may stand just below the edge
    after.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  const mail = find<HTMLInputElement>('#tell');
  find('[data-tell]')?.addEventListener('click', () => {
    if (!mail) return;
    const ok = isMail(mail.value);
    say(mail, ok ? '' : words().order.errors.email);
    if (ok) text(find('[data-gone]'), words().pair.told(mail.value.trim()));
    else mail.focus();
  });

  const answer = find('[data-advice]');
  const compare = (): void => {
    if (!answer) return;
    const own: { -readonly [K in keyof Own]: Own[K] } = {};
    let bad = false;
    for (const i of root.querySelectorAll<HTMLInputElement>('[data-own]')) {
      const v = i.value.trim().replace(',', '.');
      if (!v) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 10 || n > 130) bad = true;
      else own[i.dataset['own'] as keyof Own] = n;
    }
    const t = words().pair.advice;
    advice = bad ? null : advise(cut, own);
    if (bad) return void (answer.textContent = t.bad);
    if (!advice) return void (answer.textContent = '');
    const { off } = advice;
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'line';
    use.textContent = t.use;
    use.addEventListener('click', () => {
      if (!advice) return;
      setSize({ waist: advice.waist, leg: advice.leg });
      for (const i of root.querySelectorAll<HTMLInputElement>('input[name=w], input[name=l]'))
        i.checked = Number(i.value) === (i.name === 'w' ? advice.waist : advice.leg);
      show();
    });
    answer.replaceChildren(
      `${t.go(advice.waist, advice.leg)} ${Math.abs(off.by) < 0.45 ? t.exact : t.off(off.key, off.by)} `,
      use,
    );
  };
  for (const i of root.querySelectorAll('[data-own]')) i.addEventListener('input', compare);
  onLanguage(() => {
    after.textContent = '';
    show();
    compare();
  });
  show();
}
