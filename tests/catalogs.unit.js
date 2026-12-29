import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { listEditions, mergeWorks, personName, searchWorks } from "../public/catalogs.js";
import { handleOpenApi } from "../src/open-api.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/catalogs.json", import.meta.url)));
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function mock({ google = 429, archive = 200, openLibrary = 200, calls = [] } = {}) {
  globalThis.fetch = async input => {
    const url = new URL(input);
    calls.push(url);
    if (url.hostname === "www.googleapis.com") return Response.json({ items: [] }, { status: google });
    if (url.hostname === "archive.org") return Response.json({ response: { docs: fixture.archive } }, { status: archive });
    if (url.pathname.endsWith("/editions.json")) return Response.json({ size: 121, entries: fixture.editions });
    const docs = fixture.openLibrary[url.searchParams.get("q").toLowerCase()] || [];
    return Response.json({ numFound: docs.length > 5 ? 4166 : docs.length, docs }, { status: openLibrary });
  };
  return calls;
}

test("buscar un autor trae sus obras aunque el título no lo nombre", async () => {
  mock();
  const { works, total, hasMore } = await searchWorks("stephen king");
  const shining = works.find(work => work.id === "OL81633W");
  assert.equal(shining.title, "El resplandor");
  assert.equal(shining.original, "The Shining");
  assert.equal(shining.cover, "https://covers.openlibrary.org/b/id/15241116-M.jpg");
  assert.deepEqual(works.find(work => work.id === "OL81594W").series, { name: "The Dark Tower", position: "5" });
  assert.equal(works.find(work => work.id === "OL81594W").title, "Lobos Del Calla");
  assert.equal(total, 4166);
  assert.equal(hasMore, true);
});

test("Internet Archive se une a la obra por identificador o por título y autor, y descarta coincidencias cruzadas", async () => {
  mock();
  const { works } = await searchWorks("stephen king");
  for (const id of ["OL81613W", "OL81626W"]) {
    assert.deepEqual(works.find(work => work.id === id).links.map(link => link.source), ["open-library", "internet-archive"]);
  }
  assert.ok(works.some(work => work.id === "ia-elcazadordesueno0000king" && work.title === "El cazador de sueños"));
  assert.ok(!works.some(work => work.id === "ia-gml-us1860"), "King de un autor y Stephen de otro no es Stephen King");
});

test("los registros sueltos de una misma obra quedan en una ficha", async () => {
  mock();
  const { works } = await searchWorks("mero cristianismo");
  const lewis = works.filter(work => work.authors[0] === "C. S. Lewis");
  assert.equal(lewis.length, 1);
  assert.equal(lewis[0].id, "OL71056W");
  assert.equal(lewis[0].year, 1943);
  assert.equal(lewis[0].editions, 112);
});

test("mismo título con otro autor no se une, y sin autor tampoco", () => {
  const base = { original: "", year: 2000, languages: [], editions: 1, genres: [], links: [], access: "none", cover: "" };
  const works = mergeWorks([
    { ...base, id: "a", title: "Justicia", authors: ["Michael Sandel"] },
    { ...base, id: "b", title: "Justicia", authors: ["Friedrich Dürrenmatt"] },
    { ...base, id: "c", title: "Justicia", authors: [] },
    { ...base, id: "d", title: "Justicia", authors: [] }
  ]);
  assert.equal(works.length, 4);
  const [first, second] = mergeWorks([{ ...base, id: "e", title: "Uno", authors: ["Stephen King"] }, { ...base, id: "f", title: "Dos", authors: ["Stephen king"] }]);
  assert.deepEqual(first.authors, second.authors);
});

test("“Autor, Título” se repite solo con el título", async () => {
  const calls = mock();
  const { works } = await searchWorks("C.S. Lewis, Mero cristianismo");
  assert.equal(works[0].id, "OL71056W");
  assert.equal(calls.filter(url => url.hostname === "openlibrary.org").length, 2);
});

test("un catálogo caído no rompe la búsqueda y se informa el motivo", async () => {
  mock({ archive: 503 });
  const { works, catalogs } = await searchWorks("stephen king");
  assert.ok(works.length > 5);
  assert.deepEqual(catalogs.map(catalog => catalog.ok), [true, false, false]);
  assert.match(catalogs[2].message, /clave propia/);
});

test("las ediciones van con español primero", async () => {
  mock();
  const { editions, total } = await listEditions("OL81626W");
  assert.equal(total, 121);
  assert.equal(editions[0].publisher, "Sudamericana");
  assert.equal(editions[1].year, 2018);
  assert.equal(editions.find(edition => edition.publisher === "Bastei Lübbe").year, 1991);
});

test("personName ordena los nombres de biblioteca", () => {
  assert.equal(personName("King, Stephen, 1947- author"), "Stephen King");
  assert.equal(personName("Stephen King"), "Stephen King");
  assert.equal(personName("Forester, Thomas"), "Thomas Forester");
});

test("la API valida la entrada y solo declara catálogos abiertos", async () => {
  mock({ openLibrary: 500, archive: 500 });
  assert.equal((await handleOpenApi("works", new URLSearchParams("q=a"))).status, 400);
  assert.equal((await handleOpenApi("works", new URLSearchParams({ q: "x".repeat(121) }))).status, 400);
  assert.equal((await handleOpenApi("editions", new URLSearchParams("work=../../x"))).status, 400);
  assert.equal((await handleOpenApi("works", new URLSearchParams("q=algo"))).status, 502);
  assert.deepEqual((await handleOpenApi("sources")).body.sources.map(source => source.id), ["open-library", "internet-archive", "google-books"]);
  assert.equal(await handleOpenApi("search"), null);
});
