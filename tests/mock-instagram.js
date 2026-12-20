// Builds a mock instagram.com feed page whose "Collections" popup copies the structure of the
// real one (inspected on the live site, December 2026):
//   - the popup is a portal <div> appended to <body> when the save button is hovered and
//     removed again when the mouse leaves it;
//   - no ARIA roles on the popup, generated class names, translated header text;
//   - the collection list is VIRTUAL (only rows near the scroll position exist, the rest is
//     padding-top / padding-bottom on the list), rows are 50px, rendered a frame after scrolling;
//   - collections load in pages: an empty 50px spacer at the end triggers the next page;
//   - "+" opens a "New collection" dialog with input[name="collectionName"].
// Page scripts use DOM APIs only.

const FIRST_PAGE = 60;
const PAGE = 40;

// 100 invented collection names. Index 85 ("Bauhaus posters") is only reachable after the
// second page loads; accents and emoji exercise the matcher.
const COLLECTIONS = [
  'Recipes 🍜', 'Interior ideas', 'Typography', 'Žemėlapiai', 'Street photography', 'Workouts 💪',
  'Travel – Japan', 'Plants', 'Coffee', 'Sneakers', 'Data viz', 'Memes', 'Science', 'Physics',
  'Politics', 'History 📜', 'Architecture', 'Cats', 'Dogs', 'Quotes', 'Café culture', 'Gift ideas',
  'Wedding', 'Garden', 'Woodworking', 'Ceramics', 'Film photography', 'Lighting', 'Outfits',
  'Hair', 'Skincare', 'Books 📚', 'Poetry', 'Music gear', 'Synths', 'Guitar', 'Drawing tips',
  'Color palettes', 'Logos', 'UI inspiration', 'Motion design', 'Illustration', 'Tattoos',
  'Cars', 'Bikes', 'Hiking', 'Climbing', 'Running', 'Yoga', 'Meditation', 'Productivity',
  'Startups', 'Finance', 'Learning Lithuanian', 'Learn Japanese', 'Language memes', 'Space 🚀',
  'Astronomy', 'Ocean', 'Birds',
  // ---- second page ----
  'Mountains', 'Desserts', 'Bread', 'Cocktails', 'Wine', 'Tea', 'Vegan', 'BBQ', 'Kids',
  'Parenting', 'Home office', 'Desk setups', 'Keyboards', 'Gaming', 'Retro tech', 'Robots',
  'AI art', 'Visually explained', 'Infographics', 'Maps', 'Flags', 'Languages', 'Łódź trip',
  'Straße art', 'Kraków', 'Bauhaus posters', 'Brutalism', 'Minimalism', 'Small spaces',
  'Tiny houses', 'Vans', 'Camping', 'Fishing', 'Sailing', 'Surfing', 'Skate', 'Snow',
  'Ski trips', 'Comics', 'Animation',
];

const THEMES = {
  dark: {
    vars: '--ig-primary-background: 12, 16, 20; --ig-primary-text: 245, 245, 245; --ig-secondary-text: 168, 168, 168; ' +
      '--ig-elevated-background: 33, 35, 40; --ig-primary-button: 74, 93, 249; --ig-separator: 38, 38, 38; --ig-elevated-separator: 54, 54, 54;',
    card: 'rgb(38, 38, 38)',
  },
  light: {
    vars: '--ig-primary-background: 255, 255, 255; --ig-primary-text: 0, 0, 0; --ig-secondary-text: 115, 115, 115; ' +
      '--ig-elevated-background: 255, 255, 255; --ig-primary-button: 74, 93, 249; --ig-separator: 219, 219, 219; --ig-elevated-separator: 219, 219, 219;',
    card: 'rgb(255, 255, 255)',
  },
};

function buildMock(opts = {}) {
  const theme = THEMES[opts.theme === 'light' ? 'light' : 'dark'];
  const config = JSON.stringify({ firstPage: FIRST_PAGE, page: PAGE, names: COLLECTIONS, card: theme.card });
  return `<!doctype html>
<html lang="en" class="_aa4d" style="${theme.vars}">
<head>
<meta charset="utf-8">
<title>Instagram (mock)</title>
<style>
  html, body { margin: 0; background: rgb(var(--ig-primary-background)); color: rgb(var(--ig-primary-text));
    font: 14px/18px -apple-system, "system-ui", "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .x1post { width: 470px; margin: 40px auto; }
  .x1media { height: 480px; border-radius: 4px; background: linear-gradient(135deg, #445, #889); }
  .x1actions { display: flex; justify-content: space-between; align-items: center; height: 46px; }
  .x1btn { display: inline-flex; width: 24px; height: 24px; cursor: pointer; }
  .x1btn svg { width: 24px; height: 24px; }
  textarea { width: 100%; box-sizing: border-box; background: transparent; color: inherit; border: 0; resize: none; }
  .x1card { width: 264px; border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,.25); overflow: hidden; }
  .x1head { display: flex; align-items: center; justify-content: space-between; padding: 16px 16px 12px; }
  .x1head h4 { margin: 0; font-weight: 700; font-size: 16px; line-height: 20px; }
  .x1hr { margin: 0; border: 0; border-top: 1px solid rgb(var(--ig-elevated-separator)); }
  .x1scroll { height: 230px; overflow-y: auto; }
  .x1row { display: flex; align-items: center; gap: 12px; height: 50px; padding: 0 16px; box-sizing: border-box; cursor: pointer; }
  .x1row:hover { background: rgba(var(--ig-primary-text), .1); }
  .x1thumb { width: 32px; height: 32px; border-radius: 5px; background-size: cover; }
  .x1dialog { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.6); }
  .x1dialog > div { width: 400px; padding: 16px; border-radius: 12px; background: rgb(var(--ig-elevated-background)); }
  .x1dialog input { width: 100%; box-sizing: border-box; padding: 10px; color: inherit; background: transparent; border: 1px solid rgb(var(--ig-elevated-separator)); }
</style>
</head>
<body>
<div id="mount_0_0_Mk">
  <main>
    <article class="x1post">
      <div class="x1media"></div>
      <div class="x1actions">
        <div role="button" tabindex="0" class="x1btn" id="mock-like"><svg aria-label="Like" role="img" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>
        <div role="button" tabindex="0" class="x1btn" id="mock-ig-save"><svg aria-label="Save" role="img" viewBox="0 0 24 24"><path d="M20 21 12 13.44 4 21V3h16Z" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>
      </div>
      <textarea id="mock-ig-comment" placeholder="Add a comment…" rows="2"></textarea>
    </article>
    <div style="height: 1200px"></div>
  </main>
</div>
<script>
(() => {
  const CFG = ${config};
  const ROW_H = 50;
  const OVERSCAN = 4;
  window.__igSaved = [];
  window.__igCreated = [];
  window.__hotkeys = [];
  window.__renders = 0;
  let loaded = CFG.firstPage;
  let loading = false;
  let portal = null;
  let scroller = null;
  let list = null;
  let openTimer = 0;
  let closeTimer = 0;

  // Instagram-style page shortcuts: record any key that reaches the document from outside a field.
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    window.__hotkeys.push(e.key);
  });

  const SVG = 'http://www.w3.org/2000/svg';
  function svgIcon(label, d) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('aria-label', label);
    s.setAttribute('role', 'img');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', '18');
    s.setAttribute('height', '18');
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('fill', 'none');
    s.appendChild(p);
    return s;
  }
  function div(cls, style) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    if (style) d.setAttribute('style', style);
    return d;
  }
  function thumbUrl(i) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="hsl(' + ((i * 47) % 360) + ',55%,55%)"/></svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  function makeRow(i) {
    const name = CFG.names[i];
    const row = div('x1row');
    row.setAttribute('role', 'button');
    row.setAttribute('tabindex', '0');
    const a = div();
    const thumb = div('x1thumb');
    thumb.style.backgroundImage = thumbUrl(i);
    const img = document.createElement('span');
    img.setAttribute('role', 'img');
    img.setAttribute('aria-label', 'Image from ' + name + ' saved collection');
    thumb.appendChild(img);
    a.appendChild(thumb);
    const b = div();
    const outer = document.createElement('span');
    outer.setAttribute('dir', 'auto');
    const inner = document.createElement('span');
    inner.textContent = name;
    outer.appendChild(inner);
    b.appendChild(outer);
    row.append(a, b);
    row.addEventListener('click', () => window.__igSaved.push(name));
    return row;
  }

  // Virtual list: rows [first, last] plus a trailing spacer slot that loads the next page.
  function render() {
    if (!list) return;
    window.__renders++;
    const slots = loaded + 1;
    const first = Math.max(0, Math.floor(scroller.scrollTop / ROW_H) - OVERSCAN);
    const last = Math.min(slots - 1, Math.ceil((scroller.scrollTop + scroller.clientHeight) / ROW_H) + OVERSCAN);
    list.style.paddingTop = first * ROW_H + 'px';
    list.style.paddingBottom = (slots - 1 - last) * ROW_H + 'px';
    list.replaceChildren();
    for (let i = first; i <= last; i++) {
      if (i < loaded) list.appendChild(makeRow(i));
      else {
        list.appendChild(div('', 'height: 50px'));
        if (loaded < CFG.names.length && !loading) {
          loading = true;
          setTimeout(() => {
            loaded = Math.min(CFG.names.length, loaded + CFG.page);
            loading = false;
            render();
          }, 400);
        }
      }
    }
  }

  function openPopup() {
    if (portal) return;
    const btn = document.getElementById('mock-ig-save').getBoundingClientRect();
    portal = div();
    const layer = div('', 'position: fixed; left: ' + Math.round(btn.right - 264 + 18) + 'px; bottom: ' + Math.round(innerHeight - btn.top + 8) + 'px;');
    const card = div('x1card', 'background: ' + CFG.card + ';');
    card.id = 'mock-ig-card';
    const head = div('x1head');
    const titleWrap = div();
    const h4 = document.createElement('h4');
    h4.setAttribute('dir', 'auto');
    h4.textContent = 'Collections';
    titleWrap.appendChild(h4);
    const add = div();
    add.setAttribute('role', 'button');
    add.setAttribute('tabindex', '0');
    add.id = 'mock-ig-add';
    add.appendChild(svgIcon('Add collection', 'M12 5v14M5 12h14'));
    add.addEventListener('click', openCreate);
    head.append(titleWrap, add);
    const body = div();
    const hr = document.createElement('hr');
    hr.className = 'x1hr';
    const wrap = div();
    scroller = div('x1scroll');
    list = div('', 'display: flex; flex-direction: column; position: relative;');
    scroller.appendChild(list);
    wrap.appendChild(scroller);
    body.append(hr, wrap);
    card.append(head, body);
    layer.appendChild(card);
    portal.appendChild(layer);
    // Like React: re-render a frame after the scroll position changes.
    scroller.addEventListener('scroll', () => requestAnimationFrame(render));
    portal.addEventListener('mouseenter', () => clearTimeout(closeTimer));
    portal.addEventListener('mouseleave', scheduleClose);
    document.body.appendChild(portal);
    render();
  }

  function closePopup() {
    if (!portal) return;
    portal.remove();
    portal = scroller = list = null;
  }
  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closePopup, 300);
  }

  function openCreate() {
    closePopup();
    const overlay = div('x1dialog');
    overlay.setAttribute('id', 'mock-ig-create');
    const box = div();
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const input = document.createElement('input');
    input.name = 'collectionName';
    input.setAttribute('aria-label', 'Collection name');
    input.type = 'text';
    box.appendChild(input);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    input.focus();
  }

  const save = document.getElementById('mock-ig-save');
  save.addEventListener('mouseenter', () => {
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    openTimer = setTimeout(openPopup, 150);
  });
  save.addEventListener('mouseleave', () => {
    clearTimeout(openTimer);
    scheduleClose();
  });
  window.__closePopup = closePopup;
  window.__loaded = () => loaded;
})();
</script>
</body>
</html>`;
}

module.exports = { buildMock, COLLECTIONS, FIRST_PAGE };
