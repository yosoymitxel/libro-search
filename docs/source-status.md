# Estado de las fuentes

Última verificación manual: 29 de diciembre de 2026. Las rutas y los extractores se implementaron en `src/site-search.js` y se comparten entre el servidor local y la función de Vercel. Cada fuente se consulta por separado: una fuente caída o bloqueada no afecta a las demás y nunca se rellenan resultados inventados.

| Fuente | Búsqueda usada | Extractor | Estado observado |
|---|---|---|---|
| Docer.ar | `https://docer.ar/show/?q=…` | `parseDocerCards`: lee `article.positions__search_main`, obtiene `item_id`, título y extensión; luego pide `POST /start/hash` para armar el enlace `/doc/<hash>` que usa el propio sitio. | Extracción implementada y probada con HTML real y pruebas unitarias. El sitio respondió HTTP 200 con 50 materiales en una consulta inicial, pero las consultas posteriores devolvieron HTTP 410 (Vercel había devuelto HTTP 404). El enlace `/doc/<hash>` también devolvió HTTP 410 al verificarlo desde el servidor. Se informa `error` mientras el sitio bloquee o no responda; no se intenta eludir el bloqueo. |
| Z-Library | `https://z-lib.vc/s?q=…` | `parseZLibrary`: lee las fichas `resItemBox` con `data-book_id`, título y formato cuando está presente, y arma `https://z-lib.vc/book/<id>`. | Verificada: `Manifiesto comunista`, `Bambi` y `El principito` devolvieron 10 fichas cada una; una ficha directa `/book/manifiesto-comunista-28173` respondió HTTP 200 con el título del libro. `La asistenta` no devolvió fichas en su HTML y se informa `empty`. |
| Mundo EPUB | `https://mundoepub.net/?s=…` | Extracto genérico más detección de página aparcada. | Sin resultados utilizables: el dominio responde con una página de aparcamiento de ParkLogic (`router.parklogic.com`) y Node/Vercel no pueden verificar su certificado (`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`). Se informa `error` y no se desactiva la verificación TLS. |
| Bookmate | Enlace manual a Google con `site:bookmate.com` | No se consulta desde el servidor. | Sin ruta de búsqueda propia confirmada; se mantiene como enlace manual y estado `error`, sin eludir Cloudflare ni iniciar sesión. |
| Libronera | `https://libronera.com/?s=…` | `parseBookGrid`: lee solo `article.book-row` y toma el enlace del título dentro de la tarjeta. | Verificada: `La asistenta` devolvió 4 fichas y `El principito` 3; la ficha `https://libronera.com/la-asistenta-freida-mcfadden-epub/` respondió HTTP 200. |
| Epubera | `https://epubera1.com/?s=…` | `parseBookGrid`, igual que Libronera. | Verificada: `La asistenta` devolvió 4 fichas, `Bambi` 1 y `El principito` 3; la ficha `https://epubera1.com/la-asistenta-freida-mcfadden-epub/` respondió HTTP 200. |
| Lectulandia | `https://ww3.lectulandia.co/?s=…` | `parseLinks`: enlaces candidatos del mismo host, con filtro de navegación y series. | Verificada en varias consultas: `Manifiesto comunista` devolvió 3 fichas y `Bambi` 2; la ficha `https://ww3.lectulandia.co/book/el-manifiesto-comunista-ilustrado/` respondió HTTP 200. La disponibilidad puede variar entre consultas. |
| Epublandia | `https://epublandia.app/search?q=…` | `parseEpublandia`: lee las fichas renderizadas `/books/<slug>` del HTML y descarta coincidencias difusas que no contienen todos los términos del título. | Verificada: `Bambi` devolvió la ficha `https://epublandia.app/books/bambi` (HTTP 200). Otras búsquedas sin coincidencias exactas devuelven `empty`; por ejemplo, se descarta `Cien años de confusión` al buscar `Cien años de soledad`. |

## Comprobación de la API

El 29 de diciembre de 2026 se levantó el servidor local y se consultó `GET /api/search`:

- `q=Manifiesto comunista`: HTTP 200, 7 resultados únicos. Z-Library `ok` (10 enlaces) y Lectulandia `ok` (3); Docer `error` (HTTP 410), Mundo EPUB `error` (TLS), Bookmate `error` (manual), Libronera/Epubera/Epublandia `empty`.
- `q=Bambi`: HTTP 200, 3 resultados únicos. Z-Library `ok` (10), Libronera `ok` (1), Epubera `ok` (1), Lectulandia `ok` (2) y Epublandia `ok` (1); Docer, Mundo EPUB y Bookmate `error`.

## Criterio de verificación

Una fuente solo se marca como verificada cuando una consulta real devuelve fichas y el enlace extraído corresponde a una página de libro, no a navegación del sitio. Si un sitio exige sesión, bloquea la automatización o su dominio está aparcado, se informa el estado real y se conserva el enlace de búsqueda original; no se intentan eludir controles de acceso ni se inventan resultados.
