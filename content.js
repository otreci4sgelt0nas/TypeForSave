/*
 * TypeForSave – Playlist Search for YouTube
 * Adds a filter-as-you-type search field to YouTube's "Save to…" playlist dialog.
 *
 * Content script only. No permissions, no network, no storage, no analytics.
 * Never uses innerHTML (YouTube enforces Trusted Types); all DOM is built with
 * createElement / createElementNS. YouTube's own elements are never removed or
 * rewritten: rows are hidden with a data attribute + CSS, matches are highlighted
 * with the CSS Custom Highlight API.
 */
(() => {
  'use strict';

  if (window.__typeforsaveLoaded) return;
  window.__typeforsaveLoaded = true;

  /* ------------------------------------------------------------------------ *
   * SELECTORS – the only place that knows YouTube's markup.
   * When YouTube changes the dialog, fix it here (see README → "Fixing selectors").
   * ------------------------------------------------------------------------ */
  const SEL = {
    // Every popup (menus, dialogs) is rendered inside this element.
    popupContainer: 'ytd-popup-container',
    // The element whose style / aria-hidden flips when the popup opens or closes.
    host: 'tp-yt-iron-dropdown, tp-yt-paper-dialog',
    // Dialog variants, tried in order. A variant matches when `list` contains at least one `row`.
    variants: [
      {
        name: 'sheet', // 2025+ "Save to…" sheet
        list: 'yt-list-view-model',
        row: 'toggleable-list-item-view-model',
        title: '.ytListItemViewModelTitle, [class*="ListItemViewModelTitle"]',
        toggle: 'button[role="menuitem"], button[aria-pressed], [role="menuitemcheckbox"], [role="checkbox"], button',
        scroll: '.ytContextualSheetLayoutContentContainer, [class*="SheetLayoutContentContainer"]',
        root: 'yt-sheet-view-model, yt-contextual-sheet-layout',
        newPlaylist:
          '.ytContextualSheetLayoutFooterContainer button, yt-panel-footer-view-model button',
      },
      {
        name: 'legacy', // ytd-add-to-playlist-renderer (pre-2025)
        list: '#playlists',
        row: 'ytd-playlist-add-to-option-renderer',
        title: '#label, #checkbox-label yt-formatted-string',
        toggle: 'tp-yt-paper-checkbox, #checkbox, [role="checkbox"]',
        scroll: '#playlists',
        root: 'ytd-add-to-playlist-renderer',
        newPlaylist:
          'ytd-add-to-playlist-create-renderer #endpoint, ytd-add-to-playlist-create-renderer [role="button"], ytd-add-to-playlist-create-renderer a',
      },
    ],
    // The name field of the "New playlist" form (separate dialog, or inline in the legacy dialog).
    newPlaylistField:
      'yt-create-playlist-dialog-form-view-model textarea, yt-create-playlist-dialog-form-view-model input, ' +
      'ytd-add-to-playlist-create-renderer textarea, ytd-add-to-playlist-create-renderer input:not([type="checkbox"])',
  };

  /* ------------------------------------------------------------------------ *
   * i18n
   * ------------------------------------------------------------------------ */
  const FALLBACK_MESSAGES = {
    searchPlaceholder: 'Search playlists',
    searchLabel: 'Search playlists',
    clearLabel: 'Clear search',
    noMatch: 'No playlists match “$1”',
    createHint: 'Press Enter to create it as a new playlist',
  };
  const i18nApi = (() => {
    try {
      const api = (globalThis.browser && globalThis.browser.i18n) || (globalThis.chrome && globalThis.chrome.i18n);
      return api && typeof api.getMessage === 'function' ? api : null;
    } catch (_) {
      return null;
    }
  })();
  function msg(key, sub) {
    let text = '';
    try {
      if (i18nApi) text = i18nApi.getMessage(key, sub == null ? undefined : [String(sub)]);
    } catch (_) {
      text = '';
    }
    if (!text) text = (FALLBACK_MESSAGES[key] || key).replace('$1', sub == null ? '' : String(sub));
    return text;
  }

  /* ------------------------------------------------------------------------ *
   * Text folding: case-insensitive, accent-insensitive (NFD, strip \p{M}),
   * whitespace collapsed. Keeps a map back to the original string so matches
   * can be highlighted in the untouched text.
   * ------------------------------------------------------------------------ */
  // Letters that NFD does not decompose but users expect to fold.
  const EXTRA_FOLD = {
    'ł': 'l', 'đ': 'd', 'ð': 'd', 'ø': 'o', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ı': 'i', 'ħ': 'h', 'þ': 'th',
  };
  const MARKS = /\p{M}/gu;
  const SPACE = /\s/u;

  function foldChar(ch) {
    let f = ch.normalize('NFD').replace(MARKS, '').toLowerCase();
    if (f.length !== 1 || f.charCodeAt(0) > 0x7f) f = f.normalize('NFD').replace(MARKS, '');
    return EXTRA_FOLD[f] !== undefined ? EXTRA_FOLD[f] : f;
  }

  /** @returns {{text: string, starts: number[], ends: number[]}} */
  function foldWithMap(str) {
    let text = '';
    const starts = [];
    const ends = [];
    let pendingSpace = false;
    for (let i = 0; i < str.length; ) {
      const cp = str.codePointAt(i);
      const ch = String.fromCodePoint(cp);
      const len = ch.length;
      if (SPACE.test(ch)) {
        if (text.length) pendingSpace = true;
      } else {
        const f = foldChar(ch);
        if (f.length) {
          if (pendingSpace) {
            text += ' ';
            starts.push(i);
            ends.push(i);
            pendingSpace = false;
          }
          for (let k = 0; k < f.length; k++) {
            text += f[k];
            starts.push(i);
            ends.push(i + len);
          }
        }
      }
      i += len;
    }
    return { text, starts, ends };
  }

  function foldQuery(q) {
    const t = foldWithMap(q || '').text;
    return t ? t.split(' ') : [];
  }

  /* ------------------------------------------------------------------------ *
   * Small DOM helpers
   * ------------------------------------------------------------------------ */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgIcon(className, pathD) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', className);
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathD);
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    return svg;
  }
  const ICON_SEARCH =
    'M10 3.5a6.5 6.5 0 0 1 5.18 10.43l5.2 5.2-1.06 1.06-5.2-5.2A6.5 6.5 0 1 1 10 3.5Zm0 1.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z';
  const ICON_CLEAR =
    'M6.47 5.4 12 10.94l5.53-5.53 1.06 1.06L13.06 12l5.53 5.53-1.06 1.06L12 13.06l-5.53 5.53-1.06-1.06L10.94 12 5.4 6.47l1.06-1.06Z';

  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, v);
      }
    }
    if (children) for (const c of children) node.appendChild(c);
    return node;
  }

  function isEditable(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.isContentEditable) return true;
    const tag = node.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const t = (node.type || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'reset', 'submit', 'hidden'].includes(t);
    }
    return false;
  }

  function deepActiveElement() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function isHostOpen(host) {
    if (!host || !host.isConnected) return false;
    if (host.getAttribute('aria-hidden') === 'true') return false;
    if (host.style && host.style.display === 'none') return false;
    if (host.hidden) return false;
    return true;
  }

  /** Custom elements are often display:contents; return the first element that renders a box. */
  function renderTarget(row) {
    let node = row;
    for (let i = 0; node && i < 6; i++) {
      if (getComputedStyle(node).display !== 'contents') return node;
      node = node.firstElementChild;
    }
    return row;
  }

  const highlightSupported =
    typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
  const HIGHLIGHT_NAME = 'typeforsave-match';

  let uid = 0;

  /* ------------------------------------------------------------------------ *
   * Controller – one per dialog host element.
   * ------------------------------------------------------------------------ */
  class Controller {
    constructor(host) {
      this.host = host;
      this.variant = null;
      this.list = null;
      this.scrollEl = null;
      this.rows = [];
      this.visible = [];
      this.selected = null; // row element
      this.query = '';
      this.terms = [];
      this.open = false;
      this.ranges = [];
      this.titleCache = new WeakMap(); // row -> {raw, folded, nodes}
      this.idBase = 'typeforsave-' + ++uid;
      this.buildUi();
      this.hostObserver = new MutationObserver(() => schedule());
      this.hostObserver.observe(host, { attributes: true, attributeFilter: ['style', 'aria-hidden', 'hidden', 'opened'] });
    }

    buildUi() {
      const input = el('input', {
        class: 'typeforsave-input',
        type: 'text',
        role: 'combobox',
        'aria-autocomplete': 'list',
        'aria-expanded': 'true',
        'aria-label': msg('searchLabel'),
        placeholder: msg('searchPlaceholder'),
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        enterkeyhint: 'go',
        id: this.idBase + '-input',
      });
      const clear = el('button', {
        class: 'typeforsave-clear',
        type: 'button',
        'aria-label': msg('clearLabel'),
        title: msg('clearLabel'),
        tabindex: '-1',
      }, [svgIcon('typeforsave-clear-icon', ICON_CLEAR)]);
      const field = el('div', { class: 'typeforsave-field' }, [svgIcon('typeforsave-search-icon', ICON_SEARCH), input, clear]);
      const bar = el('div', { class: 'typeforsave-bar', 'data-typeforsave': '' }, [field]);

      const emptyTitle = el('div', { class: 'typeforsave-empty-title' });
      const emptyHint = el('div', { class: 'typeforsave-empty-hint' });
      const empty = el('div', {
        class: 'typeforsave-empty',
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'true',
        'data-typeforsave': '',
      }, [emptyTitle, emptyHint]);

      input.addEventListener('input', () => this.setQuery(input.value, true));
      clear.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
      clear.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.clearQuery();
        this.focusInput();
      });
      // Belt and braces: nothing typed in the field may reach YouTube. (The window-level
      // capture listener normally stops these before they get here.)
      for (const type of ['keydown', 'keypress', 'keyup']) {
        bar.addEventListener(type, (e) => {
          if (type === 'keydown' && e.key === 'Escape' && !this.query) return; // let YouTube close
          e.stopPropagation();
        });
      }
      this.input = input;
      this.clearBtn = clear;
      this.bar = bar;
      this.empty = empty;
      this.emptyTitle = emptyTitle;
      this.emptyHint = emptyHint;
    }

    /** Called on every (coalesced) scan with the list this host currently shows, or null. */
    sync(variant, list) {
      if (!list) {
        this.detach();
        this.updateOpen(false);
        return;
      }
      const listChanged = list !== this.list;
      this.variant = variant;
      this.list = list;
      this.scrollEl = list.closest(variant.scroll) || list;
      if (!this.host.contains(this.scrollEl)) this.scrollEl = list;
      this.anchor(listChanged);
      this.fitHeight();
      this.collectRows();
      this.applyFilter(false);
      this.updateOpen(isHostOpen(this.host));
    }

    /** Insert / re-insert the bar above the scrolling list and the empty state after the list. */
    anchor(force) {
      const target = this.scrollEl;
      if (force || !this.bar.isConnected || this.bar.nextElementSibling !== target) {
        target.parentNode.insertBefore(this.bar, target);
      }
      if (this.list.getAttribute('data-typeforsave-list') !== this.idBase) {
        this.list.setAttribute('data-typeforsave-list', this.idBase);
      }
      if (!this.list.id) this.list.id = this.idBase + '-list';
      this.input.setAttribute('aria-controls', this.list.id);
      if (force || !this.empty.isConnected || this.empty.previousElementSibling !== this.list) {
        this.list.after(this.empty);
      }
    }

    /**
     * YouTube sizes the list (inline max-height) so the sheet fits the viewport. The bar adds
     * height, so subtract it from the list instead of letting the whole sheet scroll.
     */
    fitHeight() {
      const list = this.list;
      const inlineMax = list.style.maxHeight;
      if (inlineMax && /px$/.test(inlineMax)) {
        const barH = this.bar.offsetHeight || 52;
        setVar(list, '--typeforsave-list-max', inlineMax);
        setVar(list, '--typeforsave-bar-h', barH + 'px');
        if (!list.hasAttribute('data-typeforsave-fit')) list.setAttribute('data-typeforsave-fit', '');
      } else if (list.hasAttribute('data-typeforsave-fit')) {
        list.removeAttribute('data-typeforsave-fit');
      }
    }

    collectRows() {
      this.rows = Array.from(this.list.querySelectorAll(this.variant.row));
    }

    detach() {
      if (this.bar.isConnected) this.bar.remove();
      if (this.empty.isConnected) this.empty.remove();
      if (this.list) {
        this.resetRows();
        this.list.removeAttribute('data-typeforsave-list');
        this.list.removeAttribute('data-typeforsave-fit');
        this.unlockHeight();
      }
      this.list = null;
      this.rows = [];
      this.visible = [];
      this.selected = null;
      this.query = '';
      this.terms = [];
      this.input.value = '';
      if (activeController === this) clearHighlights();
    }

    destroy() {
      this.detach();
      this.hostObserver.disconnect();
      if (activeController === this) activeController = null;
    }

    updateOpen(nowOpen) {
      const attached = this.bar.isConnected;
      nowOpen = nowOpen && attached;
      if (nowOpen && !this.open) {
        this.open = true;
        activeController = this;
        this.onOpen();
      } else if (!nowOpen && this.open) {
        this.open = false;
        this.onClose();
        if (activeController === this) activeController = null;
      }
    }

    onOpen() {
      const hadQuery = !!this.query;
      this.clearQuery();
      if (hadQuery && this.scrollEl) this.scrollEl.scrollTop = 0;
      this.focusInput();
      // YouTube moves focus to the first row after opening; take it back once it has done so.
      const host = this.host;
      for (const delay of [0, 60, 160, 320]) {
        setTimeout(() => {
          if (!this.open) return;
          const a = deepActiveElement();
          if (a === this.input) return;
          if (a && a !== document.body && !host.contains(a)) return; // user went elsewhere
          if (a && isEditable(a)) return;
          this.focusInput();
        }, delay);
      }
    }

    onClose() {
      this.clearQuery();
    }

    focusInput() {
      try {
        this.input.focus({ preventScroll: true });
      } catch (_) {
        this.input.focus();
      }
    }

    clearQuery() {
      this.input.value = '';
      this.select(null, false);
      this.setQuery('', false);
    }

    setQuery(q, fromTyping) {
      const prevActive = !!this.query.trim();
      this.query = q;
      this.terms = foldQuery(q);
      const active = this.terms.length > 0;
      if (active && !prevActive) this.lockHeight();
      if (!active && prevActive) this.unlockHeight();
      this.bar.toggleAttribute('data-has-text', q.length > 0);
      this.applyFilter(fromTyping);
    }

    lockHeight() {
      const s = this.scrollEl;
      if (!s) return;
      const h = s.offsetHeight;
      if (h > 0) {
        setVar(s, '--typeforsave-lock-h', h + 'px');
        s.setAttribute('data-typeforsave-locked', '');
      }
    }

    unlockHeight() {
      const s = this.scrollEl;
      if (!s) return;
      s.removeAttribute('data-typeforsave-locked');
      s.style.removeProperty('--typeforsave-lock-h');
    }

    titleInfo(row) {
      const titleEl = row.querySelector(this.variant.title);
      const raw = titleEl ? titleEl.textContent || '' : '';
      let info = this.titleCache.get(row);
      if (!info || info.raw !== raw || info.el !== titleEl) {
        const folded = foldWithMap(raw);
        info = { raw, el: titleEl, folded };
        this.titleCache.set(row, info);
      }
      if (!titleEl && !info.raw) {
        // Fallback: the toggle's accessible name, or the row text.
        const t = row.querySelector(this.variant.toggle);
        const alt = (t && t.getAttribute('aria-label')) || row.textContent || '';
        info = { raw: '', el: null, folded: foldWithMap(alt) };
      }
      return info;
    }

    /**
     * Show/hide rows, update highlight ranges, the selection and the empty state.
     * @param {boolean} preselect select the first match (while typing)
     */
    applyFilter(preselect) {
      if (!this.list) return;
      const terms = this.terms;
      const visible = [];
      const ranges = [];
      for (const row of this.rows) {
        const info = this.titleInfo(row);
        const text = info.folded.text;
        let match = true;
        for (const t of terms) {
          if (text.indexOf(t) === -1) {
            match = false;
            break;
          }
        }
        if (match) {
          visible.push(row);
          if (row.hasAttribute('data-typeforsave-hidden')) row.removeAttribute('data-typeforsave-hidden');
          if (terms.length && info.el && highlightSupported) collectRanges(info, terms, ranges);
        } else if (!row.hasAttribute('data-typeforsave-hidden')) {
          row.setAttribute('data-typeforsave-hidden', '');
        }
      }
      this.visible = visible;
      this.ranges = ranges;
      if (activeController === this || this.open) setHighlights(ranges);

      // Selection: while typing, the first match is pre-selected; an emptied query drops it.
      let sel = this.selected;
      if (sel && visible.indexOf(sel) === -1) sel = null;
      if (terms.length) {
        if (preselect || !sel) sel = visible[0] || null;
        if (preselect && this.scrollEl) this.scrollEl.scrollTop = 0;
      } else if (preselect) {
        sel = null;
      }
      this.select(sel, false);

      // Empty state
      const none = terms.length > 0 && visible.length === 0;
      this.bar.toggleAttribute('data-empty', none);
      this.empty.toggleAttribute('data-show', none);
      const title = none ? msg('noMatch', this.query.trim()) : '';
      const hint = none ? msg('createHint') : '';
      if (this.emptyTitle.textContent !== title) this.emptyTitle.textContent = title;
      if (this.emptyHint.textContent !== hint) this.emptyHint.textContent = hint;
    }

    resetRows() {
      for (const row of this.rows) row.removeAttribute('data-typeforsave-hidden');
      this.select(null, false);
      if (activeController === this) clearHighlights();
    }

    select(row, scroll) {
      const prevTarget = this.selectedTarget;
      const target = row ? renderTarget(row) : null;
      if (prevTarget && prevTarget !== target) prevTarget.removeAttribute('data-typeforsave-active');
      this.selected = row;
      this.selectedTarget = target;
      if (!row) {
        this.input.removeAttribute('aria-activedescendant');
        return;
      }
      if (!target.hasAttribute('data-typeforsave-active')) target.setAttribute('data-typeforsave-active', '');
      const opt = row.querySelector(this.variant.toggle) || row;
      if (!opt.id) opt.id = this.idBase + '-opt-' + ++uid;
      if (this.input.getAttribute('aria-activedescendant') !== opt.id) {
        this.input.setAttribute('aria-activedescendant', opt.id);
      }
      if (scroll) this.scrollIntoView(target);
    }

    scrollIntoView(target) {
      const s = this.scrollEl;
      if (!s || !target) return;
      const sr = s.getBoundingClientRect();
      const tr = target.getBoundingClientRect();
      if (tr.top < sr.top) s.scrollTop -= sr.top - tr.top;
      else if (tr.bottom > sr.bottom) s.scrollTop += tr.bottom - sr.bottom;
    }

    move(delta) {
      const v = this.visible;
      if (!v.length) return;
      let i = this.selected ? v.indexOf(this.selected) : -1;
      if (i === -1) i = delta > 0 ? 0 : v.length - 1;
      else i = Math.max(0, Math.min(v.length - 1, i + delta));
      this.select(v[i], true);
    }

    pageSize() {
      const s = this.scrollEl;
      const first = this.visible[0];
      if (!s || !first) return 1;
      const h = renderTarget(first).offsetHeight || 48;
      return Math.max(1, Math.floor(s.clientHeight / h) - 1);
    }

    toggleSelected() {
      const row = this.selected;
      if (!row) return false;
      const t = row.querySelector(this.variant.toggle) || row;
      t.click();
      return true;
    }

    createFromQuery() {
      const name = this.query.trim();
      const root = this.list.closest(this.variant.root) || this.host;
      const btn = root.querySelector(this.variant.newPlaylist) || this.host.querySelector(this.variant.newPlaylist);
      if (!btn) return false;
      btn.click();
      prefillNewPlaylist(name);
      return true;
    }

    /** Keyboard handling for events targeted at the search field. Returns true if handled. */
    handleInputKey(e) {
      if (e.isComposing || e.keyCode === 229) return false;
      const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
      switch (e.key) {
        case 'ArrowDown':
          if (!plain) return false;
          this.move(1);
          return true;
        case 'ArrowUp':
          if (!plain) return false;
          this.move(-1);
          return true;
        case 'PageDown':
          this.move(this.pageSize());
          return true;
        case 'PageUp':
          this.move(-this.pageSize());
          return true;
        case 'Enter':
          if (!plain || e.shiftKey) return false;
          if (this.terms.length && this.visible.length === 0) {
            this.createFromQuery();
          } else if (this.toggleSelected()) {
            this.input.select();
          }
          return true;
        case 'Escape':
          if (this.query) {
            this.clearQuery();
            return true;
          }
          return false;
        default:
          return false;
      }
    }

    /** Insert a character typed while focus was elsewhere in the page/dialog. */
    typeFromOutside(e) {
      const input = this.input;
      this.focusInput();
      if (e.key === 'Backspace') {
        input.value = input.value.slice(0, -1);
      } else {
        input.value += e.key;
      }
      const end = input.value.length;
      input.setSelectionRange(end, end);
      this.setQuery(input.value, true);
    }
  }

  function setVar(node, name, value) {
    if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
  }

  /* ------------------------------------------------------------------------ *
   * Highlights (CSS Custom Highlight API – no DOM changes)
   * ------------------------------------------------------------------------ */
  let highlight = null;
  function setHighlights(ranges) {
    if (!highlightSupported) return;
    if (!highlight) {
      highlight = new Highlight();
      CSS.highlights.set(HIGHLIGHT_NAME, highlight);
    }
    highlight.clear();
    for (const r of ranges) highlight.add(r);
  }
  function clearHighlights() {
    if (highlight) highlight.clear();
  }

  /** Map original-string offsets to DOM ranges over the title's text nodes. */
  function collectRanges(info, terms, out) {
    const { folded, el: titleEl, raw } = info;
    const spans = [];
    for (const t of terms) {
      let from = 0;
      for (;;) {
        const at = folded.text.indexOf(t, from);
        if (at === -1) break;
        spans.push([folded.starts[at], folded.ends[at + t.length - 1]]);
        from = at + t.length;
      }
    }
    if (!spans.length) return;
    // Merge overlaps so overlapping terms don't double-paint.
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [spans[0]];
    for (let i = 1; i < spans.length; i++) {
      const last = merged[merged.length - 1];
      if (spans[i][0] <= last[1]) last[1] = Math.max(last[1], spans[i][1]);
      else merged.push(spans[i]);
    }
    // Text nodes with their offsets in `raw`.
    const nodes = [];
    const walker = document.createTreeWalker(titleEl, NodeFilter.SHOW_TEXT);
    let pos = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ n, start: pos });
      pos += n.data.length;
    }
    if (pos !== raw.length || !nodes.length) return;
    const locate = (offset, isEnd) => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const { n, start } = nodes[i];
        if (offset > start || (offset === start && !isEnd) || i === 0) {
          return [n, Math.min(offset - start, n.data.length)];
        }
      }
      return [nodes[0].n, 0];
    };
    for (const [a, b] of merged) {
      try {
        const r = new Range();
        const [sn, so] = locate(a, false);
        const [en, eo] = locate(b, true);
        r.setStart(sn, so);
        r.setEnd(en, eo);
        out.push(r);
      } catch (_) {
        /* stale node – ignore */
      }
    }
  }

  /* ------------------------------------------------------------------------ *
   * "New playlist" prefill (best effort)
   * ------------------------------------------------------------------------ */
  function prefillNewPlaylist(name) {
    if (!name) return;
    const deadline = Date.now() + 3000;
    const tryFill = () => {
      const fields = Array.from(document.querySelectorAll(SEL.newPlaylistField));
      const field = fields.find((f) => f.getClientRects().length > 0 && !f.closest('[data-typeforsave]'));
      if (field) {
        const proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        try {
          field.focus({ preventScroll: true });
        } catch (_) {
          field.focus();
        }
        setter.call(field, name);
        field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        field.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        const end = field.value.length;
        try {
          field.setSelectionRange(end, end);
        } catch (_) {
          /* not all inputs support selection */
        }
        return;
      }
      if (Date.now() < deadline) setTimeout(tryFill, 50);
    };
    setTimeout(tryFill, 30);
  }

  /* ------------------------------------------------------------------------ *
   * Scanning – observe ONLY ytd-popup-container, coalesced with rAF.
   * ------------------------------------------------------------------------ */
  const controllers = new Map(); // host -> Controller
  let activeController = null;
  let popupContainer = null;
  let popupObserver = null;
  let bootObserver = null;
  let scheduled = false;

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }

  function findHost(list) {
    const host = list.closest(SEL.host);
    if (host && popupContainer.contains(host)) return host;
    // Fallback: the direct child of the popup container that holds the list.
    let node = list;
    while (node && node.parentElement !== popupContainer) node = node.parentElement;
    return node || null;
  }

  function scan() {
    if (!popupContainer || !popupContainer.isConnected) {
      boot();
      return;
    }
    const seen = new Map(); // host -> [variant, list]
    for (const variant of SEL.variants) {
      for (const list of popupContainer.querySelectorAll(variant.list)) {
        if (list.closest('[data-typeforsave]')) continue;
        if (!list.querySelector(variant.row)) continue;
        const host = findHost(list);
        if (!host || seen.has(host)) continue;
        seen.set(host, [variant, list]);
      }
    }
    for (const [host, [variant, list]] of seen) {
      let c = controllers.get(host);
      if (!c) {
        c = new Controller(host);
        controllers.set(host, c);
      }
      c.sync(variant, list);
    }
    for (const [host, c] of controllers) {
      if (!host.isConnected) {
        c.destroy();
        controllers.delete(host);
      } else if (!seen.has(host)) {
        c.sync(null, null);
      }
    }
    if (activeController && !activeController.open) activeController = null;
    if (!activeController) {
      for (const c of controllers.values()) if (c.open) activeController = c;
    }
  }

  function attach(container) {
    popupContainer = container;
    if (popupObserver) popupObserver.disconnect();
    popupObserver = new MutationObserver(schedule);
    popupObserver.observe(container, { childList: true, subtree: true });
    schedule();
  }

  /** Until ytd-popup-container exists, a cheap observer that only checks for it. */
  function boot() {
    const live = document.getElementsByTagName(SEL.popupContainer);
    if (live.length) {
      attach(live[0]);
      return;
    }
    if (bootObserver) return;
    bootObserver = new MutationObserver(() => {
      if (live.length) {
        bootObserver.disconnect();
        bootObserver = null;
        attach(live[0]);
      }
    });
    bootObserver.observe(document.documentElement || document, { childList: true, subtree: true });
  }

  /* ------------------------------------------------------------------------ *
   * Keyboard – window-level, CAPTURE phase, registered at document_start so it
   * runs before YouTube's own hotkey handlers.
   * ------------------------------------------------------------------------ */
  function currentController() {
    const c = activeController;
    if (c && c.open && c.bar.isConnected && isHostOpen(c.host)) return c;
    return null;
  }

  function isPrintable(e) {
    if (e.isComposing || e.keyCode === 229 || typeof e.key !== 'string') return false;
    if (Array.from(e.key).length !== 1) return false; // named keys ("Enter", "F5", …)
    const altGr = e.getModifierState && e.getModifierState('AltGraph');
    if ((e.ctrlKey || e.metaKey || e.altKey) && !altGr) return false;
    return true;
  }

  // Keys whose keydown we consumed: swallow their keyup too, so YouTube never sees half a key.
  const consumed = new Set();

  function onKeyDown(e) {
    const c = currentController();
    if (!c) return;
    const target = e.composedPath ? e.composedPath()[0] : e.target;
    if (target === c.input || c.bar.contains(target)) {
      if (target === c.input && c.handleInputKey(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        consumed.add(e.code || e.key);
        return;
      }
      if (e.key === 'Escape') return; // empty field: YouTube closes the dialog
      if (e.key === 'Tab') return; // let focus move normally
      e.stopImmediatePropagation(); // typing never reaches YouTube hotkeys
      return;
    }
    // Focus is on the page or the dialog, not in another text field: type into the search.
    if (isEditable(target) || isEditable(deepActiveElement())) return;
    const onControl = target && target.closest && target.closest('button, [role="button"], [role="menuitem"], [role="checkbox"], a[href]');
    if (e.key === ' ' && onControl) return; // Space activates the focused control
    if (isPrintable(e) || (e.key === 'Backspace' && c.input.value && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      consumed.add(e.code || e.key);
      c.typeFromOutside(e);
    }
  }

  function onKeyOther(e) {
    const id = e.code || e.key;
    if (e.type === 'keyup' && consumed.has(id)) {
      consumed.delete(id);
      e.stopImmediatePropagation();
      return;
    }
    const c = currentController();
    if (!c) return;
    const target = e.composedPath ? e.composedPath()[0] : e.target;
    if (target === c.input || c.bar.contains(target)) {
      if (e.key === 'Escape' || e.key === 'Tab') return;
      e.stopImmediatePropagation();
    }
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keypress', onKeyOther, true);
  window.addEventListener('keyup', onKeyOther, true);
  window.addEventListener('resize', schedule, { passive: true });

  boot();
})();
