import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/catalogs.json", import.meta.url)));
const json = (route, body, status = 200) => route.fulfill({ status, json: body, headers: { "access-control-allow-origin": "*" } });

// Sin backend: el navegador consulta los catálogos. Las respuestas son recortes reales, así la prueba no depende de la red.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => {
    const url = new URL(route.request().url());
    if (url.hostname === "covers.openlibrary.org") return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#8a5a44"/></svg>' });
    if (url.pathname.endsWith("/editions.json")) return json(route, { size: 121, entries: fixture.editions });
    if (url.hostname === "openlibrary.org") {
      const docs = fixture.openLibrary[url.searchParams.get("q")?.toLowerCase()] || [];
      return json(route, { numFound: docs.length, docs });
    }
    if (url.hostname === "archive.org" && url.pathname.includes("advancedsearch")) return json(route, { response: { docs: fixture.archive } });
    if (url.hostname === "www.googleapis.com") return json(route, {}, 429);
    return route.abort();
  });
  await page.route("**/api/**", route => route.fulfill({ status: 404, contentType: "text/html", body: "no" }));
});

const find = async (page, q) => {
  await page.getByRole("searchbox", { name: "Título, autor o tema" }).fill(q);
  await page.keyboard.press("Enter");
  await expect(page.locator(".work[data-work]").first()).toBeVisible();
};
const titles = page => page.locator(".work[data-work] strong:not(.blank strong)").allTextContents();

test("buscar un autor muestra portadas, título en español y dónde leer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Buscá libros/ })).toBeVisible();
  await find(page, "stephen king");
  await expect(page).toHaveURL(/\?q=stephen\+king$/);
  const card = page.locator('[data-work="OL81633W"]');
  await expect(card).toContainText("El resplandor");
  await expect(card).toContainText("The Shining");
  await expect(card).toContainText("Préstamo digital");
  await expect(card.locator("img")).toHaveCount(1);
  await expect(page.locator("#notice")).toBeHidden();
});

test("las tandas siguientes llegan solas y se suman sin repetir", async ({ page }) => {
  const king = fixture.openLibrary["stephen king"];
  const pages = [];
  await page.route("https://openlibrary.org/search.json*", route => {
    const n = Number(new URL(route.request().url()).searchParams.get("page"));
    pages.push(n);
    return json(route, { numFound: 60, docs: king.slice((n - 1) * 4, n * 4) });
  });
  await page.route("https://archive.org/advancedsearch.php*", route => json(route, { response: { docs: [] } }));
  await page.goto("/?q=stephen+king");
  await expect(page.locator(".work[data-work]")).toHaveCount(king.length);
  await expect(page.locator("#count")).toHaveText("11 libros");
  expect(pages).toEqual([1, 2, 3]);
});

test("filtros, orden y grupos quedan en la dirección y sobreviven a recargar", async ({ page }) => {
  await page.goto("/?q=stephen+king");
  await page.locator("#quick").getByRole("button", { name: /En español/ }).click();
  await expect(page).toHaveURL(/idioma=spa/);
  expect(await titles(page)).not.toContain("Danse Macabre");
  await page.getByLabel("Agrupar").selectOption("serie");
  const series = page.locator(".group").first();
  await expect(series.getByRole("heading")).toContainText("The Dark Tower");
  expect(await series.locator(".facts strong").allTextContents()).toEqual(["La hierba del diablo", "LA LLEGADA DE LOS TRES", "Lobos Del Calla"]);
  await page.reload();
  await expect(page.locator(".group").first().getByRole("heading")).toContainText("The Dark Tower");
  await page.getByLabel("Agrupar").selectOption("");
  await page.getByLabel("Orden").selectOption("antiguos");
  expect((await titles(page))[0]).toBe("El misterio de Salem’s Lot");
});

test("afinar excluye palabras y un filtro sin resultados se puede limpiar", async ({ page }) => {
  await page.goto("/?q=stephen+king&afinar=carrie/cujo");
  await expect(page.locator(".work[data-work]")).toHaveCount(2);
  await page.goto("/?q=stephen+king&afinar=carrie+-carrie");
  await expect(page.getByText("Ningún libro cumple estos filtros")).toBeVisible();
  await page.locator("[data-clear]").click();
  await expect(page).toHaveURL(/\?q=stephen\+king$/);
  await expect(page.locator(".work[data-work]").nth(5)).toBeVisible();
});

test("la ficha agrupa ediciones por idioma, se comparte por enlace y atrás vuelve al listado", async ({ page }) => {
  await page.goto("/?q=stephen+king");
  await page.locator('[data-work="OL81626W"]').click();
  const detail = page.getByRole("dialog");
  await expect(detail.getByRole("heading", { name: "Carrie" })).toBeVisible();
  await expect(detail.getByRole("link", { name: /Pedir prestado en Internet Archive/ })).toHaveAttribute("href", "https://archive.org/details/carrie0000king");
  await expect(detail.locator("#editions summary").first()).toContainText("Español");
  await expect(detail.getByText("Sudamericana")).toBeVisible();
  await page.goBack();
  await expect(detail).toBeHidden();
  await page.goForward();
  await expect(detail).toBeVisible();
  await page.reload();
  await expect(detail.getByRole("heading", { name: "Carrie" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/obra=/);
});

test("lo que solo menciona la búsqueda queda aparte", async ({ page }) => {
  await page.goto("/?q=Mero+cristianismo");
  await expect(page.locator(".work[data-work]")).toHaveCount(1);
  await page.getByRole("button", { name: "Ver también 1 libro que solo lo menciona" }).click();
  await expect(page.locator(".work[data-work]")).toHaveCount(2);
  await expect(page).toHaveURL(/tema=1/);
});

test("un catálogo caído se avisa y el resto se muestra", async ({ page }) => {
  await page.route("https://archive.org/advancedsearch.php*", route => json(route, {}, 503));
  await page.goto("/?q=stephen+king");
  await expect(page.locator("#notice")).toContainText("Internet Archive no está en estos resultados: respondió con error 503");
  await expect(page.locator(".work[data-work]").nth(5)).toBeVisible();
});

test("guardar un libro lo deja en Guardados con su estado y los mismos filtros", async ({ page }) => {
  await page.goto("/?q=stephen+king&obra=OL81626W");
  await page.getByRole("dialog").getByRole("button", { name: "Quiero leer" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Quiero leer" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-work="OL81626W"]')).toContainText("Quiero leer");
  await page.locator('[data-work="OL81633W"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Leído" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Guardados 2" }).click();
  await expect(page.locator(".work[data-work]")).toHaveCount(2);
  await page.reload();
  await page.locator("#quick").getByRole("button", { name: /Leído/ }).click();
  expect(await titles(page)).toEqual(["El resplandor"]);
  await page.locator('[data-work="OL81633W"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Leído" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Guardados 1" })).toBeVisible();
  // Cerrar la ficha también vuelve atrás en el historial: hay que esperarlo antes de volver otra vez.
  await expect(page).not.toHaveURL(/obra=/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "stephen king", exact: true })).toBeVisible();
});

test("sin resultados y sin conexión se explican", async ({ page }) => {
  await page.route("https://archive.org/advancedsearch.php*", route => json(route, { response: { docs: [] } }));
  await page.goto("/?q=zzzz");
  await expect(page.getByText("Ningún catálogo tiene coincidencias")).toBeVisible();
  await page.route(/openlibrary|archive|googleapis/, route => route.abort());
  await page.goto("/?q=stephen+king");
  await expect(page.getByText("No se pudo buscar")).toBeVisible();
  await page.unrouteAll();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await page.route(/openlibrary\.org\/search/, route => json(route, { numFound: 1, docs: fixture.openLibrary["stephen king"].slice(0, 1) }));
  await page.route("**/api/**", route => route.fulfill({ status: 404, contentType: "text/html", body: "no" }));
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.locator(".work[data-work]")).toHaveCount(1);
});

test("sin servidor propio están los nueve sitios, los catálogos y Google, con la búsqueda puesta", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#directory a")).toHaveCount(12);
  await page.goto("/?q=Mero+cristianismo");
  await expect(page.locator(".work[data-work]").first()).toBeVisible();
  await expect(page.locator("#sites .chip")).toHaveCount(14);
  const direct = page.locator("#sites section").filter({ hasText: "Tus sitios" });
  await expect(direct.getByRole("link")).toHaveCount(9);
  await expect(page.locator("#sites section").filter({ hasText: "Con resultados" }).getByRole("link", { name: /Open Library/ })).toBeVisible();
  await expect(page.locator("#sites section").filter({ hasText: "Sin respuesta automática" }).getByRole("link", { name: "Google Books" })).toBeVisible();

  await page.getByRole("button", { name: "Enlaces por sitio 14" }).click();
  await expect(page).toHaveURL(/vista=enlaces/);
  const links = page.locator("#links");
  await expect(links.getByRole("link")).toHaveCount(14);
  await expect(page.locator("#works")).toBeHidden();
  await expect(links.getByRole("link", { name: /Docer\.ar/ })).toHaveAttribute("href", "https://docer.ar/show/?q=Mero%20cristianismo");
  await expect(links.getByRole("link", { name: /Bookmate/ })).toHaveAttribute("href", /google\.com\/search\?q=site%3Abookmate\.com/);
  await expect(links.getByRole("link", { name: /Google: PDF/ })).toHaveAttribute("href", /filetype%3Apdf/);
  await page.reload();
  await expect(links).toBeVisible();
  await page.goBack();
  await expect(page.locator("#works")).toBeVisible();
});

test("con el servidor propio se consultan los nueve sitios y el pie dice cuál respondió", async ({ page }) => {
  const row = (sourceId, source, status, results = []) => ({ sourceId, source, status, results });
  const hit = { title: "Libro de prueba", url: "https://ww3.lectulandia.co/book/prueba/", format: "Página del libro", source: "Lectulandia", sourceId: "lectulandia" };
  await page.route("**/api/sources", route => json(route, { sources: [{ id: "docer" }, { id: "open-library" }] }));
  await page.route("**/api/works*", route => json(route, { page: 1, total: 0, hasMore: false, works: [], catalogs: [{ id: "open-library", ok: true }, { id: "internet-archive", ok: false, name: "Internet Archive", message: "Respondió con error 503" }] }));
  await page.route("**/api/search?*", route => json(route, { results: [hit], sources: [row("lectulandia", "Lectulandia", "ok", [hit]), row("docer", "Docer.ar", "error"), row("libronera", "Libronera", "empty")] }));
  await page.goto("/?q=prueba");
  await expect(page.locator("#hits").getByRole("link", { name: /Libro de prueba/ })).toHaveAttribute("href", hit.url);
  const group = title => page.locator("#sites section").filter({ hasText: title });
  await expect(group("Con resultados").getByRole("link", { name: "Lectulandia 1" })).toBeVisible();
  await expect(group("Sin coincidencias").getByRole("link", { name: "Libronera" })).toBeVisible();
  await expect(group("Sin respuesta automática").getByRole("link", { name: "Docer.ar" })).toHaveAttribute("href", "https://docer.ar/show/?q=prueba");
  await expect(group("Sin respuesta automática").getByRole("link", { name: "Internet Archive" })).toBeVisible();
});

test("en 360 px no hay desborde y los filtros se abren con su botón", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/?q=stephen+king");
  await expect(page.locator(".work[data-work]").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(page.locator("#filters")).toBeHidden();
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await expect(page.getByLabel("Idioma")).toBeVisible();
});
