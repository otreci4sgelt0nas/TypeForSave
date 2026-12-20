# Store listing text

Images in this folder are rendered by `npm run store-assets` in the style of the banner design.

- Store icon: `icons/icon128.png`
- Screenshots (1280×800), upload in this order: `screenshot-1-filter`, `screenshot-4-instagram`,
  `screenshot-2-create`, `screenshot-3-open`
- Small promo tile (440×280): `promo-small-440x280.png`
- Marquee promo tile (1400×560, optional): `promo-marquee-1400x560.png`
- README / social banner (1500×500): `docs/banner.png`

## Name

- Chrome Web Store (from the manifest, 75 chars max): TypeForSave – Playlist & Collection Search for YouTube & Instagram
- AMO listing (50 chars max, set on the listing page): TypeForSave – Playlist & Collection Search

## AMO extras

Categories: Search Tools, Photos, Music & Videos, Social & Communication · Tags: youtube, search, social media ·
Homepage: the GitHub repo · Support site: GitHub issues. Upload screenshots in the order above.

## Summary (from the manifest, 132 chars max)

Type to filter YouTube's “Save to…” playlists and Instagram's Collections. Keyboard-first, no permissions, no data collected.

## Category

Productivity › Tools (Chrome Web Store) · Other (AMO)

## Detailed description

Have dozens or hundreds of playlists or collections? TypeForSave adds a search field to the lists you save into, so you can find the right one by typing instead of scrolling:
• YouTube: the "Save to…" playlist dialog
• Instagram: the Collections popup on a post's save button

HOW IT WORKS
On YouTube, click Save under any video and start typing. On Instagram, hover a post's save (bookmark) button and start typing. The list filters as you type, and the matching letters are highlighted. On Instagram every collection is searched, including ones Instagram hasn't loaded yet.

• Matches anywhere in the name: "ne" finds news, Netherlands and Learn Japanese.
• Ignores case and accents: "zalgiris" finds "Žalgiris highlights", "krakow" finds "Kraków trip".
• Several words match in any order: "mix focus" finds "Deep Focus Mix".

KEYBOARD FIRST
• Type: filters the list, even if focus is elsewhere in the dialog
• ↑ / ↓, Page Up / Page Down: move the selection
• Enter: saves to the selected playlist or collection (on YouTube, Enter on a playlist the video is already in removes it)
• Enter with no matches: opens "New playlist" / "New collection" with your search as the name
• Esc: clears the search; on YouTube, Esc again closes the dialog
While you type, the site's own shortcuts (like YouTube's K, J, L or M) don't fire, so typing never pauses, seeks or mutes your video.

FITS IN
The field matches each site's look in light and dark mode, works with screen readers, and respects reduced-motion settings.

PRIVATE BY DESIGN
No permissions, no background script, no network requests, no analytics, no data collected. It only runs on youtube.com and instagram.com.

Open source (MIT): https://github.com/otreci4sgelt0nas/TypeForSave

TypeForSave is not affiliated with or endorsed by YouTube, Google, Instagram or Meta.

## Privacy practices tab (Chrome Web Store)

- Single purpose: Adds a search field to the "save to a list" pickers of YouTube (the "Save to…" playlist dialog) and Instagram (the Collections popup) so users can find the playlist or collection to save into by typing.
- Permissions: none requested.
- Host access justification (content scripts on https://www.youtube.com/* and https://www.instagram.com/*): On each site the content script adds the search field to that site's save dialog and filters the playlist or collection names shown there. It runs only on these two sites and sends nothing anywhere.
- Remote code: No, all code is in the package.
- Data usage: no user data collected (leave every box unchecked) and certify all three disclosures.
- Privacy policy URL: https://github.com/otreci4sgelt0nas/TypeForSave/blob/main/PRIVACY.md
