import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGS } from "../public/catalogs.js";
import { SITES as SOURCES } from "../public/other-sites.js";
import { handleOpenApi } from "./open-api.js";
import { readQuery, searchSites } from "./site-search.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT || 3000);

function send(res, status, body, type = "application/json; charset=utf-8", cache = "no-store") {
  res.writeHead(status, { "content-type": type, "x-content-type-options": "nosniff", "cache-control": cache });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/api/sources") {
    const sites = SOURCES.map(({ id, name, base }) => ({ id, name, base, status: "experimental" }));
    return send(res, 200, { sources: [...sites, ...CATALOGS.map(({ id, name, base }) => ({ id, name, base }))] });
  }
  if (url.pathname === "/api/works" || url.pathname === "/api/editions") {
    const { status, body, cache } = await handleOpenApi(url.pathname.slice(5), url.searchParams);
    return send(res, status, body, undefined, cache);
  }
  if (url.pathname === "/api/search") {
    const { query, error } = readQuery(url.searchParams);
    if (error) return send(res, 400, { error });
    return send(res, 200, await searchSites(query));
  }
  if (url.pathname.startsWith("/api/")) return send(res, 404, { error: "Endpoint no encontrado." });
  try {
    const path = url.pathname === "/" ? join(ROOT, "index.html") : normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (url.pathname !== "/" && !path.startsWith(join(ROOT, "public/"))) throw new Error("Fuera de public/");
    const content = await readFile(path);
    return send(res, 200, content, mime[extname(path)] || "application/octet-stream");
  } catch {
    return send(res, 404, "No encontrado", "text/plain; charset=utf-8");
  }
});
server.listen(PORT, "0.0.0.0", () => console.log(`Libro Search listo en puerto ${PORT}`));
