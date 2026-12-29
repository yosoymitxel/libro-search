import { test, expect } from "@playwright/test";

const books = [
  "Bart Ehrman, El problema de Dios",
  "C.S. Lewis, Mero cristianismo",
  "Blaise Pascal, Pensamientos",
  "Bart Ehrman, Cómo Jesús se convirtió en Dios",
  "Jonathan Haidt, La mente de los justos",
  "Thomas Sowell, Conflicto de visiones",
  "George Lakoff, No pienses en un elefante",
  "Galeano, Las venas abiertas de América Latina",
  "Mendoza, Montaner y Vargas Llosa, Manual del perfecto idiota latinoamericano",
  "Marx y Engels, Manifiesto comunista",
  "Hayek, Camino de servidumbre",
  "John Stuart Mill, Sobre la libertad",
  "Michael Sandel, Justicia",
  "Ezra Klein, Por qué estamos polarizados"
];

test("la API informa el estado real de los ocho sitios para los 14 libros", async ({ request }) => {
  const sourcesResponse = await request.get("/api/sources");
  expect(sourcesResponse.ok()).toBeTruthy();
  const sourceData = await sourcesResponse.json();
  expect(sourceData.sources).toHaveLength(11);
  const docer = sourceData.sources.find(source => source.id === "docer");
  expect(docer).toBeTruthy();
  expect(docer.base).toBe("https://docer.ar");
  expect(sourceData.sources[1].id).toBe("z-library");
  expect(sourceData.sources[1].base).toBe("https://z-lib.vc");
  expect(sourceData.sources[2].id).toBe("mundo-epub");
  expect(sourceData.sources[2].base).toBe("https://mundoepub.net");
  expect(sourceData.sources.slice(8).map(source => source.id)).toEqual(["open-library", "internet-archive", "google-books"]);

  const matrix = [];
  for (let start = 0; start < books.length; start += 5) {
    const batch = books.slice(start, start + 5);
    const rows = await Promise.all(batch.map(async book => {
      const response = await request.get("/api/search", { params: { q: book }, timeout: 35_000 });
      expect(response.ok(), `API request failed for: ${book}`).toBeTruthy();
      const data = await response.json();
      expect(data.sources).toHaveLength(8);
      const valid = data.results.filter(item => item.title && /^https?:\/\//.test(item.url));
      return {
        book,
        candidateCount: valid.length,
        candidates: valid.slice(0, 5).map(item => ({ title: item.title, source: item.source, url: item.url })),
        sourceStatuses: data.sources.map(source => ({ source: source.source, status: source.status, message: source.message, results: source.results.length }))
      };
    }));
    matrix.push(...rows);
    for (const row of rows) console.log("PLAYWRIGHT BOOK RESULT:", JSON.stringify(row));
  }
  console.log("PLAYWRIGHT FINAL MATRIX:", JSON.stringify({
    booksChecked: matrix.length,
    sourcesChecked: sourceData.sources.length,
    booksWithCandidates: matrix.filter(row => row.candidateCount > 0).length,
    totalCandidates: matrix.reduce((sum, row) => sum + row.candidateCount, 0),
    matrix
  }));
});
