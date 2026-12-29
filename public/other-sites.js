// Los nueve sitios que eligió el usuario (AGENTS.md) y las dos búsquedas de archivos en Google.
// Los usan la interfaz y src/server.js. No quitarlos ni esconderlos.
const q = encodeURIComponent;
const google = text => `https://www.google.com/search?q=${q(text)}`;
const quoted = text => `"${text.replace(/["\\]/g, " ").trim()}"`;

export const SITES = [
  { id: "docer", name: "Docer.ar", base: "https://docer.ar", search: t => `https://docer.ar/show/?q=${q(t)}` },
  { id: "z-library", name: "Z-Library", base: "https://z-lib.vc", search: t => `https://z-lib.vc/s?q=${q(t)}` },
  { id: "pdf-drive", name: "PDF Drive", base: "https://pdfdrive.pw", search: t => `https://pdfdrive.pw/?q=${q(t)}` },
  { id: "mundo-epub", name: "Mundo EPUB", base: "https://mundoepub.net", search: t => `https://mundoepub.net/?s=${q(t)}` },
  // Bookmate no tiene una ruta de búsqueda confirmada: se busca con Google y el servidor no lo consulta.
  { id: "bookmate", name: "Bookmate", base: "https://bookmate.com", search: t => google(`site:bookmate.com ${quoted(t)}`), manual: true },
  { id: "libronera", name: "Libronera", base: "https://libronera.com", search: t => `https://libronera.com/?s=${q(t)}` },
  { id: "epubera", name: "Epubera", base: "https://epubera1.com", search: t => `https://epubera1.com/?s=${q(t)}` },
  { id: "lectulandia", name: "Lectulandia", base: "https://ww3.lectulandia.co", search: t => `https://ww3.lectulandia.co/?s=${q(t)}` },
  { id: "epublandia", name: "Epublandia", base: "https://epublandia.app", search: t => `https://epublandia.app/search?q=${q(t)}` }
];
export const GOOGLE = [
  { id: "google-pdf", name: "Google: PDF", base: "https://www.google.com", search: t => google(`${quoted(t)} filetype:pdf`) },
  { id: "google-epub", name: "Google: EPUB", base: "https://www.google.com", search: t => google(`${quoted(t)} filetype:epub`) }
];
