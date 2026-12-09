# Paperback Extensions (0.9)

Paperback 0.9 extensions, built on the [Inkdex](https://github.com/inkdex) template and toolchain.

| Extension  | Site                                     | Based on                                                                                                                             |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| AsuraScans | [asurascans.com](https://asurascans.com) | 0.8 extension from [Seyden/community-extensions](https://github.com/Seyden/community-extensions)                                     |
| nhentai    | [nhentai.net](https://nhentai.net)       | 0.8 extension from [TheNetsky/community-extensions](https://github.com/TheNetsky/community-extensions)                               |
| MadaraDex  | [madaradex.org](https://madaradex.org)   | 0.9 extension from [inkdex/madara-extensions](https://github.com/inkdex/madara-extensions), rewritten for the site's new theme       |
| Toonily    | [toonily.com](https://toonily.com)       | 0.9 extension from [inkdex/madara-extensions](https://github.com/inkdex/madara-extensions), tuned to make fewer requests             |
| ToonGod    | [toongod.org](https://www.toongod.org)   | 0.9 extension from [inkdex/madara-extensions](https://github.com/inkdex/madara-extensions), tuned to trigger fewer Cloudflare checks |
| MangaDot   | [mangadot.net](https://mangadot.net)     | 0.9 extension from [inkdex/general-extensions](https://github.com/inkdex/general-extensions)                                         |
| ManhwaRaw  | [manhwa-raw.com](https://manhwa-raw.com) | 0.9 extension from [inkdex/madara-extensions](https://github.com/inkdex/madara-extensions), rewritten for the site's new search      |
| MangaDex   | [mangadex.org](https://mangadex.org)     | 0.9 extension from [inkdex/general-extensions](https://github.com/inkdex/general-extensions)                                         |
| Webtoon    | [webtoons.com](https://www.webtoons.com) | 0.9 extension from [inkdex/general-extensions](https://github.com/inkdex/general-extensions)                                         |

## Installation

In Paperback, add this repository URL as an extension source:

```
https://mohamednahel2003-web.github.io/paperback-extensions/0.9/stable
```

## Notes

- **Settings (every source)**: _Home rows_ lets you show, hide and reorder the rows on the
  source's home page. _Display & search_ toggles the rating (Webtoon: likes, nhentai:
  favourites) next to the latest chapter, and sets the default search sort. Source-specific
  options (languages, Canvas, Madara advanced) are on their own page.
- **Display & search**: show or hide the latest chapter and the rating, best matches first in
  search, alt titles in descriptions, default search sort.
- **Updates**: skip library titles by status, total, unread, unread share, new or read chapters (link any of them to match together; every source, MangaDex and MangaDot included) when
  checking for updates (taken from MangaDex; costs no requests).
- **Extra rows**: Genres rows on every source (nhentai: Popular Tags; MangaDex also Themes,
  Formats and Demographics), Type rows on Asura and MadaraDex, plus Top Rated, Newest,
  Most Viewed, A to Z, Uncensored, Cancelled/Dropped and Completed rows where the site has
  them. Extras marked + in Home rows start off.
- **Home rows**: every source except Webtoon shows the latest chapter on its home rows
  (nhentai shows the page count). Asura, MadaraDex, MangaDot, MangaDex, Toonily and
  ToonGod also have Ongoing, Completed and On Hiatus rows.

- **MadaraDex**: browsing, search, details and the full chapter list (with real release
  dates and a stable order) work. Chapter images are protected by the site (browser
  verification and encrypted images), so chapters can't be read inside Paperback.
- **ManhwaRaw**: latest updates, search, details and chapter lists (dates and order from
  the site) work. The site encrypts chapter images in the page, so chapters open with a
  link to read them on the site. Cloudflare checks are passed in the app when asked.
- **AsuraScans**: premium / early-access chapters are hidden until they become free.
- **ToonGod / Toonily**: Cloudflare may still ask you to verify now and then; tap the cloud icon in the source to do it. Both now send fewer requests, so it should happen less often.

## Development

Requires Node.js 22+.

```sh
npm install
npm run conformance   # type-check, lint, format check
npm test              # live tests against the sites
npm run bundle        # build into ./bundles
npm run serve         # serve locally to test on a device
```

Pushing to the `0.9/stable` branch builds the extensions and publishes them to GitHub Pages.

## License

GPL-3.0-or-later. Original extension authors are credited in each `pbconfig.ts`.
