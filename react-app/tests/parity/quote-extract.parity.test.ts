/** M4.1 extract layer: pdf.js words / lines vs pdfplumber, and the Python column / number helpers. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";
import { assign, header, rows, type Col } from "../../src/domain/quotes/columns";
import { deliveryToDays, isNum, normDate, num, numAuto, unitCode } from "../../src/domain/quotes/normalise";
import type { Word } from "../../src/domain/quotes/pdf-words";
import { readPdf, type PdfJsLike } from "../../src/services/pdf-reader";
import helpers from "../fixtures/python/quote_helpers.json";
import plumber from "../fixtures/python/stepan_pdfplumber.json";

const stepan = () =>
  new Uint8Array(
    readFileSync(resolve(import.meta.dirname, "../../../samples/quotes/Stepan offer 16621-1.pdf")),
  );
const gold = plumber.pages[0]!;

describe("pdf.js extract vs pdfplumber (Stepan offer)", () => {
  it("same page size and the same text lines (pdf.js adds a space in 1 of 38 lines)", async () => {
    const [p] = await readPdf(pdfjs as unknown as PdfJsLike, stepan());
    expect([p!.width, p!.height]).toEqual([gold.width, gold.height]);
    expect(p!.lines).toHaveLength(gold.lines.length);
    const differ = p!.lines.filter((l, i) => l !== gold.lines[i]);
    expect(differ).toEqual(["Dear Mr. Gopal, Page 1of 1"]);
    p!.lines.forEach((l, i) => expect(l.replace(/\s/g, "")).toBe(gold.lines[i]!.replace(/\s/g, "")));
  });

  it("words at the same place: table words within 2 pt, every word within 6 pt", async () => {
    const [p] = await readPdf(pdfjs as unknown as PdfJsLike, stepan());
    const errs: number[] = [];
    let missing = 0;
    for (const w of gold.words) {
      const m = p!.words.find(
        (x) => x.text === w.text && Math.abs(x.top - w.top) < 3 && Math.abs(x.x0 - w.x0) < 20,
      );
      if (!m) {
        missing++;
        continue;
      }
      errs.push(Math.max(Math.abs(m.x0 - w.x0), Math.abs(m.x1 - w.x1), Math.abs(m.top - w.top)));
    }
    expect(missing).toBe(2); // 'Mr.Gopal,' and 'Page1of1' (see above)
    expect(Math.max(...errs)).toBeLessThan(6);
    errs.sort((a, b) => a - b);
    expect(errs[Math.floor(errs.length / 2)]).toBeLessThan(0.5);
    const table = rows(p!.words).find((r) => r[0]!.text === "1" && r[1]?.text === "10018994")!;
    const goldTable = rows(gold.words as Word[]).find(
      (r) => r[0]!.text === "1" && r[1]?.text === "10018994",
    )!;
    expect(table.map((w) => w.text)).toEqual(goldTable.map((w) => w.text));
    table.forEach((w, i) => expect(Math.abs(w.x1 - goldTable[i]!.x1)).toBeLessThan(2));
  });

  it("a PDF without text gives no words", async () => {
    // smallest valid PDF with an empty page
    const pdf =
      "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj " +
      "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
    const pages = await readPdf(pdfjs as unknown as PdfJsLike, new TextEncoder().encode(pdf));
    expect(pages).toHaveLength(1);
    expect(pages[0]!.words).toEqual([]);
  });
});

describe("Python quote helpers parity", () => {
  it.each([
    ["num de", (s: string) => num(s), helpers.num_de],
    ["num en", (s: string) => num(s, "en"), helpers.num_en],
    ["num_auto", numAuto, helpers.num_auto],
    ["is_num", isNum, helpers.is_num],
    ["delivery_to_days", deliveryToDays, helpers.delivery],
    ["unit", unitCode, helpers.unit],
    ["norm_date", normDate, helpers.norm_date],
  ] as const)("%s", (_n, fn, cases) => {
    for (const [s, v] of Object.entries(cases))
      expect([s, (fn as (x: string) => unknown)(s)]).toEqual([s, v]);
  });

  it("rows, header and column assignment on the Stepan words", () => {
    const r = rows(gold.words as Word[]);
    expect(r.map((x) => x.map((w) => w.text))).toEqual(helpers.rows);
    const hs = r.map(header).filter(Boolean) as Col[][];
    expect(hs).toEqual(helpers.headers.map((h) => h.cols));
    const cols = hs[0]!;
    expect(r.map((x) => ({ row: x.map((w) => w.text), a: assign(x, cols) }))).toEqual(helpers.assigned);
  });

  it("header rules on synthetic rows (DE / EN, 'Unit price', discount, no price column)", () => {
    for (const s of helpers.synthetic) {
      const ws = s.row.map(([t, x]) => ({
        text: String(t),
        x0: Number(x),
        x1: Number(x) + 6 * String(t).length,
        top: 100,
        bottom: 110,
      }));
      expect(header(ws)).toEqual(s.cols);
    }
  });
});
