import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET } from "../api/[endpoint].js";
import { SITES } from "../public/other-sites.js";
import { parseLinks, searchSites } from "../src/site-search.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("los ocho sitios configurados son los elegidos por el usuario", () => {
  assert.deepEqual(SITES.map(site => site.id), [
    "docer", "z-library", "mundo-epub", "bookmate", "libronera", "epubera", "lectulandia", "epublandia"
  ]);
  const urls = SITES.flatMap(site => [site.base, site.search("Manifiesto comunista")]);
  assert.ok(urls.every(url => /^https:\/\//.test(url)));
});

test("parseLinks acepta solo fichas del mismo host y con título relevante", () => {
  const source = SITES.find(site => site.id === "lectulandia");
  const html = `
    <a href="/book/manifiesto-comunista/">Manifiesto comunista</a>
    <a href="/book/manifiesto-comunista/">Manifiesto comunista</a>
    <a href="https://evil.example/book/manifiesto-comunista/">Manifiesto comunista</a>
    <a href="/search?q=manifiesto">Manifiesto comunista</a>
    <a href="/book/otro">Otra cosa</a>
    <a href="/book/manifiesto-comunista-pdf">Manifiesto comunista (PDF)</a>
  `;
  const links = parseLinks(html, source, "Manifiesto comunista", "https://ww3.lectulandia.co/?s=Manifiesto+comunista");
  assert.equal(links.length, 2);
  assert.equal(links[0].url, "https://ww3.lectulandia.co/book/manifiesto-comunista/");
  assert.equal(links[0].format, "Página del libro");
  assert.equal(links[1].format, "PDF");
  assert.ok(links.every(link => link.sourceId === "lectulandia"));
});

test("searchSites consulta los ocho sitios, saltea Bookmate y reporta cada estado", async () => {
  const calls = [];
  globalThis.fetch = async input => {
    const url = new URL(input);
    calls.push(url);
    if (url.hostname === "ww3.lectulandia.co") {
      return new Response('<a href="/book/manifiesto-comunista/">Manifiesto comunista</a>', {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    }
    if (url.hostname === "docer.ar") {
      return new Response("no", { status: 404, headers: { "content-type": "text/html" } });
    }
    throw Object.assign(new Error("connection refused"), { cause: { code: "ECONNREFUSED" } });
  };
  const data = await searchSites("Manifiesto comunista");
  assert.equal(data.sourceCount, 8);
  assert.equal(data.sources.length, 8);
  assert.equal(data.sources.find(row => row.sourceId === "lectulandia").status, "ok");
  assert.equal(data.sources.find(row => row.sourceId === "docer").status, "error");
  assert.equal(data.sources.find(row => row.sourceId === "bookmate").status, "error");
  assert.equal(calls.length, 7);
  assert.equal(data.results.length, 1);
  assert.equal(data.results[0].url, "https://ww3.lectulandia.co/book/manifiesto-comunista/");
});

test("la función de Vercel publica los ocho sitios, /api/search y los catálogos", async () => {
  const calls = [];
  globalThis.fetch = async input => {
    const url = new URL(input);
    calls.push(url);
    if (url.hostname === "www.googleapis.com") return Response.json({}, { status: 429 });
    if (url.hostname === "archive.org") return Response.json({ response: { docs: [] } });
    if (url.hostname === "openlibrary.org") return Response.json({ numFound: 0, docs: [] });
    if (url.hostname === "ww3.lectulandia.co") {
      return new Response('<a href="/book/manifiesto-comunista/">Manifiesto comunista</a>', {
        headers: { "content-type": "text/html" }
      });
    }
    return new Response("", { status: 503, headers: { "content-type": "text/html" } });
  };

  const sourcesResponse = await GET(new Request("https://libro-search.vercel.app/api/sources"));
  assert.equal(sourcesResponse.status, 200);
  const sources = await sourcesResponse.json();
  assert.equal(sources.sources.length, 11);
  assert.deepEqual(sources.sources.slice(0, 8).map(source => source.id), [
    "docer", "z-library", "mundo-epub", "bookmate", "libronera", "epubera", "lectulandia", "epublandia"
  ]);
  assert.deepEqual(sources.sources.slice(8).map(source => source.id), ["open-library", "internet-archive", "google-books"]);

  const bad = await GET(new Request("https://libro-search.vercel.app/api/search?q=a"));
  assert.equal(bad.status, 400);

  const searchResponse = await GET(new Request("https://libro-search.vercel.app/api/search?q=Manifiesto%20comunista"));
  assert.equal(searchResponse.status, 200);
  assert.equal(searchResponse.headers.get("cache-control"), "no-store");
  const data = await searchResponse.json();
  assert.equal(data.sourceCount, 8);
  assert.equal(data.sources.length, 8);
  assert.ok(data.results.some(item => item.sourceId === "lectulandia"));
  assert.ok(calls.length > 0);
});
