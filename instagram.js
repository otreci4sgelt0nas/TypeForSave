/*
 * TypeForSave – Collection Search for Instagram
 * Adds a filter-as-you-type search field to the "Collections" popup that opens from a post's
 * save (bookmark) button on instagram.com.
 *
 * Content script only. No permissions, no network, no storage, no analytics.
 * Shared helpers (matching, i18n, DOM building) live in core.js, which loads first.
 *
 * Instagram renders the collection list as a VIRTUAL list: only the ~10 rows near the scroll
 * position exist in the DOM, the rest is padding. Hiding rows therefore can't work. Instead:
 *   1. On the first keystroke the real list is scrolled through once (hidden, in place) to
 *      read every collection's name and thumbnail.
 *   2. Matches are shown in our own list, laid over the real one.
 *   3. Enter / click scrolls the real list to that collection and clicks its row, so saving
 *      goes through Instagram's own code.
 * Instagram's own elements are never removed or rewritten; only data attributes are added.
 */
(() => {
  'use strict';

  if (window.__typeforsaveIgLoaded) return;
  window.__typeforsaveIgLoaded = true;

  const {
    msg, foldWithMap, foldQuery, matchesAll, matchSpans, el, buildSearchBar, buildEmptyState,
    isEditable, deepActiveElement, focusNoScroll, isPrintable, typeInto, prefillField,
  } = globalThis.__typeforsaveCore;

  /* ------------------------------------------------------------------------ *
   * SELECTORS – the only place that knows Instagram's markup.
   * Instagram's class names are generated and its texts are translated, so the popup is
   * recognised by structure only (see README → "Fixing selectors").
   *
   *   <body> > div (portal)
   *     … <h4>Collections</h4> … [role=button] (+ New collection)
   *     … <hr>
   *       <div> … <div style="overflow-y:auto">           ← scroller
   *                 <div style="padding-top/bottom">      ← list (virtual)
   *                   <div role=button> thumb <span dir=auto>Name</span></div>  ← row
   * ------------------------------------------------------------------------ */
  const SEL = {
    // Direct children of <body> that are NOT popup portals (the app root). Never observed.
    appRoot: '[id^="mount_"]',
    heading: 'h4',
    separator: 'hr',
    row: '[role="button"]',
    rowTitle: 'span[dir="auto"]',
    // The "+" button in the popup header (the header's only button).
    addButton: '[role="button"]',
    // The name field of the "New collection" dialog that "+" opens.
    newCollectionField: 'input[name="collectionName"]',
  };

  const ROW_FALLBACK_H = 50;
// How long to wait at the bottom of the list for Instagram to load another page.
const PAGE_WAIT_MS = 1200;

  let uid = 0;
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ------------------------------------------------------------------------ *
   * Popup detection
   * ------------------------------------------------------------------------ */
  function isScrollable(node) {
    const oy = getComputedStyle(node).overflowY;
    return oy === 'auto' || oy === 'scroll';
  }

  /**
   * Find the collections popup inside one portal.
   * @returns {null | {hr: Element, scroller: Element, list: Element, addBtn: Element|null}}
   */
  function findPopup(portal) {
    for (const hr of portal.querySelectorAll(SEL.separator)) {
      const listWrap = hr.nextElementSibling;
      if (!listWrap || listWrap.closest('[data-typeforsave]')) continue;
      let row = null;
      for (const r of listWrap.querySelectorAll(SEL.row)) {
        if (r.querySelector(SEL.rowTitle) && !r.closest('[data-typeforsave]')) {
          row = r;
          break;
        }
      }
      if (!row) continue;
      const list = row.parentElement;
      let scroller = list.parentElement;
      for (let n = list.parentElement; n && n !== hr.parentElement; n = n.parentElement) {
        if (isScrollable(n)) {
          scroller = n;
          break;
        }
      }
      // The header (with the h4) shares an ancestor with the hr.
      let root = hr.parentElement;
      while (root && root !== portal && !root.querySelector(SEL.heading)) root = root.parentElement;
      if (!root || !root.querySelector(SEL.heading)) continue;
      let addBtn = null;
      for (const b of root.querySelectorAll(SEL.addButton)) {
        if (!listWrap.contains(b) && !b.closest('[data-typeforsave]')) {
          addBtn = b;
          break;
        }
      }
      return { hr, scroller, list, addBtn };
    }
    return null;
  }

  /* ------------------------------------------------------------------------ *
   * Controller – one per open popup.
   * ------------------------------------------------------------------------ */
  class Controller {
    constructor(portal, found) {
      this.portal = portal;
      this.idBase = 'typeforsave-ig-' + ++uid;
      this.items = []; // sparse: index -> {index, name, folded, thumb}
      this.harvested = false;
      this.harvesting = null;
      this.visible = []; // items matching the query
      this.selIndex = -1; // index into this.visible
      this.query = '';
      this.terms = [];
      this.alive = true;
      this.busy = false;
      this.buildUi();
      this.sync(found);
      this.onOpen();
    }

    buildUi() {
      const { bar, input, clear } = buildSearchBar({
        placeholder: msg('igSearchPlaceholder'),
        label: msg('igSearchLabel'),
        id: this.idBase + '-input',
        siteClass: 'typeforsave-ig',
      });
      const results = el('div', {
        class: 'typeforsave-ig-results',
        role: 'listbox',
        id: this.idBase + '-list',
        'aria-label': msg('igSearchLabel'),
        'aria-busy': 'false',
        'data-typeforsave': '',
      });
      const empty = buildEmptyState('typeforsave-ig');
      results.appendChild(empty.box);
      input.setAttribute('aria-controls', results.id);
      input.addEventListener('input', () => this.setQuery(input.value, true));
      clear.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.clearQuery();
        focusNoScroll(input);
      });
      results.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
      results.addEventListener('click', (e) => {
        const opt = e.target.closest && e.target.closest('.typeforsave-ig-option');
        if (!opt) return;
        e.preventDefault();
        e.stopPropagation();
        const i = this.visible.findIndex((it) => String(it.index) === opt.dataset.index);
        if (i !== -1) {
          this.select(i, false);
          this.activateSelected();
        }
      });
      results.addEventListener('mousemove', (e) => {
        const opt = e.target.closest && e.target.closest('.typeforsave-ig-option');
        if (!opt || opt.hasAttribute('data-active')) return;
        const i = this.visible.findIndex((it) => String(it.index) === opt.dataset.index);
        if (i !== -1) this.select(i, false);
      });
      for (const type of ['keydown', 'keypress', 'keyup']) {
        bar.addEventListener(type, (e) => {
          if (type === 'keydown' && e.key === 'Escape' && !this.query) return; // let Instagram handle it
          e.stopPropagation();
        });
      }
      this.bar = bar;
      this.input = input;
      this.results = results;
      this.emptyState = empty;
    }

    /** (Re)attach to the popup's current elements. Instagram may re-render parts of it. */
    sync(found) {
      this.hr = found.hr;
      this.scroller = found.scroller;
      this.list = found.list;
      this.addBtn = found.addBtn;
      if (this.bar.nextElementSibling !== this.hr) this.hr.parentNode.insertBefore(this.bar, this.hr);
      if (this.results.previousElementSibling !== this.scroller) this.scroller.after(this.results);
      if (this.terms.length) this.cover(true);
    }

    onOpen() {
      // Take focus so typing goes straight into the field – unless the user is typing
      // somewhere else (e.g. a comment) while the popup happens to open under the mouse.
      const a = deepActiveElement();
      if (a && a !== document.body && isEditable(a)) return;
      focusNoScroll(this.input);
    }

    destroy() {
      this.alive = false;
      this.cover(false);
      this.bar.remove();
      this.results.remove();
    }

    rowHeight() {
      const r = this.list && this.list.querySelector(SEL.row);
      return (r && r.getBoundingClientRect().height) || ROW_FALLBACK_H;
    }

    /** Show our results over the real list (which keeps its size and scroll position). */
    cover(on) {
      const s = this.scroller;
      if (!s) return;
      if (on) {
        if (!s.hasAttribute('data-typeforsave-ig-covered')) {
          const h = s.getBoundingClientRect().height;
          this.results.style.setProperty('--typeforsave-ig-h', Math.max(h, 2 * ROW_FALLBACK_H) + 'px');
          s.setAttribute('data-typeforsave-ig-covered', '');
          s.style.setProperty('--typeforsave-ig-h', h + 'px');
        }
        this.results.setAttribute('data-show', '');
      } else {
        s.removeAttribute('data-typeforsave-ig-covered');
        s.style.removeProperty('--typeforsave-ig-h');
        this.results.removeAttribute('data-show');
      }
    }

    /* ---- Reading the virtual list ---------------------------------------- */

    /** Record every row currently rendered. Returns true if something new was found. */
    readRendered() {
      const list = this.list;
      if (!list || !list.isConnected) return false;
      const h = this.rowHeight();
      const top = list.getBoundingClientRect().top;
      let added = false;
      for (const row of list.querySelectorAll(SEL.row)) {
        const t = row.querySelector(SEL.rowTitle);
        if (!t) continue;
        const name = (t.textContent || '').trim();
        if (!name) continue;
        const index = Math.round((row.getBoundingClientRect().top - top) / h);
        const prev = this.items[index];
        if (prev && prev.name === name) continue;
        this.items[index] = { index, name, folded: foldWithMap(name), thumb: thumbOf(row) };
        added = true;
      }
      return added;
    }

    /**
     * Scroll the (covered) real list from top to bottom once, reading every row. Instagram
     * loads collections in pages (a spacer at the end triggers the next one), so at the bottom
     * wait for the list to grow before calling it complete.
     */
    harvest() {
      if (this.harvesting) return this.harvesting;
      this.results.setAttribute('aria-busy', 'true');
      this.harvesting = (async () => {
        const s = this.scroller;
        const start = s.scrollTop;
        s.scrollTop = 0;
        await nextFrame();
        for (let guard = 0; guard < 5000 && this.alive; guard++) {
          if (this.readRendered()) this.applyFilter(false);
          const max = s.scrollHeight - s.clientHeight;
          if (s.scrollTop >= max - 1) {
            const before = s.scrollHeight;
            let waited = 0;
            while (this.alive && s.scrollHeight === before && waited < PAGE_WAIT_MS) {
              await sleep(100);
              waited += 100;
            }
            if (s.scrollHeight === before) break; // no further page
            continue;
          }
          // Step by less than a screen so rows straddling the edge are read on some step.
          const h = this.rowHeight();
          s.scrollTop = Math.min(max, s.scrollTop + Math.max(h, s.clientHeight - h));
          await nextFrame();
          await nextFrame();
        }
        if (!this.alive) return;
        if (this.readRendered()) this.applyFilter(false);
        s.scrollTop = start;
        // Indices stay as measured (they're scroll offsets); a row that was never read is
        // simply missing from the results rather than shifting the ones after it.
        this.harvested = true;
        this.applyFilter(false);
        this.results.setAttribute('aria-busy', 'false');
      })();
      return this.harvesting;
    }

    /* ---- Query & results ------------------------------------------------- */

    clearQuery() {
      this.input.value = '';
      this.setQuery('', false);
    }

    setQuery(q, fromTyping) {
      this.query = q;
      this.terms = foldQuery(q);
      this.bar.toggleAttribute('data-has-text', q.length > 0);
      if (this.terms.length) {
        this.cover(true);
        if (!this.harvested) {
          this.readRendered();
          this.harvest();
        }
      } else {
        this.cover(false);
      }
      this.applyFilter(fromTyping);
    }

    applyFilter(preselect) {
      const terms = this.terms;
      const prevSel = this.visible[this.selIndex];
      const visible = terms.length
        ? this.items.filter((it) => it && matchesAll(it.folded.text, terms))
        : [];
      this.visible = visible;
      this.render();
      let i = -1;
      if (visible.length) {
        if (!preselect && prevSel) i = visible.indexOf(prevSel);
        if (i === -1) i = 0;
      }
      this.select(i, true);
      const none = terms.length > 0 && visible.length === 0 && this.harvested;
      this.bar.toggleAttribute('data-empty', none);
      this.emptyState.set(none ? msg('igNoMatch', this.query.trim()) : '', none ? msg('igCreateHint') : '');
    }

    render() {
      const frag = document.createDocumentFragment();
      for (const it of this.visible) {
        const thumb = el('span', { class: 'typeforsave-ig-thumb', 'aria-hidden': 'true' });
        if (it.thumb) thumb.style.backgroundImage = it.thumb;
        const name = el('span', { class: 'typeforsave-ig-name', dir: 'auto' });
        appendHighlighted(name, it.name, matchSpans(it.folded, this.terms));
        frag.appendChild(el('div', {
          class: 'typeforsave-ig-option',
          role: 'option',
          id: this.idBase + '-opt-' + it.index,
          'aria-selected': 'false',
          'data-index': String(it.index),
        }, [thumb, name]));
      }
      for (const old of Array.from(this.results.querySelectorAll('.typeforsave-ig-option'))) old.remove();
      this.results.insertBefore(frag, this.emptyState.box);
    }

    select(i, scroll) {
      const opts = this.results.querySelectorAll('.typeforsave-ig-option');
      const prev = this.results.querySelector('.typeforsave-ig-option[data-active]');
      if (prev) {
        prev.removeAttribute('data-active');
        prev.setAttribute('aria-selected', 'false');
      }
      this.selIndex = i;
      const opt = i >= 0 ? opts[i] : null;
      if (!opt) {
        this.input.removeAttribute('aria-activedescendant');
        return;
      }
      opt.setAttribute('data-active', '');
      opt.setAttribute('aria-selected', 'true');
      this.input.setAttribute('aria-activedescendant', opt.id);
      if (scroll) {
        const r = this.results;
        if (opt.offsetTop < r.scrollTop) r.scrollTop = opt.offsetTop;
        else if (opt.offsetTop + opt.offsetHeight > r.scrollTop + r.clientHeight) {
          r.scrollTop = opt.offsetTop + opt.offsetHeight - r.clientHeight;
        }
      }
    }

    move(delta) {
      const n = this.visible.length;
      if (!n) return;
      let i = this.selIndex;
      if (i === -1) i = delta > 0 ? 0 : n - 1;
      else i = Math.max(0, Math.min(n - 1, i + delta));
      this.select(i, true);
    }

    pageSize() {
      const opt = this.results.querySelector('.typeforsave-ig-option');
      const h = (opt && opt.offsetHeight) || ROW_FALLBACK_H;
      return Math.max(1, Math.floor(this.results.clientHeight / h) - 1);
    }

    /* ---- Acting through Instagram's own rows ------------------------------ */

    /** Scroll the real list until the row for `item` is rendered; return it (or null). */
    async revealRow(item) {
      const s = this.scroller;
      const h = this.rowHeight();
      s.scrollTop = Math.max(0, item.index * h - (s.clientHeight - h) / 2);
      for (let tries = 0; tries < 30 && this.alive; tries++) {
        const top = this.list.getBoundingClientRect().top;
        for (const row of this.list.querySelectorAll(SEL.row)) {
          const t = row.querySelector(SEL.rowTitle);
          if (!t || (t.textContent || '').trim() !== item.name) continue;
          if (Math.round((row.getBoundingClientRect().top - top) / h) === item.index) return row;
        }
        await nextFrame();
      }
      return null;
    }

    async activateSelected() {
      const item = this.visible[this.selIndex];
      if (!item || this.busy) return;
      this.busy = true;
      try {
        const row = await this.revealRow(item);
        if (!row || !this.alive) return;
        row.click();
        if (this.alive && this.bar.isConnected) this.input.select();
      } finally {
        this.busy = false;
      }
    }

    async enter() {
      if (this.terms.length && !this.harvested) await this.harvest();
      if (!this.alive) return;
      if (this.terms.length && this.visible.length === 0) {
        const name = this.query.trim();
        if (this.addBtn && this.addBtn.isConnected) {
          this.addBtn.click();
          prefillField(SEL.newCollectionField, name);
        }
        return;
      }
      await this.activateSelected();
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
          if (!this.terms.length) return false;
          this.enter();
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
  }

  /** The row's thumbnail as a CSS background-image value (Instagram paints it as a background). */
  function thumbOf(row) {
    const img = row.querySelector('img[src]');
    if (img) return 'url("' + img.currentSrc.replace(/["\\]/g, '\\$&') + '")';
    for (const n of row.querySelectorAll('div, span')) {
      const bg = getComputedStyle(n).backgroundImage;
      if (bg && bg.startsWith('url(')) return bg;
    }
    return '';
  }

  /** Append `text` to `parent`, wrapping the [start, end) spans in <mark>. */
  function appendHighlighted(parent, text, spans) {
    let pos = 0;
    for (const [a, b] of spans) {
      if (a > pos) parent.appendChild(document.createTextNode(text.slice(pos, a)));
      parent.appendChild(el('mark', { class: 'typeforsave-ig-mark', text: text.slice(a, b) }));
      pos = b;
    }
    if (pos < text.length) parent.appendChild(document.createTextNode(text.slice(pos)));
  }

  /* ------------------------------------------------------------------------ *
   * Scanning – watch <body>'s children (portals appear and vanish there) and the
   * subtree of each popup portal. The app root is never observed.
   * ------------------------------------------------------------------------ */
  let controller = null; // at most one collections popup is open at a time
  const portalObservers = new Map(); // portal -> MutationObserver
  const dirty = new Set();
  let scheduled = false;

  function schedule(portal) {
    if (portal) dirty.add(portal);
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }

  function isPortal(node) {
    return node && node.nodeType === 1 && node.tagName === 'DIV' && node.parentElement === document.body &&
      !node.matches(SEL.appRoot) && !node.hasAttribute('data-typeforsave');
  }

  function watchPortal(portal) {
    if (portalObservers.has(portal)) return;
    const mo = new MutationObserver((records) => {
      // Ignore mutations we caused ourselves (our bar and result list).
      for (const r of records) {
        const t = r.target;
        if (!(t.closest && t.closest('[data-typeforsave]'))) {
          schedule(portal);
          return;
        }
      }
    });
    mo.observe(portal, { childList: true, subtree: true });
    portalObservers.set(portal, mo);
    schedule(portal);
  }

  function scan() {
    for (const [portal, mo] of portalObservers) {
      if (!portal.isConnected) {
        mo.disconnect();
        portalObservers.delete(portal);
        dirty.delete(portal);
      }
    }
    if (controller && !controller.portal.isConnected) {
      controller.destroy();
      controller = null;
    }
    if (controller) {
      const found = findPopup(controller.portal);
      if (!found) {
        controller.destroy();
        controller = null;
      } else {
        controller.sync(found);
      }
    }
    for (const portal of dirty) {
      if (!portal.isConnected || (controller && controller.portal === portal)) continue;
      const found = findPopup(portal);
      if (found) {
        if (controller) controller.destroy();
        controller = new Controller(portal, found);
      }
    }
    dirty.clear();
  }

  function boot() {
    const start = () => {
      for (const child of document.body.children) if (isPortal(child)) watchPortal(child);
      new MutationObserver((records) => {
        for (const r of records) {
          for (const n of r.addedNodes) if (isPortal(n)) watchPortal(n);
          if (r.removedNodes.length) schedule(null);
        }
      }).observe(document.body, { childList: true });
    };
    if (document.body) {
      start();
      return;
    }
    const mo = new MutationObserver(() => {
      if (document.body) {
        mo.disconnect();
        start();
      }
    });
    mo.observe(document.documentElement || document, { childList: true });
  }

  /* ------------------------------------------------------------------------ *
   * Keyboard – window-level, CAPTURE phase, registered at document_start so it
   * runs before Instagram's own handlers.
   * ------------------------------------------------------------------------ */
  function current() {
    return controller && controller.alive && controller.bar.isConnected ? controller : null;
  }

  const consumed = new Set();

  function onKeyDown(e) {
    const c = current();
    if (!c) return;
    const target = e.composedPath ? e.composedPath()[0] : e.target;
    if (target === c.input || c.bar.contains(target)) {
      if (target === c.input && c.handleInputKey(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        consumed.add(e.code || e.key);
        return;
      }
      if (e.key === 'Escape' || e.key === 'Tab') return;
      e.stopImmediatePropagation(); // typing never reaches Instagram's handlers
      return;
    }
    // Popup open, focus on the page rather than in a text field: type into the search.
    if (isEditable(target) || isEditable(deepActiveElement())) return;
    const onControl = target && target.closest && target.closest('button, [role="button"], a[href]');
    if (e.key === ' ' && onControl) return;
    if (isPrintable(e) || (e.key === 'Backspace' && c.input.value && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      consumed.add(e.code || e.key);
      typeInto(c.input, e);
      c.setQuery(c.input.value, true);
    }
  }

  function onKeyOther(e) {
    const id = e.code || e.key;
    if (e.type === 'keyup' && consumed.has(id)) {
      consumed.delete(id);
      e.stopImmediatePropagation();
      return;
    }
    const c = current();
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

  boot();
})();
