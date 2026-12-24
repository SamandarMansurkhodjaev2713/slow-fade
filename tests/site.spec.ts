import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const PAGES = ['', 'straight.html', 'mill.html', 'care.html', 'order.html', '404.html'];

/** Errors of the page itself: nothing may be written to the console on any path. */
function errors(page: Page): string[] {
  const list: string[] = [];
  page.on('console', (m) => {
    // Safari's engine says this of a font that is on the screen whenever the machine is busy
    if (/was preloaded using link preload/.test(m.text())) return;
    if (['error', 'warning'].includes(m.type())) list.push(m.text());
  });
  page.on('pageerror', (e) => list.push(e.message));
  return list;
}
const ready = (page: Page) =>
  page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, {
    timeout: 20_000,
  });

test('a pair is chosen, ordered and paid for', async ({ page }) => {
  const seen = errors(page);
  await page.goto('straight.html');
  await page.locator('label.weight', { hasText: '21 oz' }).click();
  await expect(page.getByRole('radio', { name: '21 oz' })).toBeChecked();
  await page.locator('label.size', { hasText: '34' }).first().click();
  await page.locator('[data-add]').click();
  await page.locator('[data-after] a').click();
  await expect(page.locator('.lines li')).toHaveCount(1);

  await page.locator('[data-pay]').click();
  await expect(page.locator('#name')).toBeFocused();
  await expect(page.locator('#name')).toHaveAttribute('aria-invalid', 'true');
  await page.fill('#name', 'Ada Miller');
  await page.fill('#email', 'ada@example');
  await page.fill('#address', '12 Mill Lane, Bolton');
  await page.locator('[data-pay]').click();
  await expect(page.locator('#email')).toBeFocused();
  await page.fill('#email', 'ada@example.com');

  await page.locator('.order details summary').click();
  await page.locator('[data-decline]').check();
  await page.locator('[data-pay]').click();
  await expect(page.locator('[data-pay-error]')).not.toBeEmpty({ timeout: 4000 });
  await page.locator('[data-pay]').click();
  await expect(page.locator('.done')).toBeFocused({ timeout: 4000 });
  expect(seen).toEqual([]);
});

test('the same path works from the keyboard alone', async ({ page, browserName, isMobile }) => {
  test.skip(browserName === 'webkit' || isMobile, 'Tab order there depends on a system setting');
  await page.goto('straight.html');
  await page.locator('input[name=w]:checked').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('[data-add]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/order\.html/);
  await expect(page.locator('.lines li')).toHaveCount(1);
});

test('the menu is a dialog that gives the focus back', async ({ page }) => {
  await page.goto('care.html');
  const button = page.locator('[data-menu]');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.lining nav a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.seam')).toBeHidden();
  await expect(button).toBeFocused();
});

test('the language turns over without a reload and keeps the form', async ({ page }) => {
  const seen = errors(page);
  await page.goto('straight.html');
  await page.locator('[data-add]').click();
  await page.goto('order.html');
  await page.fill('#name', 'Ada Miller');
  await page.evaluate(() => Object.assign(window, { kept: 1 }));
  await page.locator('header [data-lang]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveURL(/\/ru\/order\.html$/);
  await expect(page.locator('h1')).toHaveText('Заказ');
  await expect(page.locator('#name')).toHaveValue('Ada Miller');
  expect(await page.evaluate(() => 'kept' in window)).toBe(true);
  await page.goBack();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveText('Your order');
  expect(seen).toEqual([]);
});

test('the hole is darned from the keyboard', async ({ page }) => {
  await page.goto('404.html');
  await ready(page);
  const lay = page.locator('[data-lay]');
  for (let i = 0; i < 15; i++) await lay.click();
  await expect(lay).toBeHidden();
  await expect(page.locator('[data-how]')).toHaveText('Good as new. Better, really.');
});

test('a mark on the cloth is still there next time', async ({ page, isMobile }) => {
  test.skip(isMobile, 'moves a mouse');
  await page.goto('./');
  await ready(page);
  await page.waitForFunction(() => document.documentElement.classList.contains('woven'));
  await page.mouse.move(300, 420);
  await page.mouse.move(700, 440, { steps: 20 });
  await page.waitForTimeout(500);
  await expect(page.locator('[data-hint]')).toHaveText('You just left a mark. It stays.');
  await page.reload();
  await expect(page.locator('[data-hint]')).toHaveText('Your marks are still here.');
});

for (const lang of ['', 'ru/'])
  for (const path of PAGES)
    test(`no barriers on /${lang}${path}`, async ({ page }) => {
      const seen = errors(page);
      await page.goto(`${lang}${path}?lang=${lang ? 'ru' : 'en'}`);
      await page.waitForTimeout(600);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(wide).toBeLessThanOrEqual(0);
      expect(seen).toEqual([]);
    });

test('without WebGL the page is a printed one', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      return type.startsWith('webgl')
        ? null
        : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof get;
  });
  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/live/);
  await page.locator('.s1').scrollIntoViewIfNeeded();
  await expect(page.locator('.s1 h2')).toBeVisible();
});

test('closed storage changes nothing', async ({ page }) => {
  const seen = errors(page);
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage'])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException('denied', 'SecurityError');
        },
      });
  });
  await page.goto('./');
  await ready(page);
  await page.goto('straight.html');
  await page.locator('[data-add]').click();
  await expect(page.locator('[data-after] a')).toBeVisible();
  expect(seen).toEqual([]);
});

test('three cuts are one pair, and a leg turns one into another', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => document.documentElement.classList.contains('live'), null, {
    timeout: 20_000,
  });
  await page.evaluate(() => {
    const r = document.querySelector('#cuts')?.getBoundingClientRect();
    if (r) scrollTo({ top: r.top + scrollY + (r.height - innerHeight) / 2, behavior: 'instant' });
  });
  const tape = page.locator('[data-hems]');
  await tape.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#wide')).toBeVisible();
  await expect(page.locator('#straight')).toBeHidden();
  await expect(tape).toHaveAttribute('aria-valuetext', /56/);
  await expect(page.locator('.inside .go')).toHaveAttribute('href', './wide.html');
});

test('words stand wherever the page is thrown', async ({ page }) => {
  const seen = errors(page);
  await page.goto('');
  await ready(page);
  for (const place of ['label', 'm0', 'why', 'm6', 'cuts', 'm18', 'm24', 'm12']) {
    await page.evaluate((name) => {
      const stop = document.querySelector(`[data-at=${name}]`);
      if (!stop) throw new Error(name);
      const { top, height } = stop.getBoundingClientRect();
      scrollTo({ top: top + scrollY + (height - innerHeight) / 2, behavior: 'instant' });
    }, place);
    const words = page.locator(`[data-at=${place}] .words`);
    await expect(words).toHaveCSS('opacity', '1');
    await expect(words).toBeInViewport({ ratio: 0.9 });
    await expect(page.locator('.stop .words:not(.off)')).toHaveCount(1);
  }
  expect(seen).toEqual([]);
});

test('going down and going up, the same words stand at the same height of the page', async ({
  page,
}) => {
  test.slow();
  await page.goto('');
  await ready(page);
  const read = (shares: readonly number[]): Promise<string[]> =>
    page.evaluate(async (list) => {
      const seen: string[] = [];
      for (const share of list) {
        const way = document.documentElement.scrollHeight - innerHeight;
        scrollTo({ top: way * share, behavior: 'instant' });
        await new Promise((done) => setTimeout(done, 300));
        // a slow machine may still be bringing them in: what counts is what stands there in the end
        await Promise.allSettled(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
            .map((a) => a.finished),
        );
        const words = [...document.querySelectorAll<HTMLElement>('.stop')].filter((stop) => {
          const el = stop.querySelector('.words');
          return el && Number(getComputedStyle(el).opacity) > 0.95;
        });
        seen.push(words.map((stop) => stop.dataset['at']).join());
      }
      return seen;
    }, shares);
  const shares = Array.from({ length: 51 }, (_, i) => i / 50);
  const down = await read(shares);
  const up = await read([...shares].reverse());
  expect(up.reverse()).toEqual(down);
  // every place is met on the way, one at a time
  expect([...new Set(down)].filter(Boolean)).toEqual([
    'm0',
    'm6',
    'm12',
    'm18',
    'm24',
    'why',
    'cuts',
    'label',
  ]);
});
