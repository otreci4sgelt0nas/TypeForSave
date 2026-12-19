# Store listing text

Images in this folder are rendered by `npm run store-assets` in the style of the banner design.

- Store icon: `icons/icon128.png`
- Screenshots (1280×800): `screenshot-1-filter`, `screenshot-2-create`, `screenshot-3-open`
- Small promo tile (440×280): `promo-small-440x280.png`
- Marquee promo tile (1400×560, optional): `promo-marquee-1400x560.png`
- README / social banner (1500×500): `docs/banner.png`

## Summary (from the manifest, 132 chars max)

Type to filter the “Save to…” playlist dialog. Keyboard-first, accent-insensitive, no permissions, no data collected.

## Category

Productivity › Tools (Chrome Web Store) · Other (AMO)

## Detailed description

Have dozens or hundreds of playlists? TypeForSave adds a search field to YouTube's "Save to…" dialog, so you can find the right playlist by typing instead of scrolling.

HOW IT WORKS
Click Save under any video and start typing. The list filters as you type, and the matching letters are highlighted.

• Matches anywhere in the name: "ne" finds news, Netherlands and Learn Japanese.
• Ignores case and accents: "zalgiris" finds "Žalgiris highlights", "krakow" finds "Kraków trip".
• Several words match in any order: "mix focus" finds "Deep Focus Mix".

KEYBOARD FIRST
• Type: filters the list, even if focus is elsewhere in the dialog
• ↑ / ↓, Page Up / Page Down: move the selection
• Enter: saves to (or removes from) the selected playlist
• Enter with no matches: opens "New playlist" with your search as the name
• Esc: clears the search; Esc again closes the dialog
While you type, YouTube's own shortcuts (like K, J, L or M) don't fire, so typing never pauses, seeks or mutes your video.

FITS IN
The field matches YouTube's look in light and dark mode, works with screen readers, and respects reduced-motion settings.

PRIVATE BY DESIGN
No permissions, no background script, no network requests, no analytics, no data collected. It only runs on youtube.com.

Open source (MIT): https://github.com/otreci4sgelt0nas/TypeForSave

TypeForSave is not affiliated with or endorsed by YouTube or Google.

## Privacy practices tab (Chrome Web Store)

- Single purpose: Adds a search field to YouTube's "Save to…" playlist dialog so users can filter their playlists by typing.
- Permissions: none requested.
- Host access justification (content script on https://www.youtube.com/*): The content script adds the search field to YouTube's Save dialog and filters the playlist names shown there. It runs only on youtube.com and sends nothing anywhere.
- Remote code: No, all code is in the package.
- Data usage: no user data collected (leave every box unchecked) and certify all three disclosures.
- Privacy policy URL: https://github.com/otreci4sgelt0nas/TypeForSave/blob/main/PRIVACY.md
