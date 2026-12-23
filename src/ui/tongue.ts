import { tellLanguage } from '../content';
import { write } from '../state/store';

type Lang = 'en' | 'ru';
/** Attributes a reader sees or hears, or follows. */
const SPOKEN = [
  'aria-label',
  'alt',
  'href',
  'hreflang',
  'lang',
  'data-touch',
  'data-marked',
  'data-back',
  'data-none',
  'data-on',
  'data-off',
  'data-done',
  'placeholder',
];
const HALF = 260;

interface Piece {
  readonly node: Text | Element;
  readonly name?: string;
}
const langOf = (path: string): Lang => (/\/ru\/[^/]*$/.test(path) ? 'ru' : 'en');
const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Both pages come from one template, so their texts stand in the same order. */
function pieces(root: Document): Piece[] {
  const out: Piece[] = [];
  const visit = (node: Node): void => {
    if (node instanceof Text || node.nodeType === Node.TEXT_NODE) {
      if (node.nodeValue?.trim()) out.push({ node: node as Text });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) return;
    for (const name of SPOKEN) if (el.hasAttribute(name)) out.push({ node: el, name });
    el.childNodes.forEach(visit);
  };
  visit(root.body);
  return out;
}

/**
 * Every line of text is a woven label sewn along its top edge. To change the language the label
 * turns over: the back of the weave is already in the other one.
 */
export class Tongue {
  /** Collected before any script touches the page: later the texts may hold numbers and names. */
  private readonly mine = pieces(document);
  private readonly twins = new Map<Lang, Promise<Document>>();
  private turning = false;
  /** The label starts to turn over. */
  onTurn: () => void = () => undefined;

  constructor() {
    document.addEventListener('click', (e) => {
      const link =
        e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-lang]') : null;
      if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      void this.turn(link.hreflang as Lang, link.href, true);
    });
    for (const type of ['pointerover', 'focusin'] as const)
      document.addEventListener(type, (e) => {
        const link =
          e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-lang]') : null;
        if (link) void this.fetch(link.hreflang as Lang, link.href).catch(() => undefined);
      });
    addEventListener('popstate', () => {
      const lang = langOf(location.pathname);
      if (lang !== document.documentElement.lang) void this.turn(lang, location.href, false);
    });
    const idle = window.requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 2500));
    idle(() => {
      const link = document.querySelector<HTMLAnchorElement>('a[data-lang]');
      if (link) void this.fetch(link.hreflang as Lang, link.href).catch(() => undefined);
    });
  }
  private fetch(lang: Lang, href: string): Promise<Document> {
    let job = this.twins.get(lang);
    if (!job) {
      job = fetch(href).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return new DOMParser().parseFromString(await r.text(), 'text/html');
      });
      this.twins.set(lang, job);
      job.catch(() => this.twins.delete(lang));
    }
    return job;
  }

  private async turn(lang: Lang, href: string, push: boolean): Promise<void> {
    if (this.turning) return;
    this.turning = true;
    try {
      const twin = await this.fetch(lang, href);
      const theirs = pieces(twin);
      if (theirs.length !== this.mine.length) throw new Error('the two pages do not match');
      this.onTurn();
      await this.flip(theirs, () => {
        const html = document.documentElement;
        html.lang = lang;
        document.title = twin.title;
        for (const q of [
          'meta[name=description]',
          'meta[property="og:title"]',
          'meta[property="og:description"]',
        ]) {
          const text = twin.querySelector(q)?.getAttribute('content');
          if (text) document.querySelector(q)?.setAttribute('content', text);
        }
        write('lang', lang);
        // relative links on the new texts are counted from the new address
        const url = new URL(href);
        url.searchParams.delete('lang');
        if (push) history.pushState(null, '', url);
        document
          .querySelector('link[rel=alternate]')
          ?.setAttribute(
            'href',
            twin.querySelector('link[rel=alternate]')?.getAttribute('href') ?? './',
          );
      });
    } catch {
      location.href = href;
    } finally {
      this.turning = false;
    }
    // somebody may have pressed Back while the labels were still in the air
    const now = langOf(location.pathname);
    if (now !== document.documentElement.lang) void this.turn(now, location.href, false);
  }

  private async flip(theirs: readonly Piece[], middle: () => void): Promise<void> {
    const labels = new Map<Element, (() => void)[]>();
    const rest: (() => void)[] = [];
    this.mine.forEach(({ node, name }, i) => {
      const other = theirs[i];
      if (!other) return;
      const swap = (): void => {
        if (name && node instanceof Element && other.node instanceof Element)
          node.setAttribute(name, other.node.getAttribute(name) ?? '');
        else if (node instanceof Text) node.nodeValue = other.node.nodeValue;
      };
      const label =
        name || !(node instanceof Text)
          ? null
          : node.parentElement?.closest(
              'h1, h2, p, a, button, legend, th, td, dt, dd, summary, label',
            );
      if (!label) return void rest.push(swap);
      const list = labels.get(label) ?? [];
      list.push(swap);
      labels.set(label, list);
    });
    const seen: { el: HTMLElement; swaps: (() => void)[]; top: number }[] = [];
    for (const [el, swaps] of labels) {
      const r = el.getBoundingClientRect();
      const shown =
        r.width > 2 &&
        r.bottom > -40 &&
        r.top < innerHeight + 40 &&
        el instanceof HTMLElement &&
        !still();
      if (shown) seen.push({ el, swaps, top: r.top });
      else rest.push(...swaps);
    }
    seen.sort((a, b) => a.top - b.top);
    middle();
    rest.forEach((fn) => fn());
    if (!seen.length) return tellLanguage();
    await Promise.all(
      seen.map(async ({ el, swaps }, i) => {
        const delay = Math.min(240, (i / seen.length) * 240);
        const hinge = { transformOrigin: '50% 0' };
        await el.animate(
          [
            { ...hinge, transform: 'perspective(600px) rotateX(0)' },
            { ...hinge, transform: 'perspective(600px) rotateX(-90deg)' },
          ],
          { duration: HALF, delay, easing: 'cubic-bezier(.55,0,.9,.5)', fill: 'forwards' },
        ).finished;
        swaps.forEach((fn) => fn());
        if (i === seen.length - 1 || i === 0) tellLanguage();
        el.getAnimations().forEach((a) => a.cancel());
        await el.animate(
          [
            { ...hinge, transform: 'perspective(600px) rotateX(90deg)' },
            { ...hinge, transform: 'perspective(600px) rotateX(-9deg)', offset: 0.7 },
            { ...hinge, transform: 'perspective(600px) rotateX(0)' },
          ],
          { duration: HALF * 1.5, easing: 'cubic-bezier(.2,.7,.1,1)' },
        ).finished;
      }),
    );
    tellLanguage();
  }
}
