// Renders Chrome Web Store / AMO listing images from the dialog screenshots
// that the Playwright suite writes to docs/screenshots/.
// Usage: npm test (refreshes the captures), then: node scripts/store-assets.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const OUT = path.join(ROOT, 'docs', 'store');
const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(SHOTS, f)).toString('base64');
const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'icon128-full-bleed.png')).toString('base64');

const base = `
  * { box-sizing: border-box; margin: 0; }
  body { font-family: Roboto, "Helvetica Neue", Arial, sans-serif; color: #f1f1f1;
         background: radial-gradient(120% 90% at 50% 0%, #2a2140 0%, #121218 60%, #0b0b0f 100%); }
  .shot { border-radius: 14px; box-shadow: 0 18px 48px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08); display: block; }
`;

const slide = (title, sub, left, right) => `<!doctype html><style>${base}
  .wrap { width: 1280px; height: 800px; display: flex; flex-direction: column; align-items: center; padding-top: 70px; }
  h1 { font-size: 52px; font-weight: 700; letter-spacing: -.5px; }
  p { font-size: 24px; color: #b9b6c8; margin-top: 14px; }
  .row { display: flex; gap: 56px; margin-top: 64px; }
</style><div class="wrap"><h1>${title}</h1><p>${sub}</p>
  <div class="row"><img class="shot" src="${img(left)}"><img class="shot" src="${img(right)}"></div></div>`;

const tile = `<!doctype html><style>${base}
  .wrap { width: 440px; height: 280px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
  img { width: 104px; height: 104px; }
  h1 { font-size: 38px; font-weight: 700; letter-spacing: -.3px; }
  p { font-size: 17px; color: #b9b6c8; }
</style><div class="wrap"><img src="${icon}"><h1>TypeForSave</h1><p>Playlist search for YouTube</p></div>`;

const jobs = [
  ['screenshot-1-filter-1280x800.png', 1280, 800, slide('Find any playlist as you type',
    'Matches anywhere in the name, ignoring case and accents', 'chromium-dark-filtered.png', 'chromium-light-filtered.png')],
  ['screenshot-2-create-1280x800.png', 1280, 800, slide('No match? Press Enter to create it',
    'Your search becomes the new playlist name', 'chromium-dark-empty.png', 'chromium-light-empty.png')],
  ['screenshot-3-open-1280x800.png', 1280, 800, slide('Ready the moment the dialog opens',
    'Keyboard-first · No permissions · No data collected', 'chromium-dark-open.png', 'chromium-light-open.png')],
  ['promo-small-440x280.png', 440, 280, tile],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, width, height, html] of jobs) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(html);
    await page.screenshot({ path: path.join(OUT, name), omitBackground: false });
    await page.close();
    console.log('wrote docs/store/' + name);
  }
  await browser.close();
})();
