// @ts-check
const path = require('path');
const fs = require('fs');
const base = require('@playwright/test');
const { buildMock, PLAYLISTS } = require('./mock');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// What the manifest injects on youtube.com, in manifest order.
const CONTENT_JS = read('core.js') + '\n' + read('youtube.js');
const CONTENT_CSS = read('core.css') + '\n' + read('youtube.css');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const URL = 'https://www.youtube.com/watch?v=mock000001';

// Independent reference implementation of the matching rule, used to compute expectations.
const fold = (s) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
const expected = (q) => {
  const terms = fold(q).split(' ').filter(Boolean);
  return PLAYLISTS.filter((p) => terms.every((t) => fold(p).includes(t)));
};

const test = base.test.extend({
  engine: ['chromium', { option: true }],
  mockOptions: [{}, { option: true }],
  // A page with the extension active on the mock youtube.com page.
  yt: async ({ engine, mockOptions, browserName }, use, testInfo) => {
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
      if (route.request().url().startsWith('https://www.youtube.com/watch')) {
        return route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'" },
          body: html,
        });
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
    const api = {
      page,
      errors,
      setMock: (opts) => { html = buildMock({ ...mockOptions, ...opts }); },
      input: page.locator('.typeforsave-input'),
      open: async () => {
        await page.click('#mock-save');
        await base.expect(page.locator('.typeforsave-input')).toBeFocused();
        await page.waitForTimeout(400); // past YouTube's (and our) delayed focus moves
      },
      visibleTitles: () =>
        page.$$eval('toggleable-list-item-view-model, ytd-playlist-add-to-option-renderer', (rows) =>
          rows.filter((r) => getComputedStyle(r).display !== 'none')
            .map((r) => (r.querySelector('.ytListItemViewModelTitle, #label') || r).textContent)),
      hotkeys: () => page.evaluate(() => [...window.__hotkeys, ...window.__captureHotkeys]),
      ddOpen: () => page.$eval('#mock-dropdown', (d) => d.style.display !== 'none'),
    };
    await use(api);
    // No console errors in any test.
    base.expect(errors, 'console errors').toEqual([]);
    await context.close();
    if (browser) await browser.close();
  },
});
const { expect } = base;

test.describe('TypeForSave on the 2025+ Save sheet', () => {
  test('bar sits above the scroll area and is focused on open', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const layout = await page.evaluate(() => {
      const bar = document.querySelector('.typeforsave-bar');
      const sheet = document.querySelector('yt-sheet-view-model');
      return {
        prev: bar.previousElementSibling && bar.previousElementSibling.className,
        next: bar.nextElementSibling && bar.nextElementSibling.className,
        parent: bar.parentElement.tagName.toLowerCase(),
        sheetScrolls: sheet.scrollHeight > sheet.clientHeight + 1,
        role: document.querySelector('.typeforsave-input').getAttribute('role'),
        label: document.querySelector('.typeforsave-input').getAttribute('aria-label'),
        bars: document.querySelectorAll('.typeforsave-bar').length,
      };
    });
    expect(layout.parent).toBe('yt-contextual-sheet-layout');
    expect(layout.prev).toBe('ytContextualSheetLayoutHeaderContainer');
    expect(layout.next).toBe('ytContextualSheetLayoutContentContainer');
    expect(layout.sheetScrolls).toBe(false);
    expect(layout.role).toBe('combobox');
    expect(layout.label).toBe('Search playlists');
    expect(layout.bars).toBe(1);
  });

  test('filters live: substring, case and accent insensitive, multi-word any order', async ({ yt }) => {
    await yt.open();
    for (const q of ['zalgiris', 'lt', 'ne', 'NETHER', 'mix focus', "rock 'n' roll", '  rock   roll ', 'azuol', 'lodz', 'strasse', 'krakow']) {
      await yt.input.fill(q);
      expect(await yt.visibleTitles(), q).toEqual(expected(q));
    }
    await yt.input.fill('zalgiris');
    expect(await yt.visibleTitles()).toEqual(['Žalgiris highlights']);
    await yt.input.fill('gameplays');
    expect(await yt.visibleTitles()).toEqual(['gameplays🎳']);
    await yt.input.fill('ai');
    expect(await yt.visibleTitles()).toContain('AI 🦿');
    await yt.input.fill('ne');
    const ne = await yt.visibleTitles();
    expect(ne).toContain('news 🗞️');
    expect(ne).toContain('Netherlands');
    await yt.input.fill('');
    expect((await yt.visibleTitles()).length).toBe(PLAYLISTS.length);
  });

  test('hides rows with a data attribute and never rewrites YouTube elements', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const before = await page.$$eval('toggleable-list-item-view-model', (r) => r.map((x) => x.querySelector('button').outerHTML));
    await yt.input.type('ne');
    const state = await page.$$eval('toggleable-list-item-view-model', (rows) =>
      rows.map((r) => ({ hidden: r.hasAttribute('data-typeforsave-hidden'), display: getComputedStyle(r).display })));
    expect(state.length).toBe(PLAYLISTS.length);
    for (const s of state) expect(s.display === 'none').toBe(s.hidden);
    await yt.input.fill('');
    const after = await page.$$eval('toggleable-list-item-view-model', (r) => r.map((x) => {
      const b = x.querySelector('button').cloneNode(true);
      b.removeAttribute('id'); // the only attribute TypeForSave adds (aria-activedescendant target)
      return b.outerHTML;
    }));
    expect(after).toEqual(before);
  });

  test('highlights matches with the CSS Custom Highlight API', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('zalgiris');
    const ranges = await page.evaluate(() => {
      const h = CSS.highlights.get('typeforsave-match');
      return h ? [...h].map((r) => r.toString()) : null;
    });
    expect(ranges).toEqual(['Žalgiris']);
    await yt.input.fill('mix focus');
    const r2 = await page.evaluate(() => [...CSS.highlights.get('typeforsave-match')].map((r) => r.toString()).sort());
    expect(r2).toEqual(['Focus', 'Mix']);
    // The title text itself is untouched.
    expect(await page.locator('.ytListItemViewModelTitle', { hasText: 'Deep Focus Mix' }).evaluate((e) => e.childNodes.length)).toBe(1);
  });

  test('arrow keys / PageDown move the selection; first match pre-selected', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('o'); // many matches
    const exp = expected('o');
    const sel = () => page.evaluate(() => {
      const id = document.querySelector('.typeforsave-input').getAttribute('aria-activedescendant');
      const el = id && document.getElementById(id);
      const active = document.querySelectorAll('[data-typeforsave-active]');
      return {
        title: el ? el.querySelector('.ytListItemViewModelTitle').textContent : null,
        activeCount: active.length,
        activeHasBg: active[0] ? getComputedStyle(active[0]).backgroundColor !== 'rgba(0, 0, 0, 0)' : false,
      };
    });
    expect((await sel()).title).toBe(exp[0]);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect((await sel()).title).toBe(exp[2]);
    await page.keyboard.press('ArrowUp');
    const s = await sel();
    expect(s.title).toBe(exp[1]);
    expect(s.activeCount).toBe(1);
    expect(s.activeHasBg).toBe(true);
    await page.keyboard.press('PageDown');
    const afterPage = (await sel()).title;
    expect(exp.indexOf(afterPage)).toBeGreaterThan(1);
    await page.keyboard.press('PageUp');
    expect(exp.indexOf((await sel()).title)).toBeLessThan(exp.indexOf(afterPage));
    // Selection is scrolled into view.
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    const inView = await page.evaluate(() => {
      const a = document.querySelector('[data-typeforsave-active]').getBoundingClientRect();
      const s = document.querySelector('.ytContextualSheetLayoutContentContainer').getBoundingClientRect();
      return a.top >= s.top - 1 && a.bottom <= s.bottom + 1;
    });
    expect(inView).toBe(true);
    await expect(yt.input).toBeFocused();
  });

  test('Enter toggles the selected playlist and selects the input text', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('jazz');
    const pressed = () => page.$eval('button[aria-label="Jazz Classics, Private"]', (b) => b.getAttribute('aria-pressed'));
    expect(await pressed()).toBe('false');
    await page.keyboard.press('Enter');
    expect(await pressed()).toBe('true');
    const selection = await yt.input.evaluate((i) => [i.selectionStart, i.selectionEnd, i.value.length]);
    expect(selection).toEqual([0, 4, 4]);
    expect(await yt.ddOpen()).toBe(true);
    // Next search can be typed straight away (replaces the selected text).
    await page.keyboard.type('cook');
    expect(await yt.input.inputValue()).toBe('cook');
    expect(await yt.visibleTitles()).toEqual(['Cooking']);
    await page.keyboard.press('Enter');
    expect(await page.$eval('button[aria-label="Cooking, Private"]', (b) => b.getAttribute('aria-pressed'))).toBe('true');
  });

  test('YouTube hotkeys do not fire while typing in the field', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await page.keyboard.type('kjfm 0123/');
    expect(await yt.input.inputValue()).toBe('kjfm 0123/');
    expect(await yt.hotkeys()).toEqual([]);
  });

  test('typing anywhere in the open dialog goes into the field (no hotkeys)', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    // Focus a row button, as YouTube does / as after a mouse click.
    await page.focus('button[aria-label="Cooking, Private"]');
    await expect(page.locator('button[aria-label="Cooking, Private"]')).toBeFocused();
    await page.keyboard.type('kjm');
    await expect(yt.input).toBeFocused();
    expect(await yt.input.inputValue()).toBe('kjm');
    // Focus on the page body.
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Backspace');
    await page.keyboard.type('f5');
    expect(await yt.input.inputValue()).toBe('kjf5');
    expect(await yt.hotkeys()).toEqual([]);
    // Space on a focused (visible) row button still activates it natively (not redirected).
    await page.keyboard.press('Escape'); // clear query: all rows visible again
    const cooking = page.locator('button[aria-label="Cooking, Private"]');
    await cooking.focus();
    await expect(cooking).toBeFocused();
    await page.keyboard.press('Space');
    expect(await yt.input.inputValue()).toBe('');
    await expect(cooking).toHaveAttribute('aria-pressed', 'true');
    // Typing from the page body (nothing focused) also lands in the field.
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.type('jazz');
    expect(await yt.visibleTitles()).toEqual(['Jazz Classics']);
    // Only the deliberate Space-on-a-button passed through (the mock's fake hotkey logs it).
    expect((await yt.hotkeys()).filter((k) => k !== ' ')).toEqual([]);
  });

  test('Esc clears the query, a second Esc lets YouTube close the dialog', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('news');
    await page.keyboard.press('Escape');
    expect(await yt.input.inputValue()).toBe('');
    expect(await yt.ddOpen()).toBe(true);
    expect((await yt.visibleTitles()).length).toBe(PLAYLISTS.length);
    await page.keyboard.press('Escape');
    expect(await yt.ddOpen()).toBe(false);
  });

  test('reopening clears the query and refocuses the field', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('jazz');
    // Close by clicking the Save button again path: emulate YouTube closing without Esc.
    await page.evaluate(() => {
      const d = document.querySelector('#mock-dropdown');
      d.style.display = 'none';
      d.setAttribute('aria-hidden', 'true');
    });
    await page.waitForTimeout(50);
    await yt.open();
    expect(await yt.input.inputValue()).toBe('');
    expect((await yt.visibleTitles()).length).toBe(PLAYLISTS.length);
    await expect(yt.input).toBeFocused();
    const a = await page.evaluate(() => ({
      locked: !!document.querySelector('[data-typeforsave-locked]'),
      active: document.querySelectorAll('[data-typeforsave-active]').length,
      clearShown: getComputedStyle(document.querySelector('.typeforsave-clear')).display !== 'none',
    }));
    expect(a).toEqual({ locked: false, active: 0, clearShown: false });
  });

  test('empty state, live region and stable height', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const scrollH = () => page.$eval('.ytContextualSheetLayoutContentContainer', (e) => e.getBoundingClientRect().height);
    const sheetH = () => page.$eval('yt-sheet-view-model', (e) => e.getBoundingClientRect().height);
    const h0 = await scrollH();
    const s0 = await sheetH();
    await yt.input.type('jazz');
    expect(await scrollH()).toBeCloseTo(h0, 0);
    await yt.input.fill('zzqx');
    expect(await scrollH()).toBeCloseTo(h0, 0);
    expect(await sheetH()).toBeCloseTo(s0, 0);
    const empty = page.locator('.typeforsave-empty');
    await expect(empty).toHaveAttribute('role', 'status');
    await expect(empty).toHaveAttribute('aria-live', 'polite');
    await expect(empty).toContainText('No playlists match “zzqx”');
    await expect(empty).toContainText('Press Enter to create it as a new playlist');
    await expect(empty).toBeVisible();
    await yt.input.fill('');
    expect(await empty.evaluate((e) => e.getBoundingClientRect().height)).toBe(0);
    await expect(page.locator('[data-typeforsave-locked]')).toHaveCount(0);
  });

  test('Enter with zero matches opens New playlist prefilled with the query', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await yt.input.type('Brand new list');
    await page.keyboard.press('Enter');
    const ta = page.locator('yt-create-playlist-dialog-form-view-model textarea');
    await expect(ta).toBeVisible();
    await expect(ta).toHaveValue('Brand new list');
    await expect(page.locator('#mock-create')).toBeEnabled();
    await expect(ta).toBeFocused();
  });

  test('clear button appears with text and clears', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const clear = page.locator('.typeforsave-clear');
    await expect(clear).toBeHidden();
    await yt.input.type('news');
    await expect(clear).toBeVisible();
    const size = await clear.evaluate((b) => [b.offsetWidth, b.offsetHeight, getComputedStyle(b).borderRadius]);
    expect(size).toEqual([32, 32, '50%']);
    await clear.click();
    expect(await yt.input.inputValue()).toBe('');
    await expect(yt.input).toBeFocused();
    await expect(clear).toBeHidden();
    expect(await yt.ddOpen()).toBe(true);
  });

  test('field geometry and focus ring', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const g = await page.$eval('.typeforsave-field', (f) => {
      const cs = getComputedStyle(f);
      return { h: f.offsetHeight, r: cs.borderTopLeftRadius, border: cs.borderTopColor, icon: f.querySelector('.typeforsave-search-icon').getBoundingClientRect().width };
    });
    expect(g.h).toBe(40);
    expect(g.r).toBe('20px');
    expect(g.icon).toBe(20);
    expect(g.border).toBe('rgb(62, 166, 255)'); // dark-theme accent while focused
  });

  test('does not attach to ordinary menus; works when a menu host is reused for Save', async ({ yt }) => {
    const { page } = yt;
    yt.setMock({ startWithMenu: true });
    await page.reload();
    await page.evaluate(() => window.__openSave());
    await page.waitForTimeout(300);
    await expect(page.locator('.typeforsave-bar')).toHaveCount(0);
    await page.evaluate(() => window.__swapToSave());
    await expect(yt.input).toBeFocused();
    await page.keyboard.type('zalgiris');
    expect(await yt.visibleTitles()).toEqual(['Žalgiris highlights']);
  });

  test('re-anchors when YouTube re-renders the list', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    await page.evaluate(() => window.__swapToSave());
    await page.waitForTimeout(100);
    await expect(page.locator('.typeforsave-bar')).toHaveCount(1);
    await page.keyboard.type('news');
    expect(await yt.visibleTitles()).toEqual(['news 🗞️']);
  });

  for (const theme of ['dark', 'light']) {
    test(`screenshots – ${theme}`, async ({ yt, engine }) => {
      const { page } = yt;
      if (theme === 'light') {
        yt.setMock({ theme: 'light' });
        await page.reload();
      }
      await yt.open();
      const dlg = page.locator('#mock-dropdown');
      fs.mkdirSync(SHOTS, { recursive: true });
      await dlg.screenshot({ path: path.join(SHOTS, `${engine}-${theme}-open.png`) });
      await page.keyboard.type('ne');
      await page.keyboard.press('ArrowDown');
      await dlg.screenshot({ path: path.join(SHOTS, `${engine}-${theme}-filtered.png`) });
      await yt.input.fill('Brand new list');
      await dlg.screenshot({ path: path.join(SHOTS, `${engine}-${theme}-empty.png`) });
      if (engine === 'chromium') {
        await yt.input.fill('');
        await page.keyboard.type('mix');
        await page.screenshot({ path: path.join(SHOTS, `store-${theme}-1280x800.png`) });
      }
      // Theme colours resolve to YouTube's values.
      const c = await page.$eval('.typeforsave-input', (i) => getComputedStyle(i).color);
      expect(c).toBe(theme === 'dark' ? 'rgb(241, 241, 241)' : 'rgb(15, 15, 15)');
    });
  }
});

test.describe('TypeForSave on the legacy dialog', () => {
  test.use({ mockOptions: { variant: 'legacy' } });

  test('filters, toggles with Enter, and prefills the inline create form', async ({ yt }) => {
    const { page } = yt;
    await yt.open();
    const pos = await page.evaluate(() => document.querySelector('.typeforsave-bar').nextElementSibling.id);
    expect(pos).toBe('playlists');
    await page.keyboard.type('zalgiris');
    expect(await yt.visibleTitles()).toEqual(['Žalgiris highlights']);
    await page.keyboard.press('Enter');
    expect(await page.locator('tp-yt-paper-checkbox', { hasText: 'Žalgiris highlights' }).getAttribute('aria-checked')).toBe('true');
    await yt.input.fill('Fresh list');
    await page.keyboard.press('Enter');
    await expect(page.locator('#mock-legacy-name')).toHaveValue('Fresh list');
  });
});

test('content.js never uses innerHTML / outerHTML / insertAdjacentHTML / document.write', () => {
  expect(CONTENT_JS).not.toMatch(/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write/);
});
