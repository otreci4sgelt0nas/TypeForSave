// Builds a mock youtube.com watch page whose Save dialog copies the structure of the real
// one (inspected on the live site, December 2026). Page scripts use DOM APIs only, and the
// page is served with a Trusted Types CSP like YouTube's.

const PLAYLISTS = [
  'Watch later',
  'MusicForYourEars',
  'gameplays🎳',
  'AI 🦿',
  'news 🗞️',
  'Netherlands',
  'Música Latina',
  "Rock  'n'   Roll",
  'Žalgiris highlights',
  'Ąžuolynas',
  'Deep Focus Mix',
  'Coding music',
  'Kraków trip',
  'Łódź 2026',
  'Straße videos',
  'Cooking',
  'Jazz Classics',
  'Lo-fi beats',
  'Podcasts',
  'Science',
  'History docs',
  'Workout',
  'Guitar lessons',
  'Travel vlogs',
  'Kids songs',
  'Chill evening',
  'Retro games',
  'Space & astronomy',
  'Football',
  'Learn Japanese',
  'Old favourites',
];

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const BOOKMARK = '<svg class="mock-bookmark" viewBox="0 0 24 24" width="24" height="24"><path d="M6 3.5h12a.5.5 0 0 1 .5.5v16.2a.3.3 0 0 1-.48.24L12 16l-6.02 4.44a.3.3 0 0 1-.48-.24V4a.5.5 0 0 1 .5-.5Z"/></svg>';
const privacy = (name) => (name === 'MusicForYourEars' ? 'Public' : 'Private');

function sheetRow(name, i) {
  const pressed = i === 0 ? 'true' : 'false';
  const vis = privacy(name);
  return `
<toggleable-list-item-view-model class="toggleableListItemViewModelHost">
  <yt-list-item-view-model class="ytListItemViewModelHost" role="presentation">
    <div class="ytListItemViewModelLayoutWrapper ytListItemViewModelContainer ytListItemViewModelHasSubtitle">
      <div class="ytListItemViewModelMainContainer">
        <div class="ytListItemViewModelImageContainer ytListItemViewModelLeading"><div class="mock-thumb" aria-hidden="true" style="--h: ${(i * 47) % 360}"></div></div>
        <button class="ytButtonOrAnchorHost ytButtonOrAnchorButton ytListItemViewModelButtonOrAnchor" role="menuitem" aria-pressed="${pressed}" aria-label="${esc(name)}, ${vis}">
          <div>
            <div class="ytListItemViewModelTitleWrapper"><span class="ytAttributedStringHost ytListItemViewModelTitle ytAttributedStringWhiteSpacePreWrap" role="text">${esc(name)}</span></div>
            <div class="ytListItemViewModelSubtitleContainer"><span class="ytAttributedStringHost ytListItemViewModelSubtitle" role="text">${vis}</span></div>
          </div>
        </button>
      </div>
      <div class="ytListItemViewModelImageContainer ytListItemViewModelTrailing" aria-hidden="true">${BOOKMARK}</div>
    </div>
  </yt-list-item-view-model>
</toggleable-list-item-view-model>`;
}

function sheetDialog(names, listMax) {
  return `
<yt-sheet-view-model class="ytSheetViewModelHost ytSheetViewModelContextual" tabindex="-1" style="max-width: 400px; max-height: ${listMax + 48 + 65}px;">
  <yt-contextual-sheet-layout class="ytContextualSheetLayoutHost">
    <div class="ytContextualSheetLayoutHeaderContainer">
      <yt-panel-header-view-model class="ytPanelHeaderViewModelHost" aria-label="Save video to...">
        <div class="ytPanelHeaderViewModelTitleWrapper"><h2 class="ytPanelHeaderViewModelTitleHeader"><span class="ytPanelHeaderViewModelTitle" role="text">Save to...</span></h2></div>
      </yt-panel-header-view-model>
    </div>
    <div class="ytContextualSheetLayoutContentContainer">
      <yt-list-view-model class="ytListViewModelHost" role="menu" style="max-height: ${listMax}px;">
        ${names.map(sheetRow).join('')}
      </yt-list-view-model>
    </div>
    <div class="ytContextualSheetLayoutFooterContainer">
      <yt-panel-footer-view-model class="ytPanelFooterViewModelHost">
        <div class="ytPanelFooterViewModelButtonRow">
          <button-view-model class="ytSpecButtonViewModelHost">
            <button id="mock-new-playlist" class="ytSpecButtonShapeNextHost" aria-label="Create a new playlist"><span>+</span> New playlist</button>
          </button-view-model>
        </div>
      </yt-panel-footer-view-model>
    </div>
  </yt-contextual-sheet-layout>
</yt-sheet-view-model>`;
}

function legacyRow(name, i) {
  const checked = i === 0 ? 'true' : 'false';
  return `
<ytd-playlist-add-to-option-renderer class="style-scope ytd-add-to-playlist-renderer">
  <tp-yt-paper-checkbox id="checkbox" class="style-scope ytd-playlist-add-to-option-renderer" role="checkbox" aria-checked="${checked}" tabindex="0">
    <div id="checkboxContainer"><div class="mock-box"></div></div>
    <div id="checkbox-label" class="style-scope tp-yt-paper-checkbox">
      <yt-formatted-string id="label" class="style-scope ytd-playlist-add-to-option-renderer">${esc(name)}</yt-formatted-string>
    </div>
  </tp-yt-paper-checkbox>
</ytd-playlist-add-to-option-renderer>`;
}

function legacyDialog(names) {
  return `
<ytd-add-to-playlist-renderer class="style-scope ytd-popup-container">
  <div id="header"><h2>Save video to...</h2></div>
  <div id="playlists" class="style-scope ytd-add-to-playlist-renderer">
    ${names.map(legacyRow).join('')}
  </div>
  <div id="actions">
    <ytd-add-to-playlist-create-renderer class="style-scope ytd-add-to-playlist-renderer">
      <div id="endpoint" role="button" tabindex="0">+ Create new playlist</div>
      <div id="form" hidden><input id="mock-legacy-name" type="text" placeholder="Enter playlist name..."></div>
    </ytd-add-to-playlist-create-renderer>
  </div>
</ytd-add-to-playlist-renderer>`;
}

const PAGE_SCRIPT = String.raw`
(() => {
  const $ = (s) => document.querySelector(s);
  window.__hotkeys = [];
  window.__captureHotkeys = [];
  const HOT = /^[kjfmlc0-9\/ ]$/;
  // Fake YouTube hotkeys: document level, ignores text fields (like YouTube).
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (HOT.test(e.key)) window.__hotkeys.push(e.key);
  });
  // A capture-phase listener registered by the page (runs after TypeForSave's, which is registered at document_start).
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (HOT.test(e.key)) window.__captureHotkeys.push(e.key);
  }, true);

  const dd = $('#mock-dropdown');
  const dlg = $('#mock-create-dialog');
  const show = (host) => { host.style.display = ''; host.removeAttribute('aria-hidden'); };
  const hide = (host) => { host.style.display = 'none'; host.setAttribute('aria-hidden', 'true'); };
  const isOpen = (host) => host.style.display !== 'none';
  window.__openCount = 0;

  function openSave() {
    window.__openCount++;
    show(dd);
    // YouTube focuses the first row a moment after opening.
    setTimeout(() => {
      const b = dd.querySelector('button[role="menuitem"], tp-yt-paper-checkbox');
      if (b) b.focus();
    }, 40);
  }
  window.__openSave = openSave;
  $('#mock-save').addEventListener('click', openSave);

  // Escape closes the open popup (iron-overlay-manager listens on document, capture phase).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isOpen(dlg)) { hide(dlg); return; }
    if (isOpen(dd)) { hide(dd); $('#mock-save').focus(); }
  }, true);

  // Row toggles.
  dd.addEventListener('click', (e) => {
    const b = e.target.closest('button[role="menuitem"]');
    if (b) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); window.__toggled = (window.__toggled || []).concat(b.getAttribute('aria-label')); return; }
    const c = e.target.closest('tp-yt-paper-checkbox');
    if (c) { c.setAttribute('aria-checked', c.getAttribute('aria-checked') === 'true' ? 'false' : 'true'); window.__toggled = (window.__toggled || []).concat(c.textContent.trim()); return; }
    if (e.target.closest('#mock-new-playlist')) { hide(dd); setTimeout(() => { show(dlg); dlg.querySelector('textarea').focus(); }, 80); return; }
    if (e.target.closest('#endpoint')) { const f = dd.querySelector('#form'); f.hidden = false; }
  });

  // Create-playlist dialog: Create enabled only when the name field has text (via input events).
  const ta = dlg.querySelector('textarea');
  const create = dlg.querySelector('#mock-create');
  ta.addEventListener('input', () => { create.disabled = !ta.value.trim(); });
  dlg.querySelector('#mock-cancel').addEventListener('click', () => hide(dlg));

  // Home-feed style: the menu's dropdown is reused and its content swapped for the Save sheet.
  window.__swapToSave = () => {
    const tpl = $('#mock-save-template');
    const wrap = dd.querySelector('#contentWrapper');
    while (wrap.firstChild) wrap.firstChild.remove();
    wrap.appendChild(tpl.content.cloneNode(true));
  };
})();
`;

function buildMock({ theme = 'dark', variant = 'sheet', startWithMenu = false, listMax = 330 } = {}) {
  const dark = theme === 'dark';
  const dialog = variant === 'legacy' ? legacyDialog(PLAYLISTS) : sheetDialog(PLAYLISTS, listMax);
  const menu = `<ytd-menu-popup-renderer><yt-list-view-model class="ytListViewModelHost" role="menu">
      <yt-list-item-view-model><button role="menuitem">Add to queue</button></yt-list-item-view-model>
      <yt-list-item-view-model><button role="menuitem">Save to playlist</button></yt-list-item-view-model>
    </yt-list-view-model></ytd-menu-popup-renderer>`;
  return `<!doctype html>
<html lang="en" ${dark ? 'dark' : ''}>
<head>
<meta charset="utf-8">
<title>Mock video - YouTube</title>
<style>
  html, body { margin: 0; font-family: Roboto, Arial, sans-serif; }
  html { background: ${dark ? '#0f0f0f' : '#fff'}; color: ${dark ? '#f1f1f1' : '#0f0f0f'}; }
  #player { width: 820px; height: 460px; margin: 24px; border-radius: 12px; background: linear-gradient(135deg, #2b2b2b, #111); }
  #meta { margin: 0 24px; display: flex; gap: 8px; align-items: center; }
  #meta h1 { font-size: 20px; margin: 0 24px 0 0; }
  .pill { height: 36px; padding: 0 16px; border-radius: 18px; border: 0; font: 500 14px Roboto, Arial; background: ${dark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.05)'}; color: inherit; }
  tp-yt-iron-dropdown { position: fixed; left: 860px; top: 120px; width: 100%; max-width: 400px; z-index: 2202; outline: none; display: block; }
  tp-yt-paper-dialog { position: fixed; left: 50%; top: 30%; transform: translateX(-50%); width: 360px; padding: 24px; border-radius: 12px; background: ${dark ? '#282828' : '#fff'}; z-index: 2300; display: block; }
  yt-sheet-view-model { display: flex; overflow: auto; border-radius: 12px; box-shadow: 0 4px 32px rgba(0,0,0,.1); outline: none; }
  yt-contextual-sheet-layout { display: flex; flex-direction: column; width: 100%; min-width: 260px; background: ${dark ? '#282828' : '#fff'}; border-radius: 12px; }
  .ytContextualSheetLayoutHeaderContainer { flex: none; }
  yt-panel-header-view-model { display: flex; align-items: center; height: 48px; padding: 0 16px; }
  .ytPanelHeaderViewModelTitleHeader { margin: 0; font: 700 16px/22px Roboto, Arial; }
  .ytContextualSheetLayoutContentContainer { overflow-y: auto; flex: 0 1 auto; }
  yt-list-view-model { display: flex; flex-direction: column; }
  toggleable-list-item-view-model, yt-list-item-view-model { display: block; }
  .ytListItemViewModelContainer { display: flex; align-items: center; padding: 6px 16px; min-height: 42px; }
  .ytListItemViewModelContainer:hover { background: ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)'}; }
  .ytListItemViewModelMainContainer { display: flex; align-items: center; flex: 1; min-width: 0; }
  .mock-thumb { position: relative; width: 56px; height: 32px; margin: 4px 16px 0 0; border-radius: 4px;
                background: linear-gradient(135deg, hsl(var(--h) 55% 45%), hsl(calc(var(--h) + 50) 60% 28%)); }
  .mock-thumb::before { content: ''; position: absolute; left: 4px; right: 4px; top: -4px; height: 3px; border-radius: 2px 2px 0 0;
                        background: ${dark ? '#717171' : '#c4c4c4'}; }
  .ytListItemViewModelButtonOrAnchor { all: unset; display: flex; flex: 1; cursor: pointer; min-width: 0; }
  .ytListItemViewModelTitle { font: 400 14px/20px Roboto, Arial; white-space: pre-wrap; }
  .ytListItemViewModelSubtitle { font: 400 12px/18px Roboto, Arial; color: ${dark ? '#aaa' : '#606060'}; }
  .mock-bookmark { display: block; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
  toggleable-list-item-view-model:has([aria-pressed="true"]) .mock-bookmark { fill: currentColor; }
  .ytContextualSheetLayoutFooterContainer { flex: none; padding: 12px 16px 16px; }
  #mock-new-playlist { width: 100%; height: 36px; border-radius: 18px; border: 0; font: 500 14px Roboto, Arial; background: ${dark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.05)'}; color: inherit; cursor: pointer; }
  ytd-add-to-playlist-renderer { display: block; width: 300px; background: ${dark ? '#282828' : '#fff'}; border-radius: 12px; padding: 8px 0; }
  ytd-add-to-playlist-renderer #header { padding: 8px 24px; }
  ytd-add-to-playlist-renderer #header h2 { margin: 0; font-size: 16px; }
  #playlists { display: block; max-height: 300px; overflow-y: auto; }
  ytd-playlist-add-to-option-renderer { display: block; padding: 4px 24px; }
  tp-yt-paper-checkbox { display: flex; gap: 12px; align-items: center; cursor: pointer; }
  .mock-box { width: 16px; height: 16px; border: 2px solid currentColor; }
  tp-yt-paper-checkbox[aria-checked="true"] .mock-box { background: currentColor; }
  #actions { padding: 8px 24px; }
  textarea { width: 100%; box-sizing: border-box; }
</style>
</head>
<body>
  <ytd-app>
    <div id="player"></div>
    <div id="meta"><h1>Mock video</h1><button class="pill" id="mock-like">Like</button><button class="pill" id="mock-save" aria-label="Save to playlist">Save</button></div>
  </ytd-app>
  <ytd-popup-container class="style-scope ytd-app">
    <tp-yt-iron-dropdown id="mock-dropdown" class="style-scope ytd-popup-container" horizontal-align="auto" vertical-align="top" style="display: none;" aria-hidden="true">
      <div id="contentWrapper" class="style-scope tp-yt-iron-dropdown">${startWithMenu ? menu : variant === 'legacy' ? `<tp-yt-paper-dialog-scrollable>${dialog}</tp-yt-paper-dialog-scrollable>` : dialog}</div>
    </tp-yt-iron-dropdown>
    <tp-yt-paper-dialog id="mock-create-dialog" class="style-scope ytd-popup-container" style="display: none;" aria-hidden="true">
      <yt-create-playlist-dialog-form-view-model class="ytCreatePlaylistDialogFormViewModelHost">
        <h2>New playlist</h2>
        <div class="ytCreatePlaylistDialogFormViewModelTitleField"><text-field-view-model><textarea class="ytStandardsTextareaShapeTextarea" placeholder="Choose a title" maxlength="150"></textarea></text-field-view-model></div>
        <div><button id="mock-cancel">Cancel</button> <button id="mock-create" disabled>Create</button></div>
      </yt-create-playlist-dialog-form-view-model>
    </tp-yt-paper-dialog>
  </ytd-popup-container>
  <template id="mock-save-template">${sheetDialog(PLAYLISTS, listMax)}</template>
  <script>${PAGE_SCRIPT}</script>
</body>
</html>`;
}

module.exports = { buildMock, PLAYLISTS };
