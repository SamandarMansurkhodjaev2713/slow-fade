import { expect, type Page, test } from '@playwright/test';
import { noCard } from './card';

/**
 * Text over the picture is checked against the pixels that are really behind it: the words are made
 * transparent, the frame is taken, and the worst two per cent of the pixels under each line count.
 */
async function worst(page: Page): Promise<string[]> {
  const lines = await page.evaluate(() => {
    const out: { text: string; color: string; large: boolean; box: number[] }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode as Text;
      const el = node.parentElement;
      if (
        !node.nodeValue?.trim() ||
        !el ||
        el.closest('h1, .month, .patch, dialog, noscript, script, .foot')
      )
        continue;
      let shown = 1;
      for (let e: Element | null = el; e; e = e.parentElement)
        shown *= Number(getComputedStyle(e).opacity);
      const style = getComputedStyle(el);
      if (shown < 0.95 || style.visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        // cut off by a box it sits in, or only there to be read aloud
        let cut = false;
        for (let e: Element | null = el; e && !cut; e = e.parentElement) {
          const box = getComputedStyle(e);
          if (box.clipPath !== 'none') cut = true;
          if (box.overflowX === 'visible') continue;
          const b = e.getBoundingClientRect();
          cut ||= r.right > b.right + 1 || r.left < b.left - 1;
        }
        if (cut || r.width < 4 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth)
          continue;
        const size = parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        out.push({
          text: node.nodeValue.trim().slice(0, 40),
          color: style.color,
          large,
          box: [r.left, r.top, r.width, r.height],
        });
      }
    }
    return out;
  });
  const style = await page.addStyleTag({
    content: '* { color: transparent !important; transition: none !important; }',
  });
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
  await style.evaluate((s: Element) => s.remove());
  return page.evaluate(
    async ({ lines, shot }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const g = new OffscreenCanvas(image.width, image.height).getContext('2d', {
        willReadFrequently: true,
      });
      if (!g) return ['no canvas'];
      g.drawImage(image, 0, 0);
      const light = (c: ArrayLike<number>, at = 0): number =>
        [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
          const v = (c[at + i] ?? 0) / 255;
          return sum + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        }, 0);
      return lines.flatMap(({ text, color, large, box: [x = 0, y = 0, w = 1, h = 1] }) => {
        const ink = light((color.match(/[\d.]+/g) ?? []).map(Number));
        const { data } = g.getImageData(x, y, w, h);
        const all: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const back = light(data, i);
          all.push((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05));
        }
        all.sort((a, b) => a - b);
        const low = all[Math.floor(all.length * 0.02)] ?? 0;
        return low < (large ? 4.5 : 7) ? [`${text}: ${low.toFixed(2)}`] : [];
      });
    },
    { lines, shot },
  );
}

for (const lang of ['', 'ru/'])
  test(`words are readable in every scene, /${lang}`, async ({ page, browserName }) => {
    test.skip(
      browserName === 'webkit' && !test.info().project.name.includes('phone'),
      'one engine is enough for pixels',
    );
    test.setTimeout(120_000);
    if (process.env['CI'] && browserName === 'webkit') await page.addInitScript(noCard);
    await page.addInitScript(() => sessionStorage.setItem('slow-fade:woven', '1'));
    await page.goto(`${lang}?lang=${lang ? 'ru' : 'en'}`);
    await page.waitForFunction(
      () => /\b(ready|flat)\b/.test(document.documentElement.className),
      null,
      {
        timeout: 20_000,
      },
    );
    const bad: string[] = [];
    for (const place of ['cloth', 'm0', 'm6', 'm12', 'm18', 'm24', 'why', 'cuts', 'label']) {
      await page.evaluate((at) => {
        const r = document.querySelector(`[data-at="${at}"]`)?.getBoundingClientRect();
        if (r)
          scrollTo({
            top: at === 'cloth' ? 0 : r.top + scrollY + (r.height - innerHeight) / 2,
            behavior: 'instant',
          });
      }, place);
      await page.waitForTimeout(1500);
      bad.push(...(await worst(page)).map((line) => `${place} / ${line}`));
    }
    for (const path of ['straight.html', 'mill.html', '404.html']) {
      await page.goto(`${lang}${path}`);
      await page.waitForFunction(
        () => /\b(ready|flat)\b/.test(document.documentElement.className),
        null,
        {
          timeout: 20_000,
        },
      );
      await page.waitForTimeout(700);
      bad.push(...(await worst(page)).map((line) => `${path} / ${line}`));
    }
    expect(bad).toEqual([]);
  });
