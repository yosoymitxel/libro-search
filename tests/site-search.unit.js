import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET } from "../api/[endpoint].js";
import { SITES } from "../public/other-sites.js";
import { parseBookGrid, parseDocerCards, parseEpublandia, parseLinks, parseZLibrary, searchSites } from "../src/site-search.js";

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
    <a href="/serie/manifiesto-comunista/">Manifiesto comunista</a>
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

test("relevancia exige frase o todos los términos del título y rechaza coincidencias difusas", () => {
  const source = SITES.find(site => site.id === "lectulandia");
  const html = `
    <a href="/book/confusion">Cien años de confusión</a>
    <a href="/book/partido">Manifiesto del Partido Comunista</a>
    <a href="/book/soledad">Cien años de soledad</a>
    <a href="/book/otro">Manifiesto por una vida plena</a>
  `;
  const soledad = parseLinks(html, source, "Cien años de soledad", "https://ww3.lectulandia.co/?s=cien");
  assert.deepEqual(soledad.map(link => link.title), ["Cien años de soledad"]);
  const manifiesto = parseLinks(html, source, "Manifiesto comunista", "https://ww3.lectulandia.co/?s=manifiesto");
  assert.deepEqual(manifiesto.map(link => link.title), ["Manifiesto del Partido Comunista"]);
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

const htmlResponse = (body, status = 200) => new Response(body, {
  status, headers: { "content-type": "text/html; charset=utf-8" }
});

test("parseZLibrary extrae fichas por data-book_id y arma el enlace /book/...", () => {
  const source = SITES.find(site => site.id === "z-library");
  const html = `
    <div class="resItemBox resItemBoxBooks exactMatch" data-book_id="manifiesto-comunista-28173">
      <h3 itemprop="name"><span>Manifiesto comunista</span></h3>
      <div class="bookProperty property__file"><div class="property_value ">EPUB</div></div>
    </div>
    <div class="resItemBox resItemBoxBooks exactMatch" data-book_id="otro-libro">
      <h3 itemprop="name">Otro libro</h3>
      <div class="bookProperty property__file"><div class="property_value ">PDF</div></div>
    </div>
    <div class="resItemBox resItemBoxBooks" data-book_id="../../evil">
      <h3 itemprop="name">Manifiesto comunista</h3>
    </div>
  `;
  const found = parseZLibrary(html, source, "Manifiesto comunista", "https://z-lib.vc/s?q=Manifiesto+comunista");
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "Manifiesto comunista");
  assert.equal(found[0].url, "https://z-lib.vc/book/manifiesto-comunista-28173");
  assert.equal(found[0].format, "EPUB");
});

test("parseBookGrid lee solo tarjetas book-row del mismo host", () => {
  const source = SITES.find(site => site.id === "libronera");
  const html = `
    <article id="post-1" class="book-row ast-article-post">
      <a class="row-thumb" href="https://libronera.com/la-asistenta-freida-mcfadden-epub/"><img alt="La asistenta | Freida McFadden"></a>
      <h2 class="title"><a href="https://libronera.com/la-asistenta-freida-mcfadden-epub/">La asistenta | Freida McFadden</a></h2>
    </article>
    <article id="post-2" class="book-row ast-article-post">
      <h2 class="title"><a href="https://libronera.com/otro-libro/">Otro libro</a></h2>
    </article>
    <article id="post-3" class="book-row ast-article-post">
      <h2 class="title"><a href="https://evil.example/la-asistenta/">La asistenta</a></h2>
    </article>
  `;
  const found = parseBookGrid(html, source, "La asistenta", "https://libronera.com/?s=La+asistenta");
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "La asistenta | Freida McFadden");
  assert.equal(found[0].url, "https://libronera.com/la-asistenta-freida-mcfadden-epub/");
  assert.equal(found[0].format, "EPUB");
});

test("parseEpublandia lee las fichas /books/ renderizadas en el HTML", () => {
  const source = SITES.find(site => site.id === "epublandia");
  const html = `
    <ul class="ax-search-grid">
      <li><a class="ax-search-grid__item" href="/books/bambi"><div><img alt="Bambi"><p><mark>Bambi</mark></p></div></a></li>
      <li><a class="ax-search-grid__item" href="/books/otro"><p>Otro libro</p></a></li>
      <li><a class="ax-search-grid__item" href="https://evil.example/books/bambi"><p>Bambi</p></a></li>
      <li><a class="ax-search-grid__item" href="/books/cien-anos-de-confusion"><p>Cien años de confusión</p></a></li>
    </ul>
  `;
  const found = parseEpublandia(html, source, "Bambi", "https://epublandia.app/search?q=Bambi");
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "Bambi");
  assert.equal(found[0].url, "https://epublandia.app/books/bambi");
  const soledad = parseEpublandia(html, source, "Cien años de soledad", "https://epublandia.app/search?q=cien");
  assert.equal(soledad.length, 0);
});

test("Docer se resuelve con item_id y /start/hash y no inventa enlaces", async () => {
  const docer = SITES.find(site => site.id === "docer");
  const cardsHtml = `
    <article class="item positions__search_main" data-id="0">
      <a title="Karl Marx &amp; Friedrich Engels - El Manifiesto Comunista" onclick="r('6821158199756');">
        <h2>Karl Marx &amp; Friedrich Engels - El Manifiesto Comunista</h2>
        <span class="btn btn--gray search-extension">pdf</span>
      </a>
    </article>
    <article class="item positions__search_main" data-id="1">
      <a onclick="r('627865672122');"><h2>Otra cosa</h2><span class="search-extension">pdf</span></a>
    </article>
  `;
  const cards = parseDocerCards(cardsHtml, docer, "Manifiesto comunista");
  assert.equal(cards.length, 1);
  assert.equal(cards[0].itemId, "6821158199756");
  assert.equal(cards[0].format, "PDF");
  assert.match(cards[0].title, /El Manifiesto Comunista/);

  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, method: init.method || "GET" });
    if (url.hostname === "docer.ar" && url.pathname === "/start/hash") {
      assert.equal(init.method, "POST");
      assert.equal(new URLSearchParams(String(init.body)).get("item_id"), "6821158199756");
      return Response.json({ success: true, response: { hash: "nn8cnvv" } });
    }
    if (url.hostname === "docer.ar") return htmlResponse(cardsHtml);
    throw Object.assign(new Error("offline"), { cause: { code: "ECONNREFUSED" } });
  };
  const data = await searchSites("Manifiesto comunista");
  const row = data.sources.find(source => source.sourceId === "docer");
  assert.equal(row.status, "ok");
  assert.equal(row.results.length, 1);
  assert.equal(row.results[0].url, "https://docer.ar/doc/nn8cnvv");
  assert.equal(row.results[0].format, "PDF");
  assert.ok(calls.some(call => call.method === "POST" && call.url.pathname === "/start/hash"));
});

test("Docer informa error si las fichas existen pero /start/hash no devuelve un hash válido", async () => {
  const cardsHtml = `
    <article class="item positions__search_main">
      <a onclick="r('6821158199756');"><h2>El Manifiesto Comunista</h2><span class="search-extension">pdf</span></a>
    </article>
  `;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.hostname === "docer.ar" && url.pathname === "/start/hash") {
      return Response.json({ success: true, response: { hash: "../../evil" } });
    }
    if (url.hostname === "docer.ar") return htmlResponse(cardsHtml);
    throw Object.assign(new Error("offline"), { cause: { code: "ECONNREFUSED" } });
  };
  const data = await searchSites("Manifiesto comunista");
  const row = data.sources.find(source => source.sourceId === "docer");
  assert.equal(row.status, "error");
  assert.match(row.message, /no se pudieron resolver sus enlaces/);
  assert.equal(row.results.length, 0);
});

test("Mundo EPUB informa TLS no verificable o dominio aparcado sin simular resultados", async () => {
  globalThis.fetch = async input => {
    if (new URL(input).hostname === "mundoepub.net") {
      throw Object.assign(new Error("fetch failed"), { cause: { code: "UNABLE_TO_GET_ISSUER_CERT_LOCALLY" } });
    }
    return htmlResponse("", 503);
  };
  let data = await searchSites("Manifiesto comunista");
  let row = data.sources.find(source => source.sourceId === "mundo-epub");
  assert.equal(row.status, "error");
  assert.match(row.message, /Certificado TLS no verificable/);

  globalThis.fetch = async input => {
    if (new URL(input).hostname === "mundoepub.net") {
      return htmlResponse('<html><script src="https://router.parklogic.com/ad.js"></script></html>');
    }
    return htmlResponse("", 503);
  };
  data = await searchSites("Manifiesto comunista");
  row = data.sources.find(source => source.sourceId === "mundo-epub");
  assert.equal(row.status, "error");
  assert.match(row.message, /aparcado/);
  assert.equal(row.results.length, 0);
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
