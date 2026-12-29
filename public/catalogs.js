// Catálogos abiertos: Open Library, Internet Archive y Google Books.
// Lo usan el servidor (src/open-api.js) y, si no hay API, el navegador directamente.

export const CATALOGS = [
  { id: "open-library", name: "Open Library", base: "https://openlibrary.org", search: q => `https://openlibrary.org/search?q=${encodeURIComponent(q)}` },
  { id: "internet-archive", name: "Internet Archive", base: "https://archive.org", search: q => `https://archive.org/search?query=${encodeURIComponent(q)}&and%5B%5D=mediatype%3A%22texts%22` },
  { id: "google-books", name: "Google Books", base: "https://books.google.com", search: q => `https://books.google.com/books?q=${encodeURIComponent(q)}` }
];

// Open Library busca la edición en español de cada obra: con 100 por tanda pasaba los 12 s en
// autores muy editados. 24 llena la primera pantalla y el resto llega de fondo.
const PAGE_SIZE = 24;
const TIMEOUT_MS = 20_000;
const OL = "https://openlibrary.org";
const OL_FIELDS = "key,title,author_name,first_publish_year,cover_i,language,edition_count,ebook_access,genre_name,number_of_pages_median,series_name,series_position,editions,editions.key,editions.title,editions.language,editions.cover_i";
// Solo colecciones de bibliotecas: lo que sube cualquier usuario a archive.org no tiene licencia verificada.
const IA_COLLECTIONS = "(inlibrary OR printdisabled OR americana OR europeanlibraries OR toronto OR gutenberg)";

export const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const unique = values => [...new Set(values.filter(Boolean))];

const LANGUAGE_NAMES = { english: "eng", spanish: "spa", french: "fre", german: "ger", italian: "ita", portuguese: "por", latin: "lat", es: "spa", en: "eng", fr: "fre", de: "ger", it: "ita", pt: "por", ca: "cat" };
const languageCode = value => {
  const code = String(value ?? "").toLowerCase();
  return LANGUAGE_NAMES[code] || (/^[a-z]{3}$/.test(code) && !["und", "mul", "zxx"].includes(code) ? code : "");
};

// "King, Stephen, 1947- author" → "Stephen King"
export function personName(raw) {
  const parts = String(raw).split(",").map(part => part.trim());
  const isName = part => part && !/\d/.test(part) && !/^(author|editor|translator|publisher|illustrator)\b/i.test(part);
  return parts.length > 1 && isName(parts[1]) ? `${parts[1]} ${parts[0]}` : parts[0];
}
const cleanTitle = raw => String(raw).normalize("NFC").replace(/\s+\/\s.*$/, "").replace(/\s*\((spanish edition|edición en español)\)/i, "").trim();

// Misma obra = mismo título y mismo apellido del primer autor. Sin autor no se une nada.
function workKeys(titles, authors) {
  const surname = normalize(authors[0]).split(" ").at(-1);
  if (!surname) return [];
  return unique(titles.map(title => normalize(title.split(/\s*:\s/)[0]))).map(title => `${title}|${surname}`);
}

const ACCESS_RANK = { public: 2, borrow: 1, none: 0 };
const bestAccess = (a, b) => ACCESS_RANK[a] >= ACCESS_RANK[b] ? a : b;
export const olCover = (id, size = "M") => id > 0 ? `https://covers.openlibrary.org/b/id/${id}-${size}.jpg` : "";

async function getJson(url, options) {
  const start = Date.now();
  const response = await fetch(url, { headers: options.headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  const body = await response.json();
  options.log?.(`${new URL(url).hostname} ${Date.now() - start} ms`);
  return body;
}

function fromOpenLibrary(doc) {
  const edition = doc.editions?.docs?.[0];
  const spanish = edition?.language?.includes("spa") ? edition : null;
  const original = cleanTitle(doc.title);
  const title = spanish ? cleanTitle(spanish.title) : original;
  const id = doc.key.split("/").at(-1);
  const access = doc.ebook_access === "public" ? "public" : doc.ebook_access === "borrowable" ? "borrow" : "none";
  return {
    id, title, original: normalize(title) === normalize(original) ? "" : original,
    authors: list(doc.author_name).slice(0, 4),
    year: doc.first_publish_year || null,
    languages: unique(list(doc.language).map(languageCode)),
    editions: doc.edition_count || 1,
    pages: doc.number_of_pages_median || null,
    genres: list(doc.genre_name).slice(0, 4),
    series: doc.series_name?.[0] ? { name: doc.series_name[0], position: doc.series_position?.[0] || "" } : null,
    cover: olCover(spanish?.cover_i) || olCover(doc.cover_i),
    access,
    links: [{ source: "open-library", url: `${OL}/works/${id}`, access }]
  };
}

async function searchOpenLibrary(query, page, options) {
  const ask = q => getJson(`${OL}/search.json?${new URLSearchParams({ q, lang: "es", limit: PAGE_SIZE, page, fields: OL_FIELDS })}`, options);
  let data = await ask(query);
  let docs = data.docs || [];
  // "Autor, Título" suele devolver poco o nada: se repite solo con el título y se priorizan las obras de ese autor.
  const comma = query.lastIndexOf(",");
  const [author, title] = [query.slice(0, comma), query.slice(comma + 1).trim()];
  if (page === 1 && docs.length < 3 && comma > 0 && title.length > 1) {
    const retry = await ask(title);
    const words = normalize(author).split(" ").filter(word => word.length > 3);
    const byAuthor = doc => words.some(word => normalize(list(doc.author_name).join(" ")).includes(word));
    const seen = new Set(docs.map(doc => doc.key));
    const extra = (retry.docs || []).filter(doc => !seen.has(doc.key));
    docs = [...docs, ...extra.filter(byAuthor), ...extra.filter(doc => !byAuthor(doc))];
    data = { numFound: Math.max(docs.length, retry.numFound || 0) };
  }
  return { total: data.numFound || docs.length, works: docs.filter(doc => doc.key && doc.title).map(fromOpenLibrary) };
}

async function searchArchive(query, options) {
  const words = normalize(query).split(" ").filter(Boolean);
  const text = words.join(" ");
  const params = new URLSearchParams({ q: `(title:(${text}) OR creator:(${text})) AND mediatype:texts AND collection:${IA_COLLECTIONS}`, rows: 60, output: "json" });
  for (const field of ["identifier", "title", "creator", "year", "language", "access-restricted-item", "openlibrary_work"]) params.append("fl[]", field);
  const data = await getJson(`https://archive.org/advancedsearch.php?${params}`, options);
  // creator:(a b) también acierta con "a" en un autor y "b" en otro: se exige que un mismo campo tenga todo.
  const matches = value => { const text = ` ${normalize(value)} `; return words.every(word => text.includes(` ${word} `)); };
  const docs = (data.response?.docs || []).filter(doc => doc.title && (matches(list(doc.title)[0]) || list(doc.creator).some(matches)));
  return docs.map(doc => {
    const access = doc["access-restricted-item"] === "true" ? "borrow" : "public";
    return {
      id: `ia-${doc.identifier}`, work: doc.openlibrary_work || "", title: cleanTitle(list(doc.title)[0]), original: "",
      authors: unique(list(doc.creator).map(personName)).slice(0, 4), year: Number(doc.year) || null,
      languages: unique(list(doc.language).map(languageCode)), editions: 1, pages: null, genres: [], series: null,
      cover: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`, access,
      links: [{ source: "internet-archive", url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`, access }]
    };
  });
}

async function searchGoogle(query, options) {
  const params = new URLSearchParams({ q: query, maxResults: 40, printType: "books" });
  if (options.googleKey) params.set("key", options.googleKey);
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, options);
  return (data.items || []).filter(item => item.volumeInfo?.title).map(({ id, volumeInfo: info, accessInfo }) => {
    const access = accessInfo?.publicDomain ? "public" : "none";
    return {
      id: `gb-${id}`, title: cleanTitle(info.title), original: "", authors: list(info.authors).slice(0, 4),
      year: Number(String(info.publishedDate || "").slice(0, 4)) || null, languages: unique([languageCode(info.language)]),
      editions: 1, pages: info.pageCount || null, genres: [], series: null,
      cover: (info.imageLinks?.thumbnail || "").replace(/^http:/, "https:"), access,
      links: [{ source: "google-books", url: `https://books.google.com/books?id=${encodeURIComponent(id)}`, access }]
    };
  });
}

// Una ficha por obra: junta los registros repetidos de un catálogo y los de catálogos distintos.
export function mergeWorks(...groups) {
  const works = [], index = new Map();
  for (const { work: olId, ...item } of groups.flat()) {
    const keys = [item.id, olId, ...workKeys([item.title, item.original].filter(Boolean), item.authors)].filter(Boolean);
    const found = keys.map(key => index.get(key)).find(Boolean);
    if (!found) {
      works.push(item);
    } else {
      // Manda el registro con más ediciones; el resto completa lo que falte.
      const [main, other] = item.editions > found.editions ? [item, { ...found }] : [{ ...found }, item];
      Object.assign(found, main, {
        original: main.original || (normalize(other.original) !== normalize(main.title) ? other.original : ""),
        year: main.year || other.year, pages: main.pages || other.pages, series: main.series || other.series,
        cover: main.cover || other.cover, genres: main.genres.length ? main.genres : other.genres,
        languages: unique([...main.languages, ...other.languages]), access: bestAccess(main.access, other.access),
        editions: main.editions + (other.id.startsWith("OL") && main.id.startsWith("OL") ? other.editions : 0),
        links: [...main.links, ...other.links]
      });
    }
    for (const key of keys) if (!index.has(key)) index.set(key, found || item);
  }
  // "Stephen king" y "Michael Kelly." son el mismo nombre escrito distinto: vale la primera forma vista.
  const names = new Map();
  for (const work of works) work.authors = unique(work.authors.map(name => {
    const key = normalize(name);
    if (!names.has(key)) names.set(key, name.replace(/(\p{L}{2,})\.$/u, "$1"));
    return names.get(key);
  }));
  return works;
}

const failure = (error, id, options) => {
  if (id === "google-books" && [403, 429].includes(error.status)) {
    return options.googleKey ? "Se agotó la cuota diaria de Google" : "Google pide una clave propia para responder";
  }
  if (error.name === "TimeoutError") return "Tardó demasiado en responder";
  return error.status ? `Respondió con error ${error.status}` : "Sin conexión con el catálogo";
};

export async function searchWorks(query, { page = 1, ...options } = {}) {
  const tasks = [searchOpenLibrary(query, page, options)];
  if (page === 1) tasks.push(searchArchive(query, options), searchGoogle(query, options));
  const settled = await Promise.allSettled(tasks);
  const [open, ...rest] = settled;
  const works = mergeWorks(open.value?.works || [], ...rest.map(result => result.value || []));
  return {
    query, page, total: open.value?.total || works.length,
    hasMore: page * PAGE_SIZE < (open.value?.total || 0),
    works,
    catalogs: settled.map((result, i) => ({
      id: CATALOGS[i].id, name: CATALOGS[i].name, ok: result.status === "fulfilled",
      message: result.status === "rejected" ? failure(result.reason, CATALOGS[i].id, options) : "",
      needsKey: CATALOGS[i].id === "google-books" && !options.googleKey && result.status === "rejected"
    }))
  };
}

export async function listEditions(workId, options = {}) {
  const data = await getJson(`${OL}/works/${workId}/editions.json?limit=200`, options);
  const editions = (data.entries || []).map(entry => ({
    id: entry.key.split("/").at(-1), title: cleanTitle(entry.title || ""),
    publisher: list(entry.publishers)[0] || "", year: Number(String(entry.publish_date || "").match(/\d{4}/)?.[0]) || null,
    language: languageCode(entry.languages?.[0]?.key?.split("/").at(-1)), pages: entry.number_of_pages || null,
    isbn: entry.isbn_13?.[0] || entry.isbn_10?.[0] || "",
    cover: olCover(entry.covers?.[0], "S"), url: `${OL}${entry.key}`,
    archive: entry.ocaid ? `https://archive.org/details/${encodeURIComponent(entry.ocaid)}` : ""
  }));
  // Español primero; dentro de cada idioma, lo más nuevo arriba.
  editions.sort((a, b) => (b.language === "spa") - (a.language === "spa") || (b.year || 0) - (a.year || 0));
  return { work: workId, total: data.size || editions.length, editions };
}
