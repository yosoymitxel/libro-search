import { CATALOGS, listEditions, mergeWorks, normalize, searchWorks } from "./catalogs.js";
import { GOOGLE, SITES } from "./other-sites.js";

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nf = new Intl.NumberFormat("es-PY");
const plural = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
const icon = name => `<svg class="ic"><use href="#i-${name}"/></svg>`;
const STEP = 24;
const ACCESS = { public: "Lectura libre", borrow: "Préstamo digital" };
const GENRES = { Horror: "Terror", Mystery: "Misterio", Crime: "Policial", Thriller: "Suspenso", Adventure: "Aventura", Fantasy: "Fantasía", "Science Fiction": "Ciencia ficción", Historical: "Histórica", Humor: "Humor", Biography: "Biografía", History: "Historia", Philosophy: "Filosofía", Poetry: "Poesía", "Sci-Fi": "Ciencia ficción", Literary: "Literaria", Romance: "Romántica", Erotica: "Erótica", Drama: "Drama" };

// Los nombres de idioma salen del navegador; Open Library usa códigos bibliográficos que él no conoce.
const BIBLIOGRAPHIC = { ger: "de", fre: "fr", dut: "nl", chi: "zh", cze: "cs", gre: "el", rum: "ro", per: "fa", slo: "sk", ice: "is", baq: "eu", wel: "cy", arm: "hy", geo: "ka", mac: "mk", may: "ms", alb: "sq", bur: "my", tib: "bo" };
const languageNames = new Intl.DisplayNames("es", { type: "language" });
const languageName = code => {
  const name = languageNames.of(BIBLIOGRAPHIC[code] || code);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/* ---------- Estado: todo vive en la dirección, así atrás, recargar y compartir funcionan ---------- */
const FILTERS = ["afinar", "idioma", "autor", "genero", "fuente", "desde", "hasta"];
const PARAMS = ["q", ...FILTERS, "leer", "orden", "grupo", "tema", "lista", "estado", "obra", "vista"];
const readUrl = () => {
  const params = new URLSearchParams(location.search);
  return Object.fromEntries(PARAMS.map(name => [name, params.get(name) || ""]));
};
let state = readUrl();
let data = null;          // respuesta de la búsqueda actual
let shown = STEP;
let request = 0;          // descarta respuestas viejas si se busca otra cosa mientras tanto
const cache = new Map();  // búsquedas de esta visita
let lastCard = null;

const urlFor = changes => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...state, ...changes })) if (value) params.set(name, value);
  return `${location.pathname}${params.size ? `?${params}` : ""}`;
};
function go(changes, { replace = false, mark = null } = {}) {
  const url = urlFor(changes);
  state = { ...state, ...changes };
  history[replace ? "replaceState" : "pushState"](mark, "", url);
}

/* ---------- API propia; si no hay backend, los catálogos se consultan desde el navegador ---------- */
const apiBase = new URL("./", document.querySelector('meta[name="api-base"]').content.trim() || document.baseURI);
async function api(path) {
  const response = await fetch(new URL(`api/${path}`, apiBase));
  if (!response.headers.get("content-type")?.includes("application/json")) throw Object.assign(new Error("Sin API"), { noApi: true });
  const body = await response.json();
  if (!response.ok && !body.works) throw new Error(body.error);
  return body;
}
const backend = api("sources").then(body => ({ sources: body.sources }), () => null);
const fetchWorks = async (q, page) => (await backend) ? api(`works?${new URLSearchParams({ q, page })}`) : searchWorks(q, { page });
const fetchEditions = async work => (await backend) ? api(`editions?work=${work}`) : listEditions(work);

/* ---------- Búsquedas recientes ---------- */
const recent = {
  get() { try { return JSON.parse(localStorage.getItem("recientes")) || []; } catch { return []; } },
  set(list) { try { localStorage.setItem("recientes", JSON.stringify(list)); } catch { /* modo privado */ } drawRecent(); },
  add(q) { recent.set([q, ...recent.get().filter(old => normalize(old) !== normalize(q))].slice(0, 8)); }
};
const drawRecent = () => {
  const list = recent.get();
  $("recent").innerHTML = list.map(q => `<button class="chip" type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("")
    + (list.length ? '<button class="link" type="button" data-forget>Borrar recientes</button>' : "");
};

/* ---------- Guardados: el equivalente de "Precios que sigo" de Web-scrapping, en este navegador ---------- */
const STATUS = { quiero: "Quiero leer", leyendo: "Leyendo", leido: "Leído" };
const saved = {
  get() { try { return JSON.parse(localStorage.getItem("guardados")) || {}; } catch { return {}; } },
  toggle(work, status) {
    const all = saved.get();
    if (all[work.id]?.status === status) delete all[work.id];
    else all[work.id] = { status, at: Date.now(), work };
    try { localStorage.setItem("guardados", JSON.stringify(all)); return true; } catch { return false; }
  },
  data() {
    const works = Object.values(saved.get()).sort((a, b) => b.at - a.at).map(entry => entry.work);
    return { works, catalogs: [], total: works.length, hasMore: false };
  }
};
const drawSavedCount = () => { $("saved-count").textContent = Object.keys(saved.get()).length || ""; };
const statusChips = work => Object.entries(STATUS).map(([status, label]) => `<button class="chip" type="button" data-status="${status}" aria-pressed="${saved.get()[work.id]?.status === status}">${label}</button>`).join("");

/* ---------- Filtros ---------- */
// Misma sintaxis de "Afinar" que Web-scrapping: palabras = todas, "/" = cualquiera, "-" = excluir.
function matchesTerms(text, query) {
  const has = option => (" " + text).includes(" " + option);
  return query.trim().split(/\s+/).filter(Boolean).every(raw => {
    const exclude = raw.length > 1 && raw.startsWith("-");
    const options = raw.replace(/^-/, "").split("/").map(normalize).filter(Boolean);
    return !options.length || options.some(has) !== exclude;
  });
}
const PREDICATES = {
  afinar: (work, value) => matchesTerms(normalize([work.title, work.original, ...work.authors, work.series?.name].join(" ")), value),
  idioma: (work, value) => work.languages.includes(value),
  autor: (work, value) => work.authors.includes(value),
  genero: (work, value) => work.genres.includes(value),
  fuente: (work, value) => work.links.some(link => link.source === value),
  desde: (work, value) => work.year >= Number(value),
  hasta: (work, value) => work.year !== null && work.year <= Number(value),
  leer: (work, value) => work.access === value,
  estado: (work, value) => saved.get()[work.id]?.status === value
};
// Los catálogos también buscan en descripciones y temas. Un libro de pocas ediciones que no nombra lo buscado
// en título, autor ni serie queda aparte; uno muy editado se muestra, porque pudo coincidir por su título en otro idioma.
function pool() {
  if (state.tema || state.lista) return data.works;
  const words = normalize(state.q).split(" ").filter(word => word.length > 1);
  const strong = data.works.filter(work => {
    const text = ` ${normalize([work.title, work.original, ...work.authors, work.series?.name].join(" "))}`;
    return work.editions >= 5 || words.every(word => text.includes(` ${word}`));
  });
  return strong.length ? strong : data.works;
}
const filterWorks = except => pool().filter(work => Object.entries(PREDICATES).every(([name, test]) => name === except || !state[name] || test(work, state[name])));
const byYear = direction => (a, b) => (a.year === null) - (b.year === null) || direction * (a.year - b.year);
const SORTS = {
  ediciones: (a, b) => b.editions - a.editions,
  nuevos: byYear(-1),
  antiguos: byYear(1),
  titulo: (a, b) => a.title.localeCompare(b.title, "es", { numeric: true })
};
const tally = (works, pick) => {
  const counts = new Map();
  for (const work of works) for (const value of pick(work)) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

function groupWorks(works) {
  const pick = {
    serie: work => work.series?.name,
    autor: work => work.authors[0],
    decada: work => work.year && String(Math.floor(work.year / 10) * 10)
  }[state.grupo];
  const groups = new Map();
  for (const work of works) {
    const name = pick(work) || "";
    groups.set(name, [...(groups.get(name) || []), work]);
  }
  const none = { serie: "Sin serie registrada", autor: "Sin autor", decada: "Sin fecha" }[state.grupo];
  const list = [...groups].map(([name, items]) => ({ name, items }));
  list.sort((a, b) => !a.name - !b.name || (state.grupo === "decada" ? (state.orden === "antiguos" ? a.name - b.name : b.name - a.name) : b.items.length - a.items.length));
  if (state.grupo === "serie") for (const group of list) if (group.name) group.items.sort((a, b) => (parseFloat(a.series.position) || 999) - (parseFloat(b.series.position) || 999));
  return list.map(({ name, items }) => ({ title: !name ? none : state.grupo === "decada" ? `${name}–${Number(name) + 9}` : name, items }));
}

function drawFilters() {
  const select = (name, label, values, text) => {
    const box = $(`f-${name}`);
    if (state[name] && !values.some(([value]) => value === state[name])) values = [...values, [state[name], 0]];
    if (box === document.activeElement && box.value === state[name] && box.options.length) return; // puede estar desplegado
    box.innerHTML = `<option value="">${label}</option>` + values.map(([value, n]) => `<option value="${esc(value)}">${esc(text(value))} (${n})</option>`).join("");
    box.value = state[name];
    box.closest("label").hidden = values.length < 2 && !state[name];
  };
  select("idioma", "Todos", tally(filterWorks("idioma"), work => work.languages), languageName);
  select("autor", "Todos", tally(filterWorks("autor"), work => work.authors).slice(0, 40), value => value);
  select("genero", "Todos", tally(filterWorks("genero"), work => work.genres), value => GENRES[value] || value);
  select("fuente", "Todos", tally(filterWorks("fuente"), work => new Set(work.links.map(link => link.source))), id => CATALOGS.find(catalog => catalog.id === id)?.name || id);
  if (document.activeElement !== $("f-afinar")) $("f-afinar").value = state.afinar;
  $("f-orden").value = state.orden;
  $("f-grupo").value = state.grupo;

  const years = pool().map(work => work.year).filter(Boolean);
  const [min, max] = [Math.min(...years), Math.max(...years)];
  $("range").hidden = !(max > min);
  if (max > min) {
    for (const [id, value] of [["f-desde", state.desde || min], ["f-hasta", state.hasta || max]]) Object.assign($(id), { min, max, value });
    paintRange();
  }

  const chips = [...(state.lista ? Object.entries(STATUS).map(([status, label]) => ["estado", status, label]) : []), ["idioma", "spa", "En español"], ["leer", "public", ACCESS.public], ["leer", "borrow", ACCESS.borrow]];
  $("quick").innerHTML = chips.map(([name, value, label]) => {
    const n = filterWorks(name).filter(work => PREDICATES[name](work, value)).length;
    return n || state[name] === value ? `<button class="chip" type="button" data-filter="${name}" data-value="${value}" aria-pressed="${state[name] === value}">${label} <b>${n}</b></button>` : "";
  }).join("");

  const active = FILTERS.filter(name => state[name]).length;
  $("filters-toggle").querySelector("span").textContent = active ? `Filtros (${active})` : "Filtros";
  $("clear").hidden = !active && !state.leer && !state.estado;
}
function paintRange() {
  const [from, to] = [$("f-desde"), $("f-hasta")];
  const at = input => 100 * (input.value - input.min) / (input.max - input.min);
  $("range-fill").style.left = `${at(from)}%`;
  $("range-fill").style.right = `${100 - at(to)}%`;
  $("range-out").textContent = `${from.value}–${to.value}`;
}

/* ---------- Tarjetas ---------- */
const blank = work => `<span class="blank" aria-hidden="true"><strong>${esc(work.title)}</strong><span>Sin portada</span></span>`;
const cover = (work, size = "M") => `<span class="cover">${blank(work)}${work.cover ? `<img src="${esc(work.cover.replace(/-M\.jpg$/, `-${size}.jpg`))}" alt="" loading="lazy" decoding="async">` : ""}${state.grupo === "serie" && work.series?.position && size === "M" ? `<span class="nth" aria-label="Número ${esc(work.series.position)}">${esc(work.series.position)}</span>` : ""}</span>`;
function card(work) {
  const status = STATUS[saved.get()[work.id]?.status];
  const facts = [work.year, work.editions > 1 && plural(work.editions, "edición", "ediciones")].filter(Boolean).join(" · ");
  return `<li><a class="work" href="${esc(urlFor({ obra: work.id }))}" data-work="${esc(work.id)}">
    ${cover(work)}
    <span class="facts"><strong>${esc(work.title)}</strong>${work.original ? `<em>${esc(work.original)}</em>` : ""}
      <span class="author">${esc(work.authors.slice(0, 2).join(", ") || "Autor sin registrar")}</span>
      ${work.series && state.grupo !== "serie" ? `<span>${esc(work.series.name)}${work.series.position ? `, n.º ${esc(work.series.position)}` : ""}</span>` : ""}
      ${facts ? `<span>${facts}</span>` : ""}${ACCESS[work.access] ? `<span class="access">${ACCESS[work.access]}</span>` : ""}${status ? `<span class="saved">${status}</span>` : ""}</span>
  </a></li>`;
}
const shelf = works => `<ul class="shelf">${works.map(card).join("")}</ul>`;

function draw() {
  const works = filterWorks();
  let html;
  if (SORTS[state.orden]) works.sort(SORTS[state.orden]);
  drawFilters();
  const loaded = pool().length;
  const aside = data.works.length - loaded;
  $("count").textContent = !loaded ? "" : works.length < loaded ? `${nf.format(works.length)} de ${plural(loaded, "libro cargado", "libros cargados")}`
    : data.hasMore ? `${plural(loaded, "libro cargado", "libros cargados")} de unos ${nf.format(data.total)}` : plural(loaded, "libro", "libros");
  if (!works.length) {
    html = loaded
      ? '<div class="empty"><strong>Ningún libro cumple estos filtros</strong><button class="btn" type="button" data-clear>Limpiar filtros</button></div>'
      : state.lista ? '<div class="empty"><strong>Todavía no guardaste libros</strong><p class="mut">Abrí un libro y marcalo como “Quiero leer”, “Leyendo” o “Leído”. Quedan en este navegador.</p></div>'
      : '<div class="empty"><strong>Ningún catálogo tiene coincidencias</strong><p class="mut">Probá solo con el título o solo con el apellido del autor.</p></div>';
  } else if (state.grupo) {
    html = groupWorks(works).map(group => `<section class="group"><h3>${esc(group.title)} <span>${plural(group.items.length, "libro", "libros")}</span></h3>${shelf(group.items)}</section>`).join("");
  } else {
    html = shelf(works.slice(0, shown));
  }
  // Las tandas que llegan de fondo no tocan lo que ya está en pantalla: ni parpadeo ni foco perdido.
  if ($("works").drawn !== html) $("works").innerHTML = $("works").drawn = html;
  const hidden = state.grupo ? 0 : works.length - shown;
  $("aside").hidden = !aside;
  $("aside").textContent = `Ver también ${plural(aside, "libro que solo lo menciona", "libros que solo lo mencionan")}`;
  $("more").hidden = hidden <= 0 && !data.hasMore;
  $("more").disabled = false;
  $("more").textContent = hidden > 0 ? `Ver más (${nf.format(hidden)})` : "Traer más libros";
  $("toolbar").hidden = $("filters").hidden = !loaded;
  $("layout").classList.toggle("solo", !loaded);
}

/* ---------- Búsqueda ---------- */
function drawNotice() {
  // Google sin clave propia falla siempre: no es una caída que haya que avisar en cada búsqueda.
  const down = data.catalogs.filter(catalog => !catalog.ok && !catalog.needsKey);
  $("notice").hidden = !down.length;
  $("notice").innerHTML = down.map(({ id, name, message }) => `${esc(name)} no está en estos resultados: ${esc(message.charAt(0).toLowerCase() + message.slice(1))}. <a href="${esc(CATALOGS.find(catalog => catalog.id === id).search(state.q))}" target="_blank" rel="noopener">Buscar allá</a>`).join("<br>");
}
async function search() {
  const { q, lista } = state;
  const ticket = ++request;
  const name = lista ? "Guardados" : q;
  document.body.dataset.view = name ? "results" : "home";
  $("main").hidden = !name;
  $("query").value = q;
  document.title = name ? `${name} · Libro Search` : "Libro Search";
  if (!name) return void closeDetail();
  $("heading").textContent = name;
  shown = STEP;
  $("sites").hidden = $("share").hidden = $("tabs").hidden = Boolean(lista);
  $("hits").hidden = true;
  drawView();
  if (!lista) { drawLinks(); drawSites(); probeSites(q); }
  data = lista ? saved.data() : cache.get(q);
  if (!data) {
    $("notice").hidden = $("more").hidden = $("aside").hidden = $("toolbar").hidden = $("filters").hidden = true;
    $("layout").classList.remove("solo");
    $("count").textContent = "Buscando en los catálogos…";
    $("works").drawn = "";
    $("works").innerHTML = `<div class="shelf skel" aria-hidden="true">${'<div class="work"><span class="cover"></span><span><i></i><i></i></span></div>'.repeat(10)}</div>`;
    try {
      const result = await fetchWorks(q, 1);
      if (result.catalogs.every(catalog => !catalog.ok)) throw new Error("Ningún catálogo respondió");
      if (ticket !== request) return;
      if (result.catalogs[0].ok) cache.set(q, result);
      data = result;
      recent.add(q);
      loadBehind(result);
    } catch {
      if (ticket !== request) return;
      $("count").textContent = "";
      $("layout").classList.add("solo");
      $("works").innerHTML = `<div class="empty"><strong>No se pudo buscar</strong><p class="mut">${navigator.onLine ? "Los catálogos no respondieron." : "No hay conexión a internet."}</p><button class="btn" type="button" data-retry>Reintentar</button></div>`;
      return;
    }
  }
  drawNotice();
  if (!lista) drawSites();
  draw();
  openFromUrl();
}
async function fetchNext(current) {
  current.next ??= fetchWorks(state.q, current.page + 1).then(next => {
    if (!next.catalogs[0].ok) throw new Error(next.catalogs[0].message);
    Object.assign(current, { page: next.page, hasMore: next.hasMore, works: mergeWorks(current.works, next.works) });
  }).finally(() => { current.next = null; });
  return current.next;
}
// Tres tandas más llegan solas, para que filtros y grupos tengan con qué trabajar.
async function loadBehind(current) {
  try {
    while (data === current && current.hasMore && current.page < 4) {
      await fetchNext(current);
      if (data === current) { draw(); drawSites(); }
    }
  } catch { /* queda el botón "Traer más libros" */ }
}
async function loadMore() {
  const visible = $("works").querySelectorAll(".work").length;
  if (!state.grupo && filterWorks().length > shown) {
    shown += STEP;
  } else {
    const current = data;
    $("more").disabled = true;
    $("more").textContent = "Trayendo más…";
    try {
      await fetchNext(current);
      if (data !== current) return;
      shown += STEP;
    } catch {
      $("more").disabled = false;
      $("more").textContent = "No se pudo. Reintentar";
      return;
    }
  }
  draw();
  $("works").querySelectorAll(".work")[visible]?.focus({ preventScroll: true });
}

/* ---------- Ficha de la obra ---------- */
const linkLabel = { public: "Leer en", borrow: "Pedir prestado en", none: "Ver ficha en" };
const catalogName = id => CATALOGS.find(catalog => catalog.id === id)?.name || id;
const readLink = ({ source, url, access }, kind = "ghost") => `<a class="btn ${kind}" href="${esc(url)}" target="_blank" rel="noopener">${linkLabel[access]} ${esc(catalogName(source))}${icon("out")}</a>`;
function drawDetail(work) {
  const rank = { public: 0, borrow: 1, none: 2 };
  const links = [...work.links].sort((a, b) => rank[a.access] - rank[b.access]);
  const first = links.filter((link, i) => links.findIndex(other => other.source === link.source) === i);
  const rest = links.filter(link => !first.includes(link));
  const data = [
    ["Primera publicación", esc(work.year)], ["Páginas", work.pages && nf.format(work.pages)],
    ["Serie", work.series && `<button class="link" type="button" data-q="${esc(work.series.name)}">${esc(work.series.name)}${work.series.position ? `, n.º ${esc(work.series.position)}` : ""}</button>`],
    ["Género", esc(work.genres.map(genre => GENRES[genre] || genre).join(", "))],
    ["Idiomas", work.languages.map(languageName).sort((a, b) => (b === "Español") - (a === "Español") || a.localeCompare(b, "es")).join(", ")]
  ].filter(([, value]) => value);
  $("detail").innerHTML = `<div class="detail">
    <button class="btn ghost detail-close" type="button" data-close aria-label="Cerrar">${icon("close")}</button>
    <div class="detail-main">${cover(work, "L")}<div>
      <h2 id="detail-title">${esc(work.title)}</h2>${work.original ? `<p class="mut">${esc(work.original)}</p>` : ""}
      <div class="people">${work.authors.map(name => `<button class="link" type="button" data-q="${esc(name)}">${esc(name)}</button>`).join("")}</div>
      <dl class="data">${data.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl>
    </div></div>
    <div class="chips" id="status" role="group" aria-label="Guardar como">${statusChips(work)}</div>
    <div class="reads">${first.map((link, i) => readLink(link, i === 0 && link.access !== "none" ? "" : "ghost")).join("")}
      ${rest.length ? `<details><summary>${plural(rest.length, "registro más", "registros más")} de esta obra</summary><div class="reads">${rest.map(link => readLink(link)).join("")}</div></details>` : ""}</div>
    <section class="editions" id="editions" aria-live="polite"></section>
  </div>`;
  if (/^OL\d+W$/.test(work.id)) drawEditions(work);
}
async function drawEditions(work) {
  const box = $("editions");
  box.innerHTML = '<h3>Ediciones</h3><p class="mut">Cargando ediciones…</p>';
  try {
    const { editions, total } = await fetchEditions(work.id);
    if (!box.isConnected) return;
    const groups = tally(editions, edition => [edition.language]).sort((a, b) => (b[0] === "spa") - (a[0] === "spa") || !a[0] - !b[0] || b[1] - a[1]);
    box.innerHTML = `<h3>${plural(total, "edición", "ediciones")}</h3>${total > editions.length ? `<p class="mut">Se muestran ${editions.length}. <a class="link" href="https://openlibrary.org/works/${work.id}" target="_blank" rel="noopener">Ver todas en Open Library</a></p>` : ""}`
      + groups.map(([language, n], i) => `<details${i === 0 ? " open" : ""}><summary><b>${language ? esc(languageName(language)) : "Idioma sin registrar"}</b> ${n}</summary><ul>${editions.filter(edition => edition.language === language).map(edition => `<li>
        <span class="cover">${edition.cover ? `<img src="${esc(edition.cover)}" alt="" loading="lazy">` : ""}</span>
        <div><a href="${esc(edition.url)}" target="_blank" rel="noopener">${esc(edition.title || work.title)}</a>
        <p class="mut">${esc([edition.publisher, edition.year, edition.pages && `${edition.pages} págs.`, edition.isbn && `ISBN ${edition.isbn}`].filter(Boolean).join(" · "))}</p>
        ${edition.archive ? `<a class="access" href="${esc(edition.archive)}" target="_blank" rel="noopener">Ver en Internet Archive</a>` : ""}</div></li>`).join("")}</ul></details>`).join("");
  } catch {
    if (box.isConnected) box.innerHTML = '<h3>Ediciones</h3><p class="mut">Open Library no devolvió las ediciones. <button class="link" type="button" data-editions>Reintentar</button></p>';
  }
}
function openFromUrl() {
  const work = state.obra && data?.works.find(item => item.id === state.obra);
  if (!work) return closeDetail();
  drawDetail(work);
  if (!$("detail").open) $("detail").showModal();
  $("detail").scrollTop = 0;
}
function closeDetail() { if ($("detail").open) $("detail").close(); }

/* ---------- Sitios: enlaces generados, consulta desde el servidor propio y estado al pie ---------- */
const ALL_LINKS = [...SITES, ...CATALOGS, ...GOOGLE];
const domain = url => new URL(url).hostname.replace(/^www\./, "");
const linkRow = (site, href, text) => `<li><a href="${esc(href)}" target="_blank" rel="noopener">
  <span class="tile"><span aria-hidden="true">${esc(site.name.slice(0, 2))}</span><img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain(site.base))}&sz=64" alt="" loading="lazy"></span>
  <span><strong>${esc(site.name)}</strong><span class="mut">${esc(text)}</span></span>${icon("out")}</a></li>`;
const drawLinks = () => { $("links").innerHTML = ALL_LINKS.map(site => linkRow(site, site.search(state.q), `Buscar “${state.q}”`)).join(""); };
function drawView() {
  const vista = state.lista ? "" : state.vista;
  $("main").dataset.vista = vista;
  for (const tab of $("tabs").children) tab.setAttribute("aria-pressed", String(tab.dataset.vista === vista));
}

const probes = new Map(); // búsqueda → { results, sources } | "error"; consulta los ocho sitios cuando la API está disponible
let canProbe = false;
async function probeSites(q) {
  canProbe = Boolean((await backend)?.sources.some(source => source.id === SITES[0].id));
  if (!canProbe) return;
  if (state.q === q && !state.lista) drawSites();
  if (!probes.has(q)) probes.set(q, await api(`search?${new URLSearchParams({ q })}`).catch(() => "error"));
  if (state.q === q && !state.lista) { drawSites(); drawHits(); }
  if (probes.get(q) === "error") probes.delete(q); // la próxima vez se reintenta
}
function drawHits() {
  const { results = [] } = probes.get(state.q) || {};
  $("hits").hidden = !results.length;
  $("hits").innerHTML = `<h3>En tus sitios <span>${plural(results.length, "enlace", "enlaces")}</span></h3><ul class="links">${results.map(item => {
    const site = SITES.find(({ id }) => id === item.sourceId);
    return linkRow({ ...site, name: item.title }, item.url, [item.source, ...(item.alsoFoundAt || []), item.format].join(" · "));
  }).join("")}</ul>`;
}
// Mismo pie que Web-scrapping: qué se pudo leer, qué no, y siempre el enlace directo.
function drawSites() {
  const { q } = state;
  const probe = probes.get(q);
  const counts = new Map(tally(data?.works || [], work => new Set(work.links.map(link => link.source))));
  const status = new Map((data?.catalogs || []).map(({ id, ok }) => [id, ok ? "empty" : "error"]));
  if (probe === "error") for (const { id } of SITES) status.set(id, "error");
  for (const row of probe?.sources || []) {
    status.set(row.sourceId, row.status);
    if (row.results.length) counts.set(row.sourceId, row.results.length);
  }
  const groups = { ok: [], empty: [], error: [], pending: [], direct: [] };
  for (const site of [...SITES, ...CATALOGS]) {
    const known = status.get(site.id);
    groups[counts.has(site.id) ? "ok" : known === "empty" ? "empty" : known ? "error" : SITES.includes(site) && !canProbe ? "direct" : "pending"].push(site);
  }
  groups.ok.sort((a, b) => counts.get(b.id) - counts.get(a.id));
  const group = (title, note, sites) => sites.length ? `<section><h3>${title} <span>${note}</span></h3><div class="chips">${sites.map(site =>
    `<a class="chip" href="${esc(site.search(q))}" target="_blank" rel="noopener">${esc(site.name)}${counts.has(site.id) ? ` <b>${nf.format(counts.get(site.id))}</b>` : ""}${icon("out")}</a>`).join("")}</div></section>` : "";
  $("sites").innerHTML = `<h2>Buscar “${esc(q)}” en cada sitio</h2>`
    + group("Con resultados", "", groups.ok)
    + group("Consultando", "", groups.pending)
    + group("Tus sitios", "Esta web no los lee sola: se abren con tu búsqueda", groups.direct)
    + group("Sin coincidencias", "Puede que el libro esté igual", groups.empty)
    + group("Sin respuesta automática", "Bloquean o fallaron: buscá a mano", groups.error)
    + group("Archivos en Google", "", GOOGLE);
}

/* ---------- Eventos ---------- */
const EMPTY = Object.fromEntries(PARAMS.map(name => [name, ""]));
function newSearch(q) {
  q = q.trim().slice(0, 120);
  if (q.length < 2) return;
  closeDetail();
  go({ ...EMPTY, q, orden: state.orden, grupo: state.grupo, vista: state.vista });
  search();
  scrollTo(0, 0);
}
function setFilter(changes) {
  go(changes, { replace: true });
  shown = STEP;
  draw();
}
const clearFilters = () => { $("f-afinar").value = ""; setFilter({ ...Object.fromEntries(FILTERS.map(name => [name, ""])), leer: "", estado: "" }); };

$("search").addEventListener("submit", event => { event.preventDefault(); $("query").blur(); newSearch($("query").value); });
$("more").addEventListener("click", loadMore);
$("filters").addEventListener("submit", event => event.preventDefault());
$("clear").addEventListener("click", clearFilters);
$("aside").addEventListener("click", () => setFilter({ tema: "1" }));
$("filters-toggle").addEventListener("click", event => event.currentTarget.setAttribute("aria-expanded", String($("filters").classList.toggle("open"))));
for (const name of ["idioma", "autor", "genero", "fuente", "orden", "grupo"]) $(`f-${name}`).addEventListener("change", event => setFilter({ [name]: event.target.value }));
let typing;
$("f-afinar").addEventListener("input", event => { clearTimeout(typing); typing = setTimeout(() => setFilter({ afinar: event.target.value.trim() }), 160); });
for (const name of ["desde", "hasta"]) {
  const input = $(`f-${name}`);
  input.addEventListener("input", () => {
    const [from, to] = [$("f-desde"), $("f-hasta")];
    if (Number(from.value) > Number(to.value)) input.value = (name === "desde" ? to : from).value;
    paintRange();
  });
  input.addEventListener("change", () => setFilter({ [name]: input.value === (name === "desde" ? input.min : input.max) ? "" : input.value }));
}
$("share").addEventListener("click", async event => {
  const label = event.currentTarget.querySelector("span");
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return void await navigator.share({ title: document.title, url: location.href });
    await navigator.clipboard.writeText(location.href);
    label.textContent = "Enlace copiado";
  } catch (error) {
    if (error.name !== "AbortError") label.textContent = "Copiá la dirección del navegador";
  }
  setTimeout(() => { label.textContent = "Compartir"; }, 2500);
});
document.addEventListener("click", event => {
  const at = selector => event.target.closest?.(selector);
  if (at("[data-q]")) return newSearch(at("[data-q]").dataset.q);
  if (at("[data-forget]")) return recent.set([]);
  if (at("[data-clear]")) return clearFilters();
  if (at("[data-retry]")) return search();
  if (at("#tabs button")) { go({ vista: at("#tabs button").dataset.vista }); return drawView(); }
  if (at("[data-editions]")) return drawEditions(data.works.find(work => work.id === state.obra));
  if (at("[data-status]")) {
    const work = data.works.find(item => item.id === state.obra);
    const { status } = at("[data-status]").dataset;
    if (!saved.toggle(work, status)) return void ($("status").innerHTML = '<p class="mut">Este navegador no deja guardar datos.</p>');
    $("status").innerHTML = statusChips(work);
    $("status").querySelector(`[data-status="${status}"]`).focus();
    drawSavedCount();
    return draw();
  }
  if (at("[data-filter]")) {
    const { filter, value } = at("[data-filter]").dataset;
    setFilter({ [filter]: state[filter] === value ? "" : value });
    return $("quick").querySelector(`[data-value="${value}"]`)?.focus();
  }
  if (at("[data-close]") || event.target === $("detail")) return closeDetail();
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (at("[data-home]") || at("[data-saved]")) {
    event.preventDefault();
    go({ ...EMPTY, lista: at("[data-saved]") ? "guardados" : "" });
    return search();
  }
  if (at("[data-work]")) {
    event.preventDefault();
    lastCard = at("[data-work]").dataset.work;
    go({ obra: lastCard }, { mark: "ficha" });
    openFromUrl();
  }
});
// La lista se rearma al cerrar la ficha, así un libro que se sacó no desaparece mientras se lo mira.
$("detail").addEventListener("close", () => { if (state.lista) { data = saved.data(); draw(); } });
// Cerrar la ficha (Escape, fondo o botón) la saca también de la dirección.
$("detail").addEventListener("close", event => {
  if (event.target.open) return; // se reabrió antes de que llegara el aviso
  if (state.obra && history.state === "ficha") history.back(); // abierta desde el listado: no deja una entrada repetida
  else if (state.obra) go({ obra: "" }, { replace: true });
  if (lastCard) document.querySelector(`[data-work="${CSS.escape(lastCard)}"]`)?.focus({ preventScroll: true });
});
// Si la portada no carga queda el título escrito que está detrás. Open Library responde 1×1 cuando no la tiene.
document.addEventListener("error", event => { if (event.target.matches?.(".cover img, .tile img")) event.target.remove(); }, true);
document.addEventListener("load", event => { if (event.target.matches?.(".cover img") && event.target.naturalWidth < 2) event.target.remove(); }, true);
addEventListener("popstate", () => {
  const { q, lista } = state;
  state = readUrl();
  if (state.q !== q || state.lista !== lista || !data) return search();
  drawView();
  draw();
  openFromUrl();
});

$("directory").innerHTML = [...SITES, ...CATALOGS].map(site => linkRow(site, site.base, domain(site.base))).join("");
$("links-count").textContent = ALL_LINKS.length;
drawRecent();
drawSavedCount();
search();
