import { CATALOGS, listEditions, searchWorks } from "../public/catalogs.js";

const options = () => ({ headers: { "user-agent": "LibroSearch/0.2", accept: "application/json" }, googleKey: process.env.GOOGLE_BOOKS_KEY, log: console.log });
const CACHE = "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800";
const fail = (status, error) => ({ status, body: { error }, cache: "no-store" });

// Rutas que solo consultan catálogos abiertos. Las comparten Node (src/server.js) y Vercel (api/[endpoint].js).
export async function handleOpenApi(endpoint, params) {
  if (endpoint === "sources") {
    return { status: 200, body: { sources: CATALOGS.map(({ id, name, base }) => ({ id, name, base })) }, cache: CACHE };
  }
  if (endpoint === "works") {
    const query = (params.get("q") || "").trim();
    if (query.length < 2) return fail(400, "Escribí al menos 2 caracteres.");
    if (query.length > 120) return fail(400, "La búsqueda no puede superar 120 caracteres.");
    const page = Math.min(50, Math.max(1, Math.trunc(Number(params.get("page"))) || 1));
    const body = await searchWorks(query, { page, ...options() });
    if (body.catalogs.every(catalog => !catalog.ok)) return { status: 502, body: { ...body, error: "Ningún catálogo respondió." }, cache: "no-store" };
    return { status: 200, body, cache: body.catalogs[0].ok ? CACHE : "no-store" };
  }
  if (endpoint === "editions") {
    const work = params.get("work") || "";
    if (!/^OL\d+W$/.test(work)) return fail(400, "Obra no válida.");
    try {
      return { status: 200, body: await listEditions(work, options()), cache: CACHE };
    } catch {
      return fail(502, "Open Library no devolvió las ediciones.");
    }
  }
  return null;
}
