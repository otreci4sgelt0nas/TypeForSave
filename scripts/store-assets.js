// Renders the Chrome Web Store / AMO listing images. (docs/banner.png is the designer's own export.)
// The look follows the TypeForSave banner design (1500×500): layered radial
// gradients, the metal icon, Saira italic lettering and Inter for body text.
// Dialog captures come from docs/screenshots/, written by the Playwright suite.
// Usage: npm test (refreshes the captures), then: npm run store-assets
// Fonts load from Google Fonts at render time, so this needs a network connection.
const path = require('path');
const fs = require('fs');
const { chromium } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const OUT = path.join(ROOT, 'docs', 'store');
const png = (file) => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
const shot = (f) => png(path.join(SHOTS, f));
const ICON = png(path.join(ROOT, 'assets', 'icon-metal-1024.png'));

const FONTS = 'https://fonts.googleapis.com/css2?family=Saira:ital,wght@1,700;1,900&family=Inter:wght@500;600;700&display=block';

// Background from the banner design. Percent-based, so it scales to any size.
const BG = `background-color: #0a2440; background-image:
  radial-gradient(60% 90% at 4% 8%, #2cbe3a 0%, rgba(44,190,58,0) 70%),
  radial-gradient(45% 70% at 38% 0%, #78e046 0%, rgba(120,224,70,0) 70%),
  radial-gradient(50% 80% at 100% 0%, #081c3a 0%, rgba(8,28,58,0) 75%),
  radial-gradient(45% 80% at 92% 48%, #1d6fa5 0%, rgba(29,111,165,0) 70%),
  radial-gradient(50% 90% at 0% 100%, #f2b632 0%, rgba(242,182,50,0) 70%),
  radial-gradient(55% 80% at 52% 108%, #ff7a1c 0%, rgba(255,122,28,0) 70%),
  radial-gradient(40% 70% at 100% 100%, #8c280c 0%, rgba(140,40,12,0) 75%),
  radial-gradient(50% 60% at 55% 50%, #14584a 0%, rgba(20,88,74,0) 80%);`;

const METAL = `background-image:
  repeating-linear-gradient(90deg, rgba(255,255,255,.10) 0, rgba(255,255,255,.10) 1px, rgba(0,0,0,.06) 1px, rgba(0,0,0,.06) 3px),
  linear-gradient(180deg, #fff 0%, #e6edf3 30%, #b9c7d4 47%, #6f849a 52%, #a9bccc 60%, #d9f1ff 76%, #f6fafd 100%);
  -webkit-background-clip: text; background-clip: text; color: transparent;`;

const page = (w, h, css, body, opts = {}) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${FONTS}"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: ${w}px; height: ${h}px; overflow: hidden; font-family: Inter, system-ui, sans-serif; color: #fff; }
  .stage { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; ${BG} }
  .vignette { position: absolute; inset: 0; background: radial-gradient(120% 120% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,${opts.vignette ?? 0.35}) 100%); }
  .streak { position: absolute; border-radius: 3px; }
  .content { position: relative; height: 100%; }
  ${css}
</style></head><body><div class="stage">${opts.streaks === false ? '' : streaks(w, h)}<div class="vignette"></div>
<div class="content">${body}</div></div></body></html>`;

// Light streaks, placed relative to the 1500×500 original.
function streaks(w, h) {
  const sx = w / 1500, sy = h / 500;
  const s = (l, t, wd, ht, rot, grad) =>
    `<div class="streak" aria-hidden="true" style="left:${l * sx}px; top:${t * sy}px; width:${wd * sx}px; height:${Math.max(2, ht * Math.min(sx, sy))}px; transform: rotate(${rot}deg); background:${grad}"></div>`;
  return s(520, 378, 1100, 6, -4, 'linear-gradient(90deg, rgba(255,226,160,0) 0%, rgba(255,226,160,.85) 55%, rgba(255,255,255,0) 100%)')
    + s(700, 414, 900, 3, -3, 'linear-gradient(90deg, rgba(255,160,80,0) 0%, rgba(255,190,110,.8) 60%, rgba(255,255,255,0) 100%)')
    + s(860, 86, 760, 3, -4, 'linear-gradient(90deg, rgba(120,200,255,0) 0%, rgba(150,215,255,.7) 60%, rgba(255,255,255,0) 100%)');
}

// "TYPE [FOR] SAVE" lettering at a given cap size (132px in the original).
const wordmark = (size) => {
  const big = `font-size:${size}px; padding:${size * 0.045}px .14em ${size * 0.075}px .04em; margin-right:-.1em; ${METAL}
    -webkit-text-stroke: ${Math.max(0.5, size / 132)}px rgba(16,32,52,.55);
    filter: drop-shadow(0 ${size / 66}px 0 rgba(10,26,46,.6)) drop-shadow(0 ${size / 13}px ${size / 7}px rgba(0,0,0,.5));`;
  const tag = `font-size:${size * 0.35}px; font-weight:700; color:#0a1a2e; background:#f2b632; padding:${size * 0.06}px ${size * 0.105}px ${size * 0.045}px;
    border-radius:${size * 0.045}px; transform: skewX(-12deg); letter-spacing:${size / 132}px;`;
  return `<div style="display:flex; align-items:center; gap:${size * 0.136}px; font-family:Saira, Inter, sans-serif; font-style:italic; font-weight:900;
    text-transform:uppercase; line-height:1; letter-spacing:${-size / 132}px; white-space:nowrap">
    <span style="${big}">Type</span><span style="${tag}">For</span><span style="${big}">Save</span></div>`;
};
const tagline = (size) =>
  `<p style="font-size:${size}px; font-weight:600; letter-spacing:.5px; text-shadow:0 2px 10px rgba(0,0,0,.55)">Type fast. Save faster.</p>`;
const icon = (size) =>
  `<img src="${ICON}" alt="" style="width:${size}px; height:${size}px; flex:none; filter: drop-shadow(0 ${size / 18}px ${size / 11}px rgba(0,0,0,.45))">`;

// Horizontal lockup used by the 1500×500 banner and the 1400×560 marquee.
const lockup = (w, h, k) => page(w, h, `
  .row { height: 100%; display: flex; align-items: center; justify-content: center; gap: ${64 * k}px; }
  .text { display: flex; flex-direction: column; gap: ${18 * k}px; }
  .text p { padding-left: ${8 * k}px; }`,
`<div class="row">${icon(260 * k)}<div class="text">${wordmark(132 * k)}${tagline(30 * k)}</div></div>`);

const smallTile = page(440, 280, `
  .col { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; }`,
`<div class="col">${icon(112)}${wordmark(46)}${tagline(15)}</div>`);

// `zoom` enlarges small captures (Instagram's popup is 264px wide) so they read at store size.
const slide = (title, sub, left, right, zoom = 1) => page(1280, 800, `
  .wrap { height: 100%; display: flex; flex-direction: column; align-items: center; padding-top: 58px; }
  h1 { font-family: Saira, Inter, sans-serif; font-style: italic; font-weight: 900; font-size: 58px; line-height: 1.05;
       letter-spacing: -.5px; text-transform: uppercase; ${METAL} -webkit-text-stroke: .6px rgba(16,32,52,.55);
       filter: drop-shadow(0 1px 0 rgba(10,26,46,.6)) drop-shadow(0 6px 12px rgba(0,0,0,.5)); padding: 0 .12em; }
  .sub { font-size: 24px; font-weight: 600; margin-top: 12px; text-shadow: 0 2px 10px rgba(0,0,0,.6); }
  .row { display: flex; gap: 56px; margin-top: 52px; }
  .shot { border-radius: 14px; display: block; zoom: ${zoom}; box-shadow: 0 22px 50px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.12); }`,
`<div class="wrap"><h1>${title}</h1><p class="sub">${sub}</p>
  <div class="row"><img class="shot" src="${shot(left)}"><img class="shot" src="${shot(right)}"></div></div>`,
{ vignette: 0.55, streaks: false });

const jobs = [
  ['docs/store/promo-marquee-1400x560.png', 1400, 560, lockup(1400, 560, 0.95)],
  ['docs/store/promo-small-440x280.png', 440, 280, smallTile],
  ['docs/store/screenshot-1-filter-1280x800.png', 1280, 800, slide('Find any playlist as you type',
    'Matches anywhere in the name, ignoring case and accents', 'chromium-dark-filtered.png', 'chromium-light-filtered.png')],
  ['docs/store/screenshot-4-instagram-1280x800.png', 1280, 800, slide('Instagram collections too',
    'Hover the save button and type. Every collection is searched.',
    'instagram-chromium-dark-filtered.png', 'instagram-chromium-light-filtered.png', 1.6)],
  ['docs/store/screenshot-2-create-1280x800.png', 1280, 800, slide('No match? Press Enter',
    'Your search becomes the new playlist’s name', 'chromium-dark-empty.png', 'chromium-light-empty.png')],
  ['docs/store/screenshot-3-open-1280x800.png', 1280, 800, slide('Ready when the dialog opens',
    'Keyboard-first · No permissions · No data collected', 'chromium-dark-open.png', 'chromium-light-open.png')],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, width, height, html] of jobs) {
    const p = await browser.newPage({ viewport: { width, height } });
    await p.setContent(html, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    // document.fonts.check() is true for unknown families, so confirm the faces really loaded.
    const missing = await p.evaluate(() => {
      const loaded = (family, weight, style) => [...document.fonts].some(f =>
        f.family.replace(/["']/g, '') === family && f.weight === weight && f.style === style && f.status === 'loaded');
      return !loaded('Saira', '900', 'italic') || !loaded('Inter', '600', 'normal');
    });
    if (missing) throw new Error('Saira / Inter did not load from Google Fonts');
    await p.screenshot({ path: path.join(ROOT, name) });
    await p.close();
    console.log('wrote ' + name);
  }
  await browser.close();
})();
