import { SITES } from "../public/other-sites.js";

const TIMEOUT_MS = 9000;
const MAX_BYTES = 2_000_000;
const USER_AGENT = "LibroSearch/0.1 (personal research; contact: local project)";

function decodeEntities(value) {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
function cleanText(html) {
  return decodeEntities(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}
function normalizeText(value) {
  return decodeEntities(String(value)).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es").replace(/[^a-z0-9]+/g, " ").trim();
}
function isRelevantTitle(title, query) {
  const normalizedTitle = normalizeText(title);
  const rawQuery = String(query).trim();
  // Test fixtures and typical user searches use "Author, Book title".
  // Use the final comma-separated segment so an author page cannot masquerade as a book match.
  const titleQuery = rawQuery.includes(",") ? rawQuery.split(",").at(-1).trim() : rawQuery;
  const normalizedQuery = normalizeText(titleQuery);
  if (!normalizedQuery) return false;
  if (normalizedTitle === normalizedQuery || normalizedTitle.includes(normalizedQuery)) return true;
  const ignored = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "un", "una", "por", "para", "con", "the", "of", "and"]);
  const tokens = normalizedQuery.split(" ").filter(token => token.length > 2 && !ignored.has(token));
  if (!tokens.length) return false;
  const matches = tokens.filter(token => normalizedTitle.includes(token)).length;
  return tokens.length === 1 ? matches === 1 : matches >= Math.min(2, tokens.length) && matches / tokens.length >= 0.6;
}
function detectFormat(title, url) {
  const value = `${title} ${url}`.toLowerCase();
  if (/\.pdf(?:$|[?#&])|\bpdf\b|application\/pdf/.test(value)) return "PDF";
  if (/\.epub(?:$|[?#&])|\bepub\b/.test(value)) return "EPUB";
  return "Página del libro";
}
export function parseLinks(html, source, query, finalUrl = source.base) {
  const found = [];
  const seen = new Set();
  const anchorRe = /<a\b([^>]*?)href\s*=\s*["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (const match of html.matchAll(anchorRe)) {
    const rawUrl = decodeEntities(match[2].trim());
    const title = cleanText(match[4]);
    if (!title || title.length < 3 || title.length > 180 || !isRelevantTitle(title, query)) continue;
    let url;
    try { url = new URL(rawUrl, finalUrl); } catch { continue; }
    if (!["http:", "https:"].includes(url.protocol)) continue;
    const allowedHost = new URL(finalUrl).hostname;
    if (url.hostname !== allowedHost && !url.hostname.endsWith("." + allowedHost)) continue;
    if (url.pathname === "/" || /search|login|register|signup|privacy|terms|contact|category|tag|author|autor/i.test(url.pathname)) continue;
    if (title.toLowerCase() === "leer más" || title.toLowerCase() === "read more" || title.length < 5) continue;
    const key = url.href.split("#")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ id: source.id + "-" + found.length, title, url: key, format: detectFormat(title, key), source: source.name, sourceId: source.id, query });
    if (found.length >= 12) break;
  }
  return found;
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
    const results = parseLinks(html, source, query, response.url || searchUrl);
    return {
      source: source.name, sourceId: source.id, status: results.length ? "ok" : "empty",
      message: results.length ? `${results.length} enlaces candidatos` : "No se detectaron resultados con el extractor inicial",
      searchUrl, results
    };
  } catch (error) {
    const timeout = error?.name === "AbortError";
    return { source: source.name, sourceId: source.id, status: "error", message: timeout ? "Tiempo de espera agotado" : (error?.cause?.code || error?.message || "Error de conexión"), searchUrl, results: [] };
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
    else unique.get(key).alsoFoundAt = [...new Set([...(unique.get(key).alsoFoundAt || []), item.source])];
  }
  return { query, searchedAt: new Date().toISOString(), sourceCount: SITES.length, results: [...unique.values()], sources: rows };
}
