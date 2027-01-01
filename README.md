# Libro Search

Buscador de libros por título, autor o tema. Muestra una ficha por obra, con portada, ediciones e idiomas, y arma la misma búsqueda en ocho sitios más y en Google.

**[Abrir la web](https://libro-search.vercel.app/)**

![Página de inicio del buscador](https://raw.githubusercontent.com/yosoymitxel/yosoymitxel/main/capturas/libro-search.webp)

Las fichas salen de Open Library e Internet Archive. Podés filtrar, agrupar y guardar libros. El estado de cada sitio está en [docs/source-status.md](docs/source-status.md).

## Correrlo en tu máquina

Necesita Node.js 20 o superior.

```bash
git clone https://github.com/yosoymitxel/libro-search
cd libro-search
npm start
```

Queda en http://localhost:3000. Para sumar Google Books, definí `GOOGLE_BOOKS_KEY` con tu clave.

`npm run check` corre la sintaxis y las pruebas. Las de navegador (`npm run test:browser`) piden antes `npm install`.

## Con qué está hecho

HTML, CSS y JavaScript sin compilar, y un servidor en Node.js sin dependencias que también corre como función de Vercel.

| Ruta | Devuelve |
|---|---|
| `/api/works?q=…` | Obras de los catálogos abiertos |
| `/api/editions?work=OL81626W` | Ediciones de una obra |
| `/api/search?q=…` | Enlaces encontrados en los ocho sitios |
| `/api/sources` | Fuentes disponibles |
