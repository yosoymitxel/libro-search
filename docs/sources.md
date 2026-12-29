# Search sources

These are the project's fixed target sources, supplied by the user. They are not suggestions to replace with generic book APIs. The current configuration lives in `public/other-sites.js`; the shared extractors live in `src/site-search.js`.

| Source | Current URL | Integration state |
|---|---|---|
| Docer.com.ar | `https://docer.ar/show/?q=…` | Adapter implemented for result cards and `/start/hash`; live responses have been intermittent (HTTP 410/404). |
| Mundo EPUB | `https://mundoepub.net/?s=…` | Domain currently parked (`router.parklogic.com`) and TLS verification fails in Node/Vercel; reported as error. |
| Bookmate | `https://bookmate.com` (manual Google site search) | No confirmed server-side search route; kept as a manual link, no scraping or bypass. |
| Libronera | `https://libronera.com/?s=…` | Verified with `article.book-row` extraction. |
| Epubera | `https://epubera1.com/?s=…` | Verified with `article.book-row` extraction. |
| Lectulandia | `https://ww3.lectulandia.co/?s=…` | Verified with generic same-host link extraction. |
| Epublandia | `https://epublandia.app/search?q=…` | Verified with `/books/<slug>` extraction. |
| Z-Library | `https://z-lib.vc/s?q=…` | Verified with `resItemBox` extraction and `/book/<id>` links. |

See `docs/source-status.md` for the latest observed queries, statuses, and limitations.

## Verification rule

Do not mark a source compatible until a real query returns inspectable content and extracted links are validated as book-detail pages. HTTP success alone is insufficient. If a source is unavailable or blocks automation, preserve it in the UI as unavailable and provide a direct search link only when its URL is confirmed. Do not circumvent authentication or anti-bot controls.
