/*
 * TypeForSave – shared core
 * Loaded before the per-site script (youtube.js / instagram.js) in the same content-script
 * world. Holds everything that doesn't depend on a site's markup: i18n, accent-insensitive
 * matching, DOM helpers and key classification. Exposed as globalThis.__typeforsaveCore.
 *
 * Never uses innerHTML (YouTube enforces Trusted Types); all DOM is built with
 * createElement / createElementNS.
 */
(() => {
  'use strict';

  if (globalThis.__typeforsaveCore) return;

  /* ------------------------------------------------------------------------ *
   * i18n
   * ------------------------------------------------------------------------ */
  const FALLBACK_MESSAGES = {
    searchPlaceholder: 'Search playlists',
    searchLabel: 'Search playlists',
    clearLabel: 'Clear search',
    noMatch: 'No playlists match “$1”',
    createHint: 'Press Enter to create it as a new playlist',
    igSearchPlaceholder: 'Search collections',
    igSearchLabel: 'Search collections',
    igNoMatch: 'No collections match “$1”',
    igCreateHint: 'Press Enter to create it as a new collection',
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

  /** True when every term occurs in the folded text. */
  function matchesAll(foldedText, terms) {
    for (const t of terms) if (foldedText.indexOf(t) === -1) return false;
    return true;
  }

  /**
   * Merged [start, end) spans in the ORIGINAL string covered by any term.
   * @param {{text: string, starts: number[], ends: number[]}} folded
   */
  function matchSpans(folded, terms) {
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
    if (!spans.length) return spans;
    // Merge overlaps so overlapping terms don't double-paint.
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [spans[0]];
    for (let i = 1; i < spans.length; i++) {
      const last = merged[merged.length - 1];
      if (spans[i][0] <= last[1]) last[1] = Math.max(last[1], spans[i][1]);
      else merged.push(spans[i]);
    }
    return merged;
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

  /** The search field + clear button, shared by every site. Returns the parts. */
  function buildSearchBar({ placeholder, label, id, siteClass }) {
    const input = el('input', {
      class: 'typeforsave-input',
      type: 'text',
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'true',
      'aria-label': label,
      placeholder,
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
      id,
    });
    const clear = el('button', {
      class: 'typeforsave-clear',
      type: 'button',
      'aria-label': msg('clearLabel'),
      title: msg('clearLabel'),
      tabindex: '-1',
    }, [svgIcon('typeforsave-clear-icon', ICON_CLEAR)]);
    const field = el('div', { class: 'typeforsave-field' }, [svgIcon('typeforsave-search-icon', ICON_SEARCH), input, clear]);
    const bar = el('div', { class: 'typeforsave-bar' + (siteClass ? ' ' + siteClass : ''), 'data-typeforsave': '' }, [field]);
    clear.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
    return { bar, input, clear };
  }

  /** Live-region empty state ("No … match"). Always in the DOM; collapses when idle. */
  function buildEmptyState(siteClass) {
    const title = el('div', { class: 'typeforsave-empty-title' });
    const hint = el('div', { class: 'typeforsave-empty-hint' });
    const box = el('div', {
      class: 'typeforsave-empty' + (siteClass ? ' ' + siteClass : ''),
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': 'true',
      'data-typeforsave': '',
    }, [title, hint]);
    return {
      box,
      set(titleText, hintText) {
        box.toggleAttribute('data-show', !!titleText);
        if (title.textContent !== titleText) title.textContent = titleText;
        if (hint.textContent !== hintText) hint.textContent = hintText;
      },
    };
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

  function focusNoScroll(node) {
    try {
      node.focus({ preventScroll: true });
    } catch (_) {
      node.focus();
    }
  }

  function isPrintable(e) {
    if (e.isComposing || e.keyCode === 229 || typeof e.key !== 'string') return false;
    if (Array.from(e.key).length !== 1) return false; // named keys ("Enter", "F5", …)
    const altGr = e.getModifierState && e.getModifierState('AltGraph');
    if ((e.ctrlKey || e.metaKey || e.altKey) && !altGr) return false;
    return true;
  }

  /** Append a key typed while focus was elsewhere to the search field. */
  function typeInto(input, e) {
    focusNoScroll(input);
    if (e.key === 'Backspace') input.value = input.value.slice(0, -1);
    else input.value += e.key;
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }

  /**
   * Fill a framework-controlled text field (React, Polymer) the way typing would: use the
   * native value setter so the framework's own tracker sees the change, then fire input/change.
   * Waits up to 3 s for the field to appear.
   */
  function prefillField(selector, name) {
    if (!name) return;
    const deadline = Date.now() + 3000;
    const tryFill = () => {
      const fields = Array.from(document.querySelectorAll(selector));
      const field = fields.find((f) => f.getClientRects().length > 0 && !f.closest('[data-typeforsave]'));
      if (field) {
        const proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        focusNoScroll(field);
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

  globalThis.__typeforsaveCore = Object.freeze({
    msg,
    foldWithMap,
    foldQuery,
    matchesAll,
    matchSpans,
    el,
    svgIcon,
    buildSearchBar,
    buildEmptyState,
    isEditable,
    deepActiveElement,
    focusNoScroll,
    isPrintable,
    typeInto,
    prefillField,
  });
})();
