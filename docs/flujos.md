# Flujos

Objetivo: encontrar un libro y saber qué ediciones hay y dónde se puede leer.

Auditado el 29/12/2026 en la web publicada (GitHub Pages) y en el código. "Antes" es el commit `62132b0`.

| Flujo | Qué toca | Esperado | Antes | Severidad | Ahora |
|---|---|---|---|---|---|
| Buscar un autor | Escribe "stephen king" | Sus libros | El filtro exigía que el título dijera "stephen king": se descartaban sus novelas | Crítica | Se confía en la relevancia del catálogo |
| Buscar sin backend | Entra a la web publicada | Libros | Solo 12 enlaces "Buscar “x”" | Crítica | El navegador consulta los catálogos |
| Internet Archive | — | Coincidencias | Se leía el HTML de una página que se arma con JavaScript: siempre vacío | Alta | API `advancedsearch`, solo colecciones de bibliotecas |
| Google Books | — | Coincidencias | Error 429: la cuota sin clave es compartida y está agotada | Alta | Listo para `GOOGLE_BOOKS_KEY`; sin clave no bloquea ni avisa en cada búsqueda |
| Elegir modo | Tres botones antes de buscar | Buscar y ya | El botón cambiaba de nombre según el modo | Alta | Una sola búsqueda y dos pestañas: Libros y Enlaces por sitio (ocho sitios, tres catálogos y dos búsquedas en Google) |
| Saber qué sitio respondió | Mira el pie | Con resultados, sin coincidencias o sin respuesta, con enlace | Solo en modo directo | Alta | Pie agrupado por estado. Los ocho sitios se consultan solos con `src/server.js` y en la función de Vercel; sin backend son enlaces |
| Reconocer un libro | Mira la lista | Portada, autor, año | Logo del sitio y todo en una línea | Alta | Portada, título en español, original, autor, serie, año, ediciones |
| Repetidos | Busca "Mero cristianismo" | Una obra | Un renglón por registro | Media | Una ficha por obra (mismo título y mismo autor) |
| Filtrar y ordenar | — | Acotar | No existía | Alta | Idioma, autor, género, catálogo, años, lectura; 5 órdenes; grupos por serie, autor o década |
| Atrás, recargar, compartir | Botones del navegador | Volver a lo mismo | Se perdía la búsqueda | Alta | Todo el estado va en la dirección |
| Ver ediciones | Toca un libro | Ediciones | No existía | Media | Ficha con ediciones por idioma, español primero |
| Guardar para después | Marca "Quiero leer", "Leyendo" o "Leído" | Lista propia | No existía | Media | Guardados, en este navegador, con los mismos filtros y grupos |
| Ruido en los resultados | Busca un título | Ese libro primero | Sin separar | Media | Lo que solo menciona la búsqueda queda detrás de un botón |
| Sin resultados o sin red | — | Qué hacer | Mensaje sobre el backend | Media | Motivo y botón para reintentar o limpiar |

`index.html` y `public/index.html` eran dos copias que se habían separado (textos, cantidad de fuentes y enlaces distintos). Queda solo `index.html`.

Referencias: Web-scrapping (chips con cantidad, "Afinar", rango doble, "Ver más", buscadores por sitio al final) y la búsqueda de Open Library (una ficha por obra con sus ediciones).

## Límites conocidos

- Los datos son los del catálogo, con sus errores: Open Library fecha *'Salem's Lot* en 1959.
- Los filtros actúan sobre los libros cargados (unos 100 al buscar y 24 más por tanda), no sobre todo el catálogo.
- El campo de serie falta en muchas obras (por ejemplo, la trilogía Bill Hodges).
