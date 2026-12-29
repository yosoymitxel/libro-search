# Libro Search

**Aplicación:** https://yosoymitxel.github.io/libro-search/

Buscador de libros por título, autor o tema. Muestra una ficha por obra, con portada, ediciones, idiomas y dónde leerla, a partir de catálogos abiertos, y arma la búsqueda en los nueve sitios del proyecto y en Google (PDF y EPUB).

## Tecnologías

- **Frontend:** HTML, CSS y JavaScript, sin compilación.
- **Backend:** Node.js sin dependencias. Las rutas de catálogos abiertos corren también como función de Vercel.
- **Datos:** Open Library, Internet Archive y, con clave, Google Books. Sin backend, el navegador los consulta directo.
- **Pruebas:** `node:test` y Playwright.

## Uso local

Requiere Node.js 20 o superior.

```bash
npm install
npm start
```

Abrí http://localhost:3000.

Para sumar Google Books, definí `GOOGLE_BOOKS_KEY` con una clave de la API de Google Books. Sin clave, Google rechaza las consultas.

## API

- `GET /api/works?q=...&page=1` — obras de los catálogos abiertos, ya unificadas.
- `GET /api/editions?work=OL81626W` — ediciones de una obra.
- `GET /api/sources` — fuentes disponibles.
- `GET /api/search?q=...` — enlaces detectados en los sitios externos de `docs/sources.md`. Solo en `src/server.js`; no se publica en Vercel.

## Pruebas

```bash
npm run check         # sintaxis y pruebas de catálogos
npm run test:browser  # interfaz y sitios externos
```

Más detalle en `docs/flujos.md` y `DESIGN.md`.
