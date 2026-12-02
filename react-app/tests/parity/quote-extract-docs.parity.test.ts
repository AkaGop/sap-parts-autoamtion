/** M4.2 / M4.3: the TypeScript quote readers give exactly the Python quote_extractor result (today frozen). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { extractFromPages, extractFromText } from "../../src/domain/quotes/extract";
import { readGeneric } from "../../src/domain/quotes/generic";
import type { Word } from "../../src/domain/quotes/pdf-words";
import { readPdf, type PdfJsLike } from "../../src/services/pdf-reader";
import fixture from "../fixtures/python/quote_extract.json";
import golden from "../../../samples/quotes/Stepan offer 16621-1.python.json";

const TODAY = new Date(`${fixture.today}T12:00:00Z`);
const opts = { today: TODAY, generic: readGeneric };

describe("Stepan PDF (golden)", () => {
  it("equals the Python result and the golden file in samples/quotes", async () => {
    const pages = await readPdf(
      pdfjs as unknown as PdfJsLike,
      new Uint8Array(readFileSync(resolve(import.meta.dirname, "../fixtures/stepan-16621-1.pdf"))),
    );
    const doc = extractFromPages("Stepan offer 16621-1.pdf", pages, opts);
    const py = fixture.cases.find((c) => c.name === "stepan-pdf")!.result;
    expect(doc).toEqual(py);
    expect(doc).toEqual(golden.result);
  });
});

describe("text / word cases", () => {
  const cases = fixture.cases.filter((c) => c.kind === "text");
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    const doc = extractFromText(c.file, { text: c.text!, words: c.words as unknown as Word[][] }, opts);
    expect(doc).toEqual(c.result);
  });
});
