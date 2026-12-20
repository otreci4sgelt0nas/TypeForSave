![TypeForSave – Type fast. Save faster.](docs/banner.png)

# TypeForSave – Playlist & Collection Search for YouTube & Instagram

Adds a search field to the lists you save into:

- **YouTube:** the **Save to…** playlist dialog. Click Save, start typing, and the list filters as you type.
- **Instagram:** the **Collections** popup that opens when you hover a post's save (bookmark) button.

Built for people with dozens or hundreds of playlists and collections.

![YouTube, dark theme](docs/screenshots/chromium-dark-filtered.png) ![YouTube, light theme](docs/screenshots/chromium-light-filtered.png)

![Instagram, dark theme](docs/screenshots/instagram-chromium-dark-filtered.png) ![Instagram, light theme](docs/screenshots/instagram-chromium-light-filtered.png)

## Features

- **The field is ready when the dialog opens.** It sits at the top of the dialog above the list and has focus, so you can type straight away.
- **Forgiving matching.** A match can start anywhere in the name and ignores case: in the screenshots above,
  `ne` finds “**ne**ws”, “**Ne**therlands” and “Learn Japa**ne**se”. Accents are ignored too (`zalgiris` finds
  “Žalgiris highlights”), extra spaces are collapsed, and several words must all match in any order (`mix focus` finds
  “Deep Focus Mix”).
- **Highlights the matched letters** with the CSS Custom Highlight API, which leaves YouTube's markup unchanged.
- **Keyboard first**
  | Key | Action |
  | --- | --- |
  | type | filter (works even if focus is elsewhere in the open dialog) |
  | ↑ / ↓, PageUp / PageDown | move the selection (the first match is pre-selected) |
  | Enter | save to / remove from the selected playlist |
  | Enter with no match | open **New playlist** with the name filled in |
  | Esc | clear the search; Esc again closes the dialog |
- **Doesn't trigger the site's shortcuts.** Typing `k`, `j`, `f`, `m` or digits filters the list; it doesn't pause, seek or go fullscreen.
- **Looks like part of the site.** On YouTube, a pill-shaped field like YouTube's own search box in YouTube's colours; on Instagram, Instagram's own theme colours. Light and dark themes on both, and it respects reduced-motion settings.
- **Accessible.** The field is a combobox with `aria-activedescendant` pointing at the selected playlist. A polite live region announces "no matches", and focus is always visible.
- **Private by design.** No permissions, no background script, no network requests, no storage, no analytics. Runs only on `https://www.youtube.com/*` and `https://www.instagram.com/*`.
- Languages: English and Lithuanian (it uses your browser's language).

### On Instagram

The keys work the same way (Enter saves the post to the selected collection; Enter with no match
opens **New collection** with the name filled in). A few things differ because of how Instagram
builds the popup:

- **Hover, then type.** The popup opens when you hover the bookmark and closes when the mouse leaves
  it, so keep the pointer over the popup while you type. If you're typing a comment when the popup
  opens, the field doesn't take focus.
- **All collections are searched, not just the ones on screen.** Instagram only keeps about ten rows
  in the page and loads collections in pages as you scroll. On your first keystroke TypeForSave
  scrolls the real list once, out of sight, to read every name (a second or two with a hundred
  collections; results appear while it reads). Your list is then shown in TypeForSave's own result
  list, laid over Instagram's.
- **Saving still goes through Instagram.** Enter or a click scrolls Instagram's list to that
  collection and clicks its row, so Instagram does the saving itself.
- Matches are marked with `<mark>` in TypeForSave's own result list, so highlighting works in every
  supported Firefox version here.

## Install

### Chrome, Edge, Brave (and other Chromium browsers)

From the store: *Chrome Web Store link once published.*

From source:
1. Download or clone this folder.
2. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
3. Turn on **Developer mode** and click **Load unpacked**.
4. Pick this folder (the one containing `manifest.json`).

### Firefox 115+

From the store: *addons.mozilla.org link once published.*

From source (temporary, until Firefox restarts):
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `manifest.json` (or the zip from `dist/`).

On **Firefox 115–126**, Manifest V3 site access isn't granted automatically. Click the
Extensions (puzzle) button and allow TypeForSave on youtube.com and instagram.com. From Firefox 127 on, access is
granted at install. Highlighting matched letters needs Firefox 140+; older versions still filter,
just without the highlight.

## Code layout

| File | What it does |
| --- | --- |
| [core.js](core.js), [core.css](core.css) | Shared: matching, i18n, the search field, the empty state. Loaded first on both sites. |
| [youtube.js](youtube.js), [youtube.css](youtube.css) | YouTube's Save dialog: hides non-matching rows in place. |
| [instagram.js](instagram.js), [instagram.css](instagram.css) | Instagram's Collections popup: reads the virtual list and shows its own results. |

The manifest has one content-script entry per site, so each site only loads its own file.

## Fixing selectors when YouTube changes

YouTube changes its markup regularly. Everything TypeForSave knows about it is in the `SEL`
block at the top of [youtube.js](youtube.js):

| Key | What it finds | Current value (2025+ dialog) |
| --- | --- | --- |
| `popupContainer` | the element all popups render into (the only element observed) | `ytd-popup-container` |
| `host` | the element whose `style` / `aria-hidden` flips on open/close | `tp-yt-iron-dropdown` |
| `variants[].list` | the list of playlists | `yt-list-view-model` |
| `variants[].row` | one playlist row | `toggleable-list-item-view-model` |
| `variants[].title` | the playlist name inside a row | `.ytListItemViewModelTitle` |
| `variants[].toggle` | what Enter clicks | `button[role="menuitem"]` |
| `variants[].scroll` | the scrolling element; the search bar goes right above it | `.ytContextualSheetLayoutContentContainer` |
| `variants[].newPlaylist` | the "New playlist" button | footer button |
| `newPlaylistField` | the name field of the New playlist form | `yt-create-playlist-dialog-form-view-model textarea` |

A second variant covers the legacy `ytd-add-to-playlist-renderer` dialog.

How to update them:
1. Open a video, click **Save**, right-click a playlist name and choose **Inspect**.
2. Find the row element (repeated once per playlist), the list around the rows, and the
   element that scrolls (DevTools → Computed → `overflow-y: auto`).
3. Update the matching `SEL` entries, mirror the change in `tests/mock.js`, and run `npm test`.

If the search bar doesn't appear at all, check `row` first: a variant only matches when its `list`
contains at least one `row`. Ordinary YouTube menus use the same list element without toggle
rows, which is how they're told apart.

## Fixing selectors when Instagram changes

Instagram's class names are generated and change with every build, and its texts are translated,
so [instagram.js](instagram.js) finds the popup by **structure** only. Its `SEL` block:

| Key | What it finds | Current value (December 2026) |
| --- | --- | --- |
| `appRoot` | the `<body>` child holding the app (never observed; popups are its siblings) | `[id^="mount_"]` |
| `heading` | the popup's title ("Collections" in English) | `h4` |
| `separator` | the line between the header and the list; the search field goes right above it | `hr` |
| `row` | one collection row | `[role="button"]` |
| `rowTitle` | the collection name inside a row | `span[dir="auto"]` |
| `addButton` | the "+" button in the header | `[role="button"]` |
| `newCollectionField` | the name field of the New collection dialog | `input[name="collectionName"]` |

The popup is recognised as: a portal `<div>` directly under `<body>` that contains an `hr`, followed
by an element holding `row`s with a `rowTitle`, with a `heading` above. The scrolling element is the
nearest ancestor of the rows with `overflow-y: auto`.

How to update them:
1. Hover a post's bookmark to open the popup. In DevTools, right-click a collection name → Inspect.
2. Check that the rows still sit under an `hr` and that each still has a button role and a
   `span[dir="auto"]` name. Fix `SEL`, mirror the change in
   [tests/mock-instagram.js](tests/mock-instagram.js), and run `npm test`.
3. If rows are no longer a fixed height, `readRendered()` (which turns a row's offset into its
   index) needs another way to tell rows apart.

## Development

No build step: the extension is the plain files in this folder. Node is only needed for tests and
packaging.

```sh
npm install
npx playwright install chromium firefox
npm test               # 68 tests: Chromium with the real unpacked extension + Firefox (Gecko)
npm run build          # → dist/typeforsave-<version>.zip (Chrome Web Store + AMO)
npm run lint:firefox   # web-ext lint on dist/ext
```

The tests run against mock pages that copy the real structure:

- [tests/mock.js](tests/mock.js): youtube.com, with a fake document-level hotkey listener, an
  Esc-closes-dialog handler, a Trusted Types CSP and a legacy-dialog variant.
- [tests/mock-instagram.js](tests/mock-instagram.js): instagram.com, with a hover-opened portal
  popup, a virtual list that renders a frame after scrolling, paged loading of 100 invented
  collections, and the New collection dialog.

Screenshots in both themes go to `docs/screenshots/`.

## Notes on the sites' current behaviour

- In the 2025+ dialog, clicking a playlist saves (or removes) the video **and closes the dialog**.
  That's YouTube's own behaviour, so Enter does the same. In the legacy dialog the list stays open,
  and after Enter the search text is selected, ready for the next search.
- Current YouTube builds no longer define the `--yt-spec-*` colour variables (they use hashed
  names). TypeForSave still references them first, but their fallbacks are YouTube's own light and
  dark values, so the colours match either way.

## License

[MIT](LICENSE)
