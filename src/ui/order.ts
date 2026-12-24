import { onLanguage, words } from '../content';
import { priceOf } from '../state/cuts';
import { keep, mine } from '../state/mine';
import { change, clear, MOST, onOrder, order, sums } from '../state/order';
import { draft } from '../state/store';
import { isMail, say } from './field';

export function startOrder(root: HTMLElement, ring: (well: boolean) => void): void {
  const find = <T extends HTMLElement>(q: string): T | null => root.querySelector<T>(q);
  const [empty, full, done, list, sum, form, pay, problem] = [
    find('.empty'),
    find('.full'),
    find('.done'),
    find('.lines'),
    find('.sum'),
    find<HTMLFormElement>('form'),
    find<HTMLButtonElement>('[data-pay]'),
    find('[data-pay-error]'),
  ];
  if (!empty || !full || !done || !list || !sum || !form || !pay || !problem) return;
  // paid for once, the page goes on saying so, until another pair is put on the list
  let paid = mine() !== null && !order().length;
  let busy = false;
  let declined = false;

  const row = (a: string, b: string): HTMLElement => {
    const div = document.createElement('div');
    const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
    dt.textContent = a;
    dd.textContent = b;
    div.append(dt, dd);
    return div;
  };
  const show = (): void => {
    const t = words();
    const o = t.order;
    const lines = order();
    empty.hidden = lines.length > 0 || paid;
    full.hidden = !lines.length || paid;
    done.hidden = !paid;
    const own = mine();
    const line = done.querySelector<HTMLElement>('[data-mine-line]');
    if (line && own) {
      line.hidden = false;
      line.textContent = `${t.cuts.names[own.cut]}, ${o.line(own.waist, own.leg, own.weight)}`;
    }
    list.replaceChildren(
      ...lines.map((l, i) => {
        const li = document.createElement('li');
        const name = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = t.cuts.names[l.cut];
        const small = document.createElement('small');
        small.textContent = o.line(l.waist, l.leg, l.weight);
        name.append(b, small);
        const count = document.createElement('div');
        count.className = 'count';
        const step = (by: number, sign: string, label: string): HTMLButtonElement => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = sign;
          button.setAttribute('aria-label', `${label}: ${t.cuts.names[l.cut]}`);
          button.setAttribute('aria-disabled', String(by > 0 && l.count >= MOST));
          button.addEventListener('click', () => {
            const at = by > 0 ? 1 : 0;
            change(i, by);
            // the list is built again, so the finger must land on the same button
            const again =
              list.children[Math.min(i, order().length - 1)]?.querySelectorAll('button')[at];
            (again ?? empty.querySelector('a'))?.focus();
          });
          return button;
        };
        const n = document.createElement('output');
        n.textContent = String(l.count);
        count.append(step(-1, '−', o.fewer), n, step(1, '+', o.more));
        const price = document.createElement('span');
        price.textContent = o.price(priceOf(l.cut, l.weight) * l.count);
        li.append(name, count, price);
        return li;
      }),
    );
    const s = sums();
    sum.replaceChildren(
      row(o.pairs, o.price(s.pairs)),
      row(o.delivery, s.delivery ? o.price(s.delivery) : o.free),
      row(o.total, o.price(s.total)),
    );
    const label = pay.querySelector('span');
    if (label) label.textContent = busy ? o.paying : o.pay(s.total);
    pay.setAttribute('aria-disabled', String(busy));
    pay.setAttribute('aria-busy', String(busy));
    problem.textContent = declined ? o.errors.pay : '';
  };

  const stuck = (): void => {
    ring(false);
    pay.classList.remove('no');
    void pay.offsetWidth;
    pay.classList.add('no');
  };
  pay.addEventListener('animationend', () => pay.classList.remove('no'));
  const inputs = [...form.querySelectorAll<HTMLInputElement>('input[required]')];
  const check = (i: HTMLInputElement): boolean => {
    const v = i.value.trim();
    const key = i.name as 'name' | 'email' | 'address';
    const ok = key === 'email' ? isMail(v) : key === 'address' ? v.length > 7 : v.length > 1;
    say(i, ok ? '' : words().order.errors[key]);
    return ok;
  };
  // whoever goes back for another pair finds the form as it was left
  const typed = (i: HTMLInputElement): string => `form-${i.name}`;
  for (const i of inputs) {
    i.value ||= draft(typed(i)) ?? '';
    i.addEventListener('input', () => {
      draft(typed(i), i.value);
      if (i.hasAttribute('aria-invalid')) check(i);
    });
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) return;
    const wrong = inputs.filter((i) => !check(i));
    if (wrong.length) {
      stuck();
      return void wrong[0]?.focus();
    }
    busy = true;
    declined = false;
    show();
    setTimeout(() => {
      busy = false;
      const refuse = find<HTMLInputElement>('[data-decline]');
      if (refuse?.checked) {
        refuse.checked = false;
        declined = true;
        stuck();
        show();
        return;
      }
      paid = true;
      ring(true);
      keep(order().at(-1) ?? null);
      clear();
      for (const i of inputs) draft(typed(i), null);
      show();
      done.focus();
    }, 1100);
  });
  onOrder(() => {
    if (order().length) paid = false;
    show();
  });
  onLanguage(() => {
    show();
    for (const i of inputs) if (i.hasAttribute('aria-invalid')) check(i);
  });
  show();
}
