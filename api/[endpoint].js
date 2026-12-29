import { handleOpenApi } from "../src/open-api.js";
import { SITES } from "../public/other-sites.js";
import { readQuery, searchSites } from "../src/site-search.js";

export async function GET(request) {
  const url = new URL(request.url);
  const endpoint = url.pathname.split("/").at(-1);
  let result;
  if (endpoint === "search") {
    const { query, error } = readQuery(url.searchParams);
    result = error
      ? { status: 400, body: { error }, cache: "no-store" }
      : { status: 200, body: await searchSites(query), cache: "no-store" };
  } else if (endpoint === "sources") {
    const open = await handleOpenApi("sources", url.searchParams);
    const sites = SITES.map(({ id, name, base }) => ({ id, name, base, status: "experimental" }));
    result = { status: 200, body: { sources: [...sites, ...open.body.sources] }, cache: "no-store" };
  } else {
    result = await handleOpenApi(endpoint, url.searchParams)
      ?? { status: 404, body: { error: "Endpoint no encontrado." }, cache: "no-store" };
  }
  return Response.json(result.body, {
    status: result.status,
    headers: { "cache-control": result.cache, "x-content-type-options": "nosniff" }
  });
}
