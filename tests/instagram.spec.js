// @ts-check
const path = require('path');
const fs = require('fs');
const base = require('@playwright/test');
const { buildMock, COLLECTIONS, FIRST_PAGE } = require('./mock-instagram');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// What the manifest injects on instagram.com, in manifest order.
const CONTENT_JS = read('core.js') + '\n' + read('instagram.js');
const CONTENT_CSS = read('core.css') + '\n' + read('instagram.css');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const URL = 'https://www.instagram.com/';

// Independent reference implementation of the matching rule.
const fold = (s) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
const expected = (q) => {
  const terms = fold(q).split(' ').filter(Boolean);
  return COLLECTIONS.filter((p) => terms.every((t) => fold(p).includes(t)));
};

const test = base.test.extend({
  engine: ['chromium', { option: true }],
  mockOptions: [{}, { option: true }],
  ig: async ({ engine, mockOptions }, use) => {
    let context;
    let browser;
    if (engine === 'chromium') {
      context = await base.chromium.launchPersistentContext('', {
        channel: 'chromium',
        headless: true,
        viewport: { width: 1280, height: 800 },
        args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
      });
    } else {
      browser = await base.firefox.launch({ headless: true });
      context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await context.addInitScript({
        content: `(() => {
          const css = ${JSON.stringify(CONTENT_CSS)};
          const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); };
          if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true });
        })();\n${CONTENT_JS}`,
      });
    }
    let html = buildMock(mockOptions);
    await context.route('**/*', (route) => {
      if (route.request().url() === URL) {
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
      }
      return route.abort();
    });
    const page = context.pages()[0] || (await context.newPage());
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('console.error: ' + m.text());
    });
    await page.goto(URL);
    const input = page.locator('.typeforsave-input');
    const api = {
      page,
      input,
      setMock: (opts) => { html = buildMock({ ...mockOptions, ...opts }); },
      /** Hover the save button, then move into the popup (as a user would). */
      open: async () => {
        await page.hover('#mock-ig-save');
        await page.locator('#mock-ig-card').waitFor();
        await page.hover('#mock-ig-card h4');
        await base.expect(input).toBeFocused();
      },
      results: () => page.$$eval('.typeforsave-ig-option', (o) => o.map((x) => x.textContent)),
      /** Results once the background read of the whole list (all pages) has finished. */
      settledResults: async () => {
        // aria-busy goes false once every page of the real list has been read.
        await base.expect(page.locator('.typeforsave-ig-results[data-show]')).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 });
        return page.$$eval('.typeforsave-ig-option', (o) => o.map((x) => x.textContent));
      },
      saved: () => page.evaluate(() => window.__igSaved),
      hotkeys: () => page.evaluate(() => window.__hotkeys),
    };
    await use(api);
    base.expect(errors, 'console errors').toEqual([]);
    // Closing the page first keeps a loaded-extension Chromium from stalling on context close.
    await page.close().catch(() => {});
    await context.close();
    if (browser) await browser.close();
  },
});
const { expect } = base;

test.describe('TypeForSave on Instagram\'s Collections popup', () => {
  test('bar sits between the header and the list and is focused on open', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    const layout = await page.evaluate(() => {
      const bar = document.querySelector('.typeforsave-bar');
      const input = document.querySelector('.typeforsave-input');
      return {
        next: bar.nextElementSibling && bar.nextElementSibling.tagName,
        bars: document.querySelectorAll('.typeforsave-bar').length,
        role: input.getAttribute('role'),
        label: input.getAttribute('aria-label'),
        placeholder: input.getAttribute('placeholder'),
        controls: document.getElementById(input.getAttribute('aria-controls')).getAttribute('role'),
      };
    });
    expect(layout).toEqual({
      next: 'HR', bars: 1, role: 'combobox', label: 'Search collections', placeholder: 'Search collections', controls: 'listbox',
    });
  });

  test('finds collections from every page of the virtual list, case and accent insensitive', async ({ ig }) => {
    await ig.open();
    await ig.page.keyboard.type('bauhaus');
    // Index 85 – only exists after Instagram loads the second page.
    expect(await ig.settledResults()).toEqual(['Bauhaus posters']);
    expect(await ig.page.evaluate(() => window.__loaded())).toBe(COLLECTIONS.length);
    for (const q of ['zemelapiai', 'LODZ', 'strasse', 'krakow', 'learn japan', 'japan learn', 'ph', 'e']) {
      await ig.input.fill(q);
      expect(await ig.results(), q).toEqual(expected(q));
    }
    expect(await ig.page.evaluate(() => window.__loaded())).toBe(COLLECTIONS.length);
    expect(FIRST_PAGE).toBeLessThan(COLLECTIONS.length);
  });

  test('highlights the matched letters with <mark> and copies the thumbnail', async ({ ig }) => {
    await ig.open();
    await ig.page.keyboard.type('tea');
    await ig.settledResults();
    const first = await ig.page.$eval('.typeforsave-ig-option', (o) => ({
      marks: [...o.querySelectorAll('mark')].map((m) => m.textContent),
      thumb: getComputedStyle(o.querySelector('.typeforsave-ig-thumb')).backgroundImage.slice(0, 19),
    }));
    expect(first.marks).toEqual(['Tea']);
    expect(first.thumb).toBe('url("data:image/svg');
  });

  test('Enter saves to the selected collection through Instagram\'s own row', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('bauhaus');
    await ig.settledResults();
    await page.keyboard.press('Enter');
    await expect.poll(ig.saved).toEqual(['Bauhaus posters']);
    // The query is selected, ready for the next search.
    expect(await ig.input.evaluate((i) => [i.selectionStart, i.selectionEnd])).toEqual([0, 7]);
  });

  test('arrow keys move the selection; aria-activedescendant follows', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('s');
    const all = await ig.settledResults();
    expect(all.length).toBeGreaterThan(3);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    const active = await page.evaluate(() => {
      const id = document.querySelector('.typeforsave-input').getAttribute('aria-activedescendant');
      const el = document.getElementById(id);
      return { text: el.textContent, selected: el.getAttribute('aria-selected'), marked: el.hasAttribute('data-active') };
    });
    expect(active).toEqual({ text: all[1], selected: 'true', marked: true });
    await page.keyboard.press('Enter');
    await expect.poll(ig.saved).toEqual([all[1]]);
  });

  test('clicking a result saves to that collection', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('ski');
    await ig.settledResults();
    await page.click('.typeforsave-ig-option >> text=Ski trips');
    await expect.poll(ig.saved).toEqual(['Ski trips']);
  });

  test('no match: empty state, then Enter opens New collection prefilled', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('Brand new list');
    expect(await ig.settledResults()).toEqual([]);
    await expect(page.locator('.typeforsave-empty.typeforsave-ig .typeforsave-empty-title')).toHaveText('No collections match “Brand new list”');
    await expect(page.locator('.typeforsave-empty.typeforsave-ig')).toHaveAttribute('role', 'status');
    await page.keyboard.press('Enter');
    await expect(page.locator('input[name="collectionName"]')).toHaveValue('Brand new list');
    await expect(page.locator('input[name="collectionName"]')).toBeFocused();
  });

  test('typing never reaches Instagram\'s key handlers; Esc clears the query', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('j k l');
    await page.keyboard.press('Escape');
    await expect(ig.input).toHaveValue('');
    expect(await ig.hotkeys()).toEqual([]);
    expect(await page.$eval('.typeforsave-ig-results', (r) => r.hasAttribute('data-show'))).toBe(false);
    // The real list is back.
    expect(await page.$eval('[data-typeforsave-ig-covered]', () => true).catch(() => false)).toBe(false);
  });

  test('the real list keeps its scroll position and is left as it was', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.$eval('.x1scroll', (s) => { s.scrollTop = 300; });
    await page.waitForTimeout(100);
    await page.keyboard.type('a');
    await ig.settledResults();
    await page.keyboard.press('Escape');
    const s = await page.$eval('.x1scroll', (x) => ({ top: x.scrollTop, attrs: x.getAttributeNames(), style: x.getAttribute('style') }));
    expect(s.top).toBe(300);
    expect(s.attrs.filter((a) => a.startsWith('data-typeforsave'))).toEqual([]);
    expect(s.style || '').not.toContain('typeforsave');
  });

  test('closing the popup removes the bar; reopening starts fresh', async ({ ig }) => {
    const { page } = ig;
    await ig.open();
    await page.keyboard.type('cats');
    await page.mouse.move(5, 5);
    await expect(page.locator('#mock-ig-card')).toHaveCount(0);
    await expect(page.locator('.typeforsave-bar')).toHaveCount(0);
    await ig.open();
    await expect(ig.input).toHaveValue('');
    await expect(page.locator('.typeforsave-bar')).toHaveCount(1);
  });

  test('does not steal focus from a comment being typed', async ({ ig }) => {
    const { page } = ig;
    await page.click('#mock-ig-comment');
    await page.keyboard.type('nice');
    await page.hover('#mock-ig-save');
    await page.locator('.typeforsave-bar').waitFor();
    await expect(page.locator('#mock-ig-comment')).toBeFocused();
    await page.keyboard.type('!');
    await expect(page.locator('#mock-ig-comment')).toHaveValue('nice!');
    await expect(ig.input).toHaveValue('');
  });

  for (const theme of ['dark', 'light']) {
    test(`screenshots – ${theme}`, async ({ ig, engine }) => {
      const { page } = ig;
      if (theme === 'light') {
        ig.setMock({ theme: 'light' });
        await page.reload();
      }
      await ig.open();
      const card = page.locator('#mock-ig-card');
      fs.mkdirSync(SHOTS, { recursive: true });
      await card.screenshot({ path: path.join(SHOTS, `instagram-${engine}-${theme}-open.png`) });
      await page.keyboard.type('ph');
      await ig.settledResults();
      await card.screenshot({ path: path.join(SHOTS, `instagram-${engine}-${theme}-filtered.png`) });
      await ig.input.fill('Brand new list');
      await ig.settledResults();
      await card.screenshot({ path: path.join(SHOTS, `instagram-${engine}-${theme}-empty.png`) });
      // Colours follow Instagram's own theme variables.
      const c = await page.$eval('.typeforsave-input', (i) => getComputedStyle(i).color);
      expect(c).toBe(theme === 'dark' ? 'rgb(245, 245, 245)' : 'rgb(0, 0, 0)');
    });
  }
});

test('instagram.js never uses innerHTML / outerHTML / insertAdjacentHTML / document.write', () => {
  expect(CONTENT_JS).not.toMatch(/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write/);
});
