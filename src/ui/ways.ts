/** Links inside the site: the page behind one is on its way before the finger is lifted. */
const inside = (e: Event): HTMLAnchorElement | null => {
  const link = e.target instanceof Element ? e.target.closest('a') : null;
  return link && link.origin === location.origin && !link.dataset['lang'] ? link : null;
};
const plain = (path: string): string => path.replace(/index\.html$/, '');
const isHere = (link: HTMLAnchorElement): boolean =>
  plain(link.pathname) === plain(location.pathname);

export function startWays(): void {
  const asked = new Set<string>();
  const ahead = (e: Event): void => {
    const link = inside(e);
    if (!link || isHere(link) || asked.has(link.pathname)) return;
    asked.add(link.pathname);
    // it only warms the store of the browser, so nobody needs to know when it fails
    void fetch(link.href).catch(() => undefined);
  };
  for (const type of ['pointerover', 'pointerdown', 'focusin'] as const)
    document.addEventListener(type, ahead, { passive: true });

  // a browser that loads the page anew on the way back finds it too short to go where it was left
  let rest = 0;
  const keep = (): void => {
    clearTimeout(rest);
    const state = (history.state ?? {}) as object;
    try {
      history.replaceState({ ...state, y: Math.round(scrollY) }, '');
    } catch {
      // too often, says one of the browsers; the next rest will do
    }
  };
  addEventListener(
    'scroll',
    () => {
      clearTimeout(rest);
      rest = window.setTimeout(keep, 400);
    },
    { passive: true },
  );

  document.addEventListener('click', (e) => {
    const link = inside(e);
    if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!isHere(link)) {
      // on a slow line the link stays pressed until the next page is there
      link.classList.add('going');
      keep();
      addEventListener('pagehide', () => link.classList.remove('going'), { once: true });
      return;
    }
    // the very page that is open: up to its top, and nothing is loaded again
    if (link.hash || link.search) return;
    e.preventDefault();
    scrollTo({ top: 0, behavior: 'instant' });
  });
}

/** Where the page was left, if it was left and has been loaded anew. Whoever has moved since stays. */
const [came] = performance.getEntriesByType('navigation');
const left =
  came instanceof PerformanceNavigationTiming && came.type !== 'navigate'
    ? (history.state as { y?: unknown } | null)?.y
    : null;
let moved = false;
for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const)
  addEventListener(type, () => (moved = true), { once: true, passive: true });
/** Goes there, and once more when the letters have come: they may change the height of what is above. */
export function backToPlace(): boolean {
  const go = (): boolean => {
    if (typeof left !== 'number' || moved) return false;
    scrollTo({ top: left, behavior: 'instant' });
    return true;
  };
  void document.fonts.ready.then(go);
  return go();
}
