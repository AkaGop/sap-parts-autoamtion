import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractPdfText, groupLines, type PdfJsLike } from "../../src/spikes/pdf-text";

const stepan = new Uint8Array(readFileSync(resolve(import.meta.dirname, "../fixtures/stepan-16621-1.pdf")));

describe("pdf.js spike - Stepan offer 16621-1", () => {
  it("reads one page with the offer header and the item line", async () => {
    const pages = await extractPdfText(pdfjs as unknown as PdfJsLike, stepan.slice());
    expect(pages).toHaveLength(1);
    const lines = pages[0]!.lines;
    expect(lines).toContain("Offer 16621-1");
    expect(lines.some((l) => /^Item Art\.No\. Description Quantity EUR Amount$/.test(l))).toBe(true);
    expect(lines.some((l) => l.startsWith("1 10018994 Edelstahl-Einschraubwinkel 360°"))).toBe(true);
    expect(lines).toContain("KQG2L12-02S");
  });

  it("gives every text item a position on the page", async () => {
    const [page] = await extractPdfText(pdfjs as unknown as PdfJsLike, stepan.slice());
    const offer = page!.items.find((i) => i.text.includes("16621-1"));
    expect(offer).toBeDefined();
    expect(offer!.x).toBeGreaterThan(0);
    expect(offer!.y).toBeGreaterThan(0);
  });
});

describe("groupLines", () => {
  it("joins items on the same baseline left to right and splits different baselines", () => {
    const lines = groupLines([
      { text: "world", x: 50, y: 10.5, width: 20, height: 8 },
      { text: "hello", x: 10, y: 10, width: 20, height: 8 },
      { text: "next", x: 10, y: 30, width: 20, height: 8 },
    ]);
    expect(lines).toEqual(["hello world", "next"]);
  });

  it("returns no lines for no items", () => {
    expect(groupLines([])).toEqual([]);
  });
});
