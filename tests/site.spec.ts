import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { noCard } from './card';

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
/** Waits for the picture, and says whether it is drawn: without a graphics card the page is a printed one. */
const ready = async (page: Page): Promise<boolean> => {
  const state = await page.waitForFunction(
    () => /\b(ready|flat)\b/.exec(document.documentElement.className)?.[0],
    null,
    { timeout: 20_000 },
  );
  return (await state.jsonValue()) === 'ready';
};
const PRINTED = 'no graphics card here, so the page is a printed one';

/** The machines that run these tests for us have no graphics card. One engine says so itself, the other does not. */
test.beforeEach(async ({ page, browserName }) => {
  if (process.env['CI'] && browserName === 'webkit') await page.addInitScript(noCard);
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

  // from now on the site knows whose pair it is, in both languages, and does not sell it again
  await page.reload();
  await expect(page.locator('.done')).toBeVisible();
  await expect(page.locator('[data-mine-line]')).toContainText('34');
  await page.goto('straight.html');
  await expect(page.locator('.have')).toBeVisible();
  await expect(page.locator('[data-add]')).toBeHidden();
  await page.locator('label.size', { hasText: '36' }).first().click();
  await expect(page.locator('[data-add]')).toBeVisible();
  for (const [address, text] of [
    ['', 'Yours'],
    ['ru/', 'Ваши'],
  ] as const) {
    await page.goto(address);
    await expect(page.locator('.hero .lead')).toContainText(text);
    await expect(page.locator('.cut.own .patch')).toHaveAttribute('href', './order.html');
  }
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
  // the ring round it is for whoever came with the keyboard
  await expect(button).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Enter');
  await expect(page.locator('.lining nav a').first()).toBeFocused();
  await expect(page.locator('.lining nav a').first()).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('outline-style', 'solid');
});

test('the bare lining closes the menu, and so does a finger that pulls the seam together', async ({
  page,
  isMobile,
}) => {
  await page.goto('care.html');
  const [button, dialog] = [page.locator('[data-menu]'), page.locator('dialog.seam')];
  await button.click();
  await page.waitForTimeout(900);
  const { width, height } = page.viewportSize() ?? { width: 390, height: 664 };
  await page.mouse.click(width * 0.92, height * 0.5);
  await expect(dialog).toBeHidden();
  if (!isMobile) return;
  await button.click();
  await page.waitForTimeout(900);
  await dialog.evaluate((el, w) => {
    const send = (type: string, x: number): boolean =>
      el.dispatchEvent(
        new PointerEvent(type, { pointerType: 'touch', clientX: x, clientY: 300, bubbles: true }),
      );
    send('pointerdown', 40);
    for (let x = 60; x < w * 0.8; x += 20) send('pointermove', x);
    send('pointerup', w * 0.8);
  }, width);
  await expect(dialog).toBeHidden();
});

test('the sound is off until it is asked for, and the wish is kept', async ({ page }) => {
  const seen = errors(page);
  await page.goto('care.html');
  const button = page.locator('.top [data-sound]');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  const box = await button.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(43.9);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(seen).toEqual([]);
});

test('a second press while the labels turn is not lost', async ({ page }) => {
  await page.goto('care.html');
  const link = page.locator('.top [data-lang]');
  await link.hover();
  await link.click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await link.click({ force: true });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveText(/[A-Za-z]/);
  expect(await page.evaluate(() => document.getAnimations().length)).toBeLessThan(40);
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

test('a wrong address deep inside opens the page with the hole, in its own language', async ({
  page,
}) => {
  const seen = errors(page);
  const html = await (await page.request.get('404.html')).text();
  await page.route('**/nope/**', (r) =>
    r.fulfill({ status: 404, contentType: 'text/html', body: html }),
  );
  await page.goto('ru/nope/deep');
  await expect(page).toHaveURL(/\/ru\/404\.html$/);
  await expect(page.locator('h1')).toHaveText('Дыра');
  await page.goto('nope/deep');
  await expect(page).toHaveURL(/\d\/404\.html$/);
  await expect(page.locator('h1')).toHaveText('A hole');
  expect(seen.filter((t) => !/404/.test(t))).toEqual([]);
});

test('the page behind the open menu stays where it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'turns a wheel');
  await page.goto('care.html');
  await page.evaluate(() => scrollTo(0, 120));
  await page.locator('[data-menu]').click();
  await page.waitForTimeout(800);
  const from = await page.evaluate(() => scrollY);
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBe(from);
});

test('the hole is darned from the keyboard', async ({ page }) => {
  await page.goto('404.html');
  test.skip(!(await ready(page)), PRINTED);
  const lay = page.locator('[data-lay]');
  for (let i = 0; i < 15; i++) await lay.click();
  await expect(lay).toBeHidden();
  await expect(page.locator('[data-how]')).toHaveText('Good as new. Better, really.');
});

test('a mark on the cloth is still there next time', async ({ page, isMobile }) => {
  test.skip(isMobile, 'moves a mouse');
  await page.goto('./');
  test.skip(!(await ready(page)), PRINTED);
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

test('one press on the pair of the first day leaves a fingertip', async ({ page, isMobile }) => {
  await page.goto('./');
  test.skip(!(await ready(page)), PRINTED);
  await page.evaluate(() => scrollTo({ top: innerHeight * 1.9, behavior: 'instant' }));
  await page.waitForTimeout(1500);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  // somewhere on the thigh: the pair stands in the middle of a phone, and right of it on a wide screen
  const [x, y] = isMobile ? [width * 0.64, height * 0.4] : [width * 0.61, height * 0.42];
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('slow-fade:marks') ?? ''))
    .not.toBe('');
});

test('without WebGL the page is a printed one', async ({ page }) => {
  await page.addInitScript(noCard);
  await page.goto('./');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/live/);
  await page.locator('.s1').scrollIntoViewIfNeeded();
  await expect(page.locator('.s1 h2')).toBeVisible();
});

test('files that never come leave printed pictures, and the place is kept', async ({ page }) => {
  test.slow();
  await page.route('**/models/**', () => new Promise(() => undefined));
  await page.goto('./');
  await page.evaluate(() => scrollTo({ top: innerHeight * 4, behavior: 'instant' }));
  await expect(page.locator('html')).toHaveClass(/flat/, { timeout: 25_000 });
  await expect(page.locator('html')).not.toHaveClass(/live/);
  await page.locator('.s1').scrollIntoViewIfNeeded();
  await expect(page.locator('.s1 h2')).toBeInViewport();
});

test('every switch at the foot of the page answers in words', async ({ page }) => {
  await page.goto('care.html');
  const said = page.locator('[data-said]');
  await page.locator('[data-fresh]').click();
  await expect(said).toHaveText(/raw already/);
  await expect(page.locator('.ask')).toBeHidden();
  await page.locator('[data-stop]').click();
  await expect(said).toHaveText(/fixed/);
  await expect(page.locator('[data-stop]')).toHaveText('Let it fade');
  await page.locator('[data-stop]').click();
  await expect(said).toHaveText(/fades again/);
});

test('two quick presses are one pair, and the form waits for whoever leaves', async ({ page }) => {
  await page.goto('straight.html');
  await page.locator('[data-add]').dblclick();
  await page.locator('[data-after] a').click();
  await expect(page.locator('.count output')).toHaveText('1');
  await page.fill('#name', 'Ada Miller');
  await page.goto('wide.html');
  await page.goto('order.html');
  await expect(page.locator('#name')).toHaveValue('Ada Miller');
});

test('a link to the page that is open goes to its top and loads nothing', async ({ page }) => {
  await page.goto('straight.html');
  await page.waitForFunction(() => document.documentElement.classList.contains('able'));
  await page.evaluate(() => {
    document.documentElement.dataset['same'] = 'yes';
    scrollTo({ top: 300, behavior: 'instant' });
  });
  await page.locator('.tabs a[aria-current]').dispatchEvent('click');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('html')).toHaveAttribute('data-same', 'yes');
});

test('Back leads to the place that was left, even if the page is loaded anew', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.evaluate(() =>
    scrollTo({ top: document.documentElement.scrollHeight * 0.75, behavior: 'instant' }),
  );
  await page.waitForTimeout(1200);
  const down = await page.evaluate(() => scrollY);
  await page.goto('care.html');
  await page.goBack();
  await ready(page);
  await expect.poll(() => page.evaluate((y) => Math.abs(scrollY - y), down)).toBeLessThanOrEqual(4);
});

test('a button pressed before the scripts have come is not lost', async ({ page }) => {
  let go: () => void = () => undefined;
  const wait = new Promise<void>((done) => (go = done));
  await page.route('**/assets/main-*.js', async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto('care.html', { waitUntil: 'commit' });
  await page.locator('[data-menu]').click();
  go();
  await expect(page.locator('dialog.seam')).toBeVisible();
});

test('a pair put on the list is answered beside the button, in the header and in the next tab', async ({
  page,
  context,
}) => {
  await page.goto('order.html');
  const next = await context.newPage();
  await next.goto('wide.html');
  await next.waitForFunction(() => document.documentElement.classList.contains('able'));
  await next.locator('[data-add]').click();
  await expect(next.locator('[data-after] a')).toBeInViewport({ ratio: 1 });
  if (await next.locator('.top .start').isVisible())
    await expect(next.locator('.top .start')).toHaveAttribute('data-pairs', '1');
  await expect(page.locator('.lines li')).toHaveCount(1);
});

test('own measures unfold into fields that can be reached', async ({ page }) => {
  await page.goto('straight.html');
  await expect(page.locator('#own-waist')).toBeHidden();
  await page.locator('.own summary').click();
  await page.locator('#own-waist').click();
  await page.keyboard.type('43');
  await expect(page.locator('[data-advice]')).toContainText('Take ');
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
  test.skip(!(await ready(page)), PRINTED);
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

test('the cuts are one press away in the menu, and one link away from another page', async ({
  page,
}) => {
  await page.goto('');
  await ready(page);
  await page.locator('[data-menu]').click();
  await page.locator('.lining nav a').first().click();
  await expect(page.locator('dialog.seam')).toBeHidden();
  await expect(page.locator('#straight')).toBeInViewport();
  await expect(page.locator('#straight')).toBeFocused();
  await expect(page).toHaveURL(/#straight$/);
  await page.goto('care.html');
  await page.locator('[data-menu]').click();
  await page.locator('.lining nav a').first().click();
  await ready(page);
  await expect(page.locator('#cuts .words')).toHaveCSS('opacity', '1');
  await expect(page.locator('#straight h2')).toBeInViewport();
});

test('words stand wherever the page is thrown', async ({ page }) => {
  const seen = errors(page);
  await page.goto('');
  test.skip(!(await ready(page)), PRINTED);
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
  test.skip(!(await ready(page)), PRINTED);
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

test('a link sent to a friend brings its picture along', async ({ request, baseURL }) => {
  for (const page of ['', 'ru/', 'taper.html', 'ru/care.html']) {
    const html = await (await request.get(new URL(page, baseURL).href)).text();
    expect(html).toMatch(/property="og:image" content="https:\/\/[^"]+\/cover\.jpg"/);
    expect(html).toContain('content="summary_large_image"');
  }
  const cover = await request.get(new URL('cover.jpg', baseURL).href);
  expect(cover.headers()['content-type']).toContain('image/jpeg');
  expect((await cover.body()).length).toBeLessThan(300_000);
});
