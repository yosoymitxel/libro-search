// Sitios que el usuario agregó al proyecto. Son enlaces a sus propios buscadores; no se suben a Vercel (.vercelignore).
const q = encodeURIComponent;
export const OTHER_SITES = [
  { name: "Docer.ar", search: t => `https://docer.ar/show/?q=${q(t)}` },
  { name: "Z-Library", search: t => `https://z-lib.vc/s?q=${q(t)}` },
  { name: "PDF Drive", search: t => `https://pdfdrive.pw/?q=${q(t)}` },
  { name: "Mundo EPUB", search: t => `https://mundoepub.net/?s=${q(t)}` },
  { name: "Bookmate", search: t => `https://www.google.com/search?q=${q(`site:bookmate.com "${t}"`)}` },
  { name: "Libronera", search: t => `https://libronera.com/?s=${q(t)}` },
  { name: "Epubera", search: t => `https://epubera1.com/?s=${q(t)}` },
  { name: "Lectulandia", search: t => `https://ww3.lectulandia.co/?s=${q(t)}` },
  { name: "Epublandia", search: t => `https://epublandia.app/search?q=${q(t)}` },
  { name: "Google: PDF", search: t => `https://www.google.com/search?q=${q(`"${t.replace(/["\\]/g, " ").trim()}" filetype:pdf`)}` },
  { name: "Google: EPUB", search: t => `https://www.google.com/search?q=${q(`"${t.replace(/["\\]/g, " ").trim()}" filetype:epub`)}` }
];
