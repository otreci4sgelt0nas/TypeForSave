![TypeForSave – Type fast. Save faster.](docs/banner.png)

# TypeForSave – Playlist Search for YouTube

Adds a search field to YouTube's **Save to…** playlist dialog. Click Save, start typing, and the
list filters as you type. Built for people with dozens or hundreds of playlists.

![Dark theme](docs/screenshots/chromium-dark-filtered.png) ![Light theme](docs/screenshots/chromium-light-filtered.png)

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
- **Doesn't trigger YouTube's shortcuts.** Typing `k`, `j`, `f`, `m` or digits filters the list; it doesn't pause, seek or go fullscreen.
- **Looks like part of YouTube.** Pill-shaped field like YouTube's own search box, YouTube's colours, light and dark themes, and it respects reduced-motion settings.
- **Accessible.** The field is a combobox with `aria-activedescendant` pointing at the selected playlist. A polite live region announces "no matches", and focus is always visible.
- **Private by design.** No permissions, no background script, no network requests, no storage, no analytics. Runs only on `https://www.youtube.com/*`.
- Languages: English and Lithuanian (it uses your browser's language).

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
Extensions (puzzle) button and allow TypeForSave on youtube.com. From Firefox 127 on, access is
granted at install. Highlighting matched letters needs Firefox 140+; older versions still filter,
just without the highlight.

## Fixing selectors when YouTube changes

YouTube changes its markup regularly. Everything TypeForSave knows about it is in the `SEL`
block at the top of [content.js](content.js):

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

## Development

No build step: the extension is the plain files in this folder. Node is only needed for tests and
packaging.

```sh
npm install
npx playwright install chromium firefox
npm test               # 40 tests: Chromium with the real unpacked extension + Firefox (Gecko)
npm run build          # → dist/typeforsave-<version>.zip (Chrome Web Store + AMO)
npm run lint:firefox   # web-ext lint on dist/ext
```

The tests run against a mock youtube.com page ([tests/mock.js](tests/mock.js)) that copies the real
dialog's structure. It includes a fake document-level hotkey listener, an Esc-closes-dialog
handler, a Trusted Types CSP and a legacy-dialog variant. Screenshots in both themes go to
`docs/screenshots/`.

## Notes on YouTube's current behaviour

- In the 2025+ dialog, clicking a playlist saves (or removes) the video **and closes the dialog**.
  That's YouTube's own behaviour, so Enter does the same. In the legacy dialog the list stays open,
  and after Enter the search text is selected, ready for the next search.
- Current YouTube builds no longer define the `--yt-spec-*` colour variables (they use hashed
  names). TypeForSave still references them first, but their fallbacks are YouTube's own light and
  dark values, so the colours match either way.

## License

[MIT](LICENSE)
