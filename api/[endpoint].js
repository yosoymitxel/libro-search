import { handleOpenApi } from "../src/open-api.js";

export async function GET(request) {
  const url = new URL(request.url);
  const { status, body, cache } = await handleOpenApi(url.pathname.split("/").at(-1), url.searchParams)
    ?? { status: 404, body: { error: "Endpoint no encontrado." }, cache: "no-store" };
  return Response.json(body, { status, headers: { "cache-control": cache, "x-content-type-options": "nosniff" } });
}
