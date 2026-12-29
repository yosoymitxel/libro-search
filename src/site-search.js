import { SITES } from "../public/other-sites.js";

const TIMEOUT_MS = 9000;
const MAX_BYTES = 2_000_000;
const MAX_RESULTS = 12;
const DOCER_MAX_RESULTS = 6;
const USER_AGENT = "LibroSearch/0.1 (personal research; contact: local project)";

const ENTITIES = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ",
  aacute: "á", Aacute: "Á", eacute: "é", Eacute: "É", iacute: "í", Iacute: "Í",
  oacute: "ó", Oacute: "Ó", uacute: "ú", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ",
  uuml: "ü", Uuml: "Ü", auml: "ä", Auml: "Ä", ouml: "ö", Ouml: "Ö",
  euml: "ë", Euml: "Ë", iuml: "ï", Iuml: "Ï", iquest: "¿", iexcl: "¡",
  laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’",
  hellip: "…", ndash: "–", mdash: "—", middot: "·", bull: "•", ordm: "º", ordf: "ª"
};
function decodeEntities(value) {
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1].toLowerCase() === "x";
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity] ?? ENTITIES[entity.toLowerCase()] ?? match;
  });
}
function cleanText(html) {
  return decodeEntities(String(html).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}
function normalizeText(value) {
  return decodeEntities(String(value)).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es").replace(/[^a-z0-9]+/g, " ").trim();
}
const IGNORED_TITLE_WORDS = new Set([
  "a", "al", "and", "con", "de", "del", "e", "el", "en", "entre", "for", "in", "la", "las", "le", "lo",
  "los", "no", "o", "of", "on", "para", "por", "que", "se", "sin", "sobre", "su", "sus", "the", "to",
  "u", "un", "una", "unas", "unos", "with", "y"
]);
function isRelevantTitle(title, query) {
  const normalizedTitle = normalizeText(title);
  const rawQuery = String(query).trim();
  // Test fixtures and typical user searches use "Author, Book title".
  // Use the final comma-separated segment so an author page cannot masquerade as a book match.
  const titleQuery = rawQuery.includes(",") ? rawQuery.split(",").at(-1).trim() : rawQuery;
  const normalizedQuery = normalizeText(titleQuery);
  if (!normalizedQuery) return false;
  // A phrase match is the strongest signal and avoids treating unrelated titles with two shared words as matches.
  if (` ${normalizedTitle} `.includes(` ${normalizedQuery} `)) return true;
  const queryTokens = normalizedQuery.split(" ").filter(token => token.length >= 2 && !IGNORED_TITLE_WORDS.has(token));
  if (!queryTokens.length) return false;
  const titleTokens = normalizedTitle.split(" ").filter(Boolean);
  return queryTokens.every(token => titleTokens.some(word => word === token
    || (token.length >= 4 && word.length >= 4
      && (word === token + "s" || word === token + "es" || token === word + "s" || token === word + "es"))));
}
function detectFormat(title, url) {
  const value = `${title} ${url}`.toLowerCase();
  if (/\.pdf(?:$|[?#&])|\bpdf\b|application\/pdf/.test(value)) return "PDF";
  if (/\.epub(?:$|[?#&])|\bepub\b/.test(value)) return "EPUB";
  return "Página del libro";
}
function formatFromLabel(label, title, url) {
  const normalized = normalizeText(label);
  if (normalized.includes("pdf")) return "PDF";
  if (normalized.includes("epub")) return "EPUB";
  return detectFormat(title, url);
}
function toSameSiteUrl(rawUrl, finalUrl, exactHost = false) {
  let url;
  try { url = new URL(decodeEntities(String(rawUrl).trim()), finalUrl); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol)) return null;
  const host = new URL(finalUrl).hostname.toLowerCase();
  const candidate = url.hostname.toLowerCase();
  if (exactHost ? candidate !== host : candidate !== host && !candidate.endsWith("." + host)) return null;
  url.hash = "";
  return url;
}
const SKIPPED_SEGMENTS = /^(?:search|login|register|signup|privacy|terms|contact|category|tag|author|autor|authors|autores|serie|series)$/i;
function isSkippedPath(pathname) {
  return pathname.split("/").some(segment => SKIPPED_SEGMENTS.test(segment));
}
function makeResult(source, query, results, title, url, format) {
  const item = {
    id: source.id + "-" + results.length, title, url,
    format: format || detectFormat(title, url),
    source: source.name, sourceId: source.id, query
  };
  results.push(item);
  return item;
}

export function parseLinks(html, source, query, finalUrl = source.base) {
  const found = [];
  const seen = new Set();
  const anchorRe = /<a\b([^>]*?)href\s*=\s*["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (const match of html.matchAll(anchorRe)) {
    const rawUrl = match[2].trim();
    const title = cleanText(match[4]);
    if (!title || title.length < 2 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    const url = toSameSiteUrl(rawUrl, finalUrl);
    if (!url || url.pathname === "/" || isSkippedPath(url.pathname)) continue;
    if (title.toLowerCase() === "leer más" || title.toLowerCase() === "read more") continue;
    const key = url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    makeResult(source, query, found, title, key);
    if (found.length >= MAX_RESULTS) break;
  }
  return found;
}

// Z-Library devuelve las fichas con data-book_id, pero el enlace /book/<id> se arma en el cliente.
export function parseZLibrary(html, source, query, finalUrl = source.base) {
  const found = [];
  const seen = new Set();
  const starts = [...html.matchAll(/<div\b[^>]*\bresItemBox\b[^>]*>/gi)];
  for (let index = 0; index < starts.length; index++) {
    const tag = starts[index][0];
    const bookId = tag.match(/\bdata-book_id\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!bookId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(bookId) || bookId.includes("..")) continue;
    const chunk = html.slice(starts[index].index, starts[index + 1]?.index ?? starts[index].index + 9000);
    const titleHtml = chunk.match(/<h3\b[^>]*\bitemprop\s*=\s*["']name["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1]
      ?? chunk.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? "";
    const title = cleanText(titleHtml);
    if (title.length < 2 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    const url = toSameSiteUrl("/book/" + encodeURIComponent(bookId), finalUrl, true);
    if (!url || !url.pathname.startsWith("/book/") || seen.has(url.href)) continue;
    seen.add(url.href);
    const fileLabel = cleanText(chunk.match(/class\s*=\s*["'][^"']*\bproperty__file\b[^"']*["'][\s\S]*?class\s*=\s*["'][^"']*\bproperty_value\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || "");
    makeResult(source, query, found, title, url.href, formatFromLabel(fileLabel, title, ""));
    if (found.length >= MAX_RESULTS) break;
  }
  return found;
}

// Libronera y Epubera usan tarjetas article.book-row; se limita la extracción a las fichas, no a la navegación.
export function parseBookGrid(html, source, query, finalUrl = source.base) {
  const found = [];
  const seen = new Set();
  const articleRe = /<article\b[^>]*\bclass\s*=\s*["'][^"']*\bbook-row\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
  for (const match of html.matchAll(articleRe)) {
    const block = match[0];
    const link = block.match(/<h[1-4]\b[^>]*>[\s\S]*?<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const title = cleanText(link[2]);
    if (title.length < 2 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    const url = toSameSiteUrl(link[1], finalUrl, true);
    if (!url || url.pathname === "/" || isSkippedPath(url.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    makeResult(source, query, found, title, url.href);
    if (found.length >= MAX_RESULTS) break;
  }
  return found;
}

// Epublandia renderiza las fichas en el HTML como enlaces /books/<slug>.
export function parseEpublandia(html, source, query, finalUrl = source.base) {
  const found = [];
  const seen = new Set();
  const anchorRe = /<a\b[^>]*?\bhref\s*=\s*["']([^"']*\/books\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchorRe)) {
    const alt = match[2].match(/\balt\s*=\s*["']([^"']+)["']/i)?.[1] || "";
    const title = cleanText(match[2]) || cleanText(alt);
    if (title.length < 2 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    const url = toSameSiteUrl(match[1], finalUrl, true);
    if (!url || !url.pathname.startsWith("/books/") || isSkippedPath(url.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    makeResult(source, query, found, title, url.href);
    if (found.length >= MAX_RESULTS) break;
  }
  return found;
}

// Docer.ar no deja el enlace en el HTML: cada ficha tiene un item_id y su onclick pide /start/hash.
export function parseDocerCards(html, source, query) {
  const cards = [];
  const seen = new Set();
  const articleRe = /<article\b[^>]*\bpositions__search_main\b[^>]*>([\s\S]*?)<\/article>/gi;
  for (const match of html.matchAll(articleRe)) {
    const block = match[0];
    const itemId = block.match(/\bonclick\s*=\s*["'][^"']*\br\(\s*['"](\d{5,20})['"]\s*\)/i)?.[1];
    if (!itemId || seen.has(itemId)) continue;
    const titleHtml = block.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]
      ?? block.match(/<a\b[^>]*\btitle\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    const title = cleanText(titleHtml);
    if (title.length < 2 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    const label = cleanText(block.match(/class\s*=\s*["'][^"']*\bsearch-extension\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
    seen.add(itemId);
    cards.push({ itemId, title, format: formatFromLabel(label, title, "") });
    if (cards.length >= DOCER_MAX_RESULTS) break;
  }
  return cards;
}

async function readLimitedText(response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.byteLength > MAX_BYTES - size ? value.subarray(0, MAX_BYTES - size) : value;
      chunks.push(chunk);
      size += chunk.byteLength;
      if (size >= MAX_BYTES) await reader.cancel().catch(() => {});
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
async function mapLimit(items, limit, fn) {
  const output = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      output[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return output;
}
async function fetchDocerHash(card, finalUrl, searchUrl, signal) {
  const base = new URL(finalUrl);
  const response = await fetch(new URL("/start/hash", base), {
    method: "POST",
    signal,
    headers: {
      "user-agent": USER_AGENT,
      "accept": "application/json, text/javascript, */*; q=0.01",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "x-requested-with": "XMLHttpRequest",
      "origin": base.origin,
      "referer": searchUrl
    },
    body: new URLSearchParams({ item_id: card.itemId }).toString()
  });
  if (!response.ok) return null;
  const type = response.headers.get("content-type") || "";
  if (!type.includes("json")) return null;
  const text = await readLimitedText(response);
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const hash = data?.success && typeof data.response?.hash === "string" ? data.response.hash.trim() : "";
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(hash)) return null;
  return new URL("/doc/" + hash, base).href;
}
async function resolveDocerCards(cards, source, query, finalUrl, searchUrl, signal) {
  const urls = await mapLimit(cards, 3, async card => {
    try { return await fetchDocerHash(card, finalUrl, searchUrl, signal); }
    catch (error) { if (error?.name === "AbortError") throw error; return null; }
  });
  const found = [];
  const seen = new Set();
  cards.forEach((card, index) => {
    const rawUrl = urls[index];
    if (!rawUrl) return;
    const url = toSameSiteUrl(rawUrl, finalUrl, true);
    if (!url || seen.has(url.href)) return;
    seen.add(url.href);
    makeResult(source, query, found, card.title, url.href, card.format);
  });
  return found;
}
async function parseSourceHtml(source, html, query, finalUrl, searchUrl, signal) {
  if (source.id === "docer") {
    const cards = parseDocerCards(html, source, query);
    if (!cards.length) return { results: [] };
    const results = await resolveDocerCards(cards, source, query, finalUrl, searchUrl, signal);
    return results.length ? { results } : {
      results, errorMessage: `Docer.ar mostró ${cards.length} fichas, pero no se pudieron resolver sus enlaces`
    };
  }
  if (source.id === "z-library") return { results: parseZLibrary(html, source, query, finalUrl) };
  if (source.id === "libronera" || source.id === "epubera") {
    return { results: parseBookGrid(html, source, query, finalUrl) };
  }
  if (source.id === "epublandia") {
    return { results: parseEpublandia(html, source, query, finalUrl) };
  }
  return { results: parseLinks(html, source, query, finalUrl) };
}
function networkErrorMessage(error) {
  const code = error?.cause?.code || error?.code || "";
  if (/CERT|TLS|SSL/i.test(code)) return `Certificado TLS no verificable (${code})`;
  if (code === "ENOTFOUND") return "No se pudo resolver el dominio";
  if (code === "ECONNREFUSED") return "Conexión rechazada";
  if (code === "ECONNRESET") return "Conexión reiniciada por el sitio";
  return code || error?.cause?.message || error?.message || "Error de conexión";
}
async function searchSource(source, query) {
  const searchUrl = source.search(query);
  if (source.manual) {
    return {
      source: source.name, sourceId: source.id, status: "error",
      message: "No se confirmó una ruta de búsqueda válida; no se usa una URL de consulta inventada",
      searchUrl, results: []
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(searchUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": USER_AGENT, "accept": "text/html,application/xhtml+xml" }
    });
    if (!response.ok) return { source: source.name, sourceId: source.id, status: "error", message: `HTTP ${response.status}`, searchUrl, results: [] };
    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html") && !type.includes("xhtml")) {
      return { source: source.name, sourceId: source.id, status: "unsupported", message: "La respuesta no es HTML", searchUrl, results: [] };
    }
    const html = await readLimitedText(response);
    const finalUrl = response.url || searchUrl;
    if (source.id === "mundo-epub" && /router\.parklogic\.com/i.test(html)) {
      return { source: source.name, sourceId: source.id, status: "error", message: "El dominio está aparcado (ParkLogic) y no ofrece búsqueda de libros", searchUrl, results: [] };
    }
    const { results, errorMessage } = await parseSourceHtml(source, html, query, finalUrl, searchUrl, controller.signal);
    if (errorMessage) return { source: source.name, sourceId: source.id, status: "error", message: errorMessage, searchUrl, results: [] };
    return {
      source: source.name, sourceId: source.id, status: results.length ? "ok" : "empty",
      message: results.length ? `${results.length} enlaces candidatos` : "No se detectaron resultados relevantes en el HTML del sitio",
      searchUrl, results
    };
  } catch (error) {
    const timeout = error?.name === "AbortError";
    return { source: source.name, sourceId: source.id, status: "error", message: timeout ? "Tiempo de espera agotado" : networkErrorMessage(error), searchUrl, results: [] };
  } finally { clearTimeout(timer); }
}
export function readQuery(params) {
  const query = (params.get("q") || "").trim();
  if (query.length < 2) return { error: "Escribí al menos 2 caracteres." };
  if (query.length > 120) return { error: "La búsqueda no puede superar 120 caracteres." };
  return { query };
}
export async function searchSites(query) {
  const rows = await Promise.all(SITES.map(source => searchSource(source, query)));
  const items = rows.flatMap(row => row.results);
  const unique = new Map();
  for (const item of items) {
    const key = item.title.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    if (!unique.has(key)) unique.set(key, item);
    else if (item.source !== unique.get(key).source) {
      unique.get(key).alsoFoundAt = [...new Set([...(unique.get(key).alsoFoundAt || []), item.source])];
    }
  }
  return { query, searchedAt: new Date().toISOString(), sourceCount: SITES.length, results: [...unique.values()], sources: rows };
}
