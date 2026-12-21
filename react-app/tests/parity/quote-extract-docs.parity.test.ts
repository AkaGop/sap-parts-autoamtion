/** M4.2 / M4.3: the TypeScript quote readers give exactly the Python quote_extractor result (today frozen). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { extractFromPages, extractFromText } from "../../src/domain/quotes/extract";
import { readGeneric } from "../../src/domain/quotes/generic";
import type { Word } from "../../src/domain/quotes/pdf-words";
import { isSpareList, parseSpareList } from "../../src/domain/quotes/spare-list";
import { readWorkbook } from "../../src/services/excel-read";
import { readPdf, type PdfJsLike } from "../../src/services/pdf-reader";
import fixture from "../fixtures/python/quote_extract.json";
import golden from "../../../samples/quotes/Stepan offer 16621-1.python.json";

const TODAY = new Date(`${fixture.today}T12:00:00Z`);
const opts = { today: TODAY, generic: readGeneric };

describe("Stepan PDF (golden)", () => {
  it("equals the Python result and the golden file in samples/quotes", async () => {
    const pages = await readPdf(
      pdfjs as unknown as PdfJsLike,
      new Uint8Array(
        readFileSync(resolve(import.meta.dirname, "../../../samples/quotes/Stepan offer 16621-1.pdf")),
      ),
    );
    const doc = extractFromPages("Stepan offer 16621-1.pdf", pages, opts);
    const py = fixture.cases.find((c) => c.name === "stepan-pdf")!.result;
    expect(doc).toEqual(py);
    expect(doc).toEqual(golden.result);
  });
});

const SAMPLES = resolve(import.meta.dirname, "../../../samples/quotes");
describe("sample PDFs read by pdf.js = Python with pdfplumber", () => {
  const pdfs = fixture.cases.filter((c) => c.kind === "pdf" && c.name !== "stepan-pdf");
  it.each(pdfs.map((c) => [c.name, c] as const))("%s", async (_n, c) => {
    const pages = await readPdf(
      pdfjs as unknown as PdfJsLike,
      new Uint8Array(readFileSync(resolve(SAMPLES, c.file))),
    );
    const doc = extractFromPages(c.file.split("/").pop()!, pages, opts);
    expect(doc).toEqual(c.result);
  });
});

describe("AT&S spare part list (Excel) = Python", () => {
  const spl = fixture.cases.filter((c) => c.kind === "spl");
  it.each(spl.map((c) => [c.name, c] as const))("%s", async (_n, c) => {
    const wb = await readWorkbook(new Uint8Array(readFileSync(resolve(SAMPLES, c.file))));
    expect(isSpareList(wb)).toBe(true);
    expect(parseSpareList(c.file.split("/").pop()!, wb, TODAY)).toEqual(c.result);
  });
});

describe("text / word cases", () => {
  const cases = fixture.cases.filter((c) => c.kind === "text");
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    const doc = extractFromText(c.file, { text: c.text!, words: c.words as unknown as Word[][] }, opts);
    expect(doc).toEqual(c.result);
  });
});
