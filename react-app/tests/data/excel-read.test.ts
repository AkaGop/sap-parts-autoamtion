/**
 * Excel files with drop-down rules over whole columns (AT&S spare part list SPL-DPM, 2026-12-22): exceljs worked
 * through a million cells per such column and never finished. The rules are taken out before reading.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { readWorkbook } from "../../src/services/excel-read";
import { readQuoteFile } from "../../src/services/quote-service";

const SAMPLE = resolve(
  import.meta.dirname,
  "../../../samples/quotes/synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx",
);

/** The sample with a drop-down over O101:W1048576 and X6:X1048576 on every sheet, as in the real list. */
async function withWholeColumnRules(): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(readFileSync(SAMPLE));
  const rules =
    '<dataValidations count="2">' +
    '<dataValidation type="list" allowBlank="1" sqref="O101:W1048576"><formula1>"X"</formula1></dataValidation>' +
    '<dataValidation type="list" allowBlank="1" sqref="X6:X1048576"><formula1>"Y,N"</formula1></dataValidation>' +
    "</dataValidations>";
  for (const name of Object.keys(zip.files).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f))) {
    const xml = await zip.file(name)!.async("string");
    // dataValidations stand after the cells (and after conditional formats), before the page settings
    const ruled = xml.replace(/(<\/sheetData>(?:<mergeCells[\s\S]*?<\/mergeCells>)?)/, `$1${rules}`);
    expect(ruled).toContain("X6:X1048576");
    zip.file(name, ruled);
  }
  return zip.generateAsync({ type: "uint8array" });
}

describe("reading an Excel with drop-downs over whole columns", () => {
  it("is quick and gives the same values and lines as without them", async () => {
    const plain = new Uint8Array(readFileSync(SAMPLE));
    const ruled = await withWholeColumnRules();
    const t0 = Date.now();
    expect(await readWorkbook(ruled)).toEqual(await readWorkbook(plain));
    const deps = { pdfjs: null as never, today: new Date("2026-12-22T00:00:00Z") };
    const name = "AT&S spare part list.xlsx";
    const a = await readQuoteFile({ name, bytes: ruled }, deps);
    const b = await readQuoteFile({ name, bytes: plain }, deps);
    expect(a.quotes.map((q) => q.doc)).toEqual(b.quotes.map((q) => q.doc));
    expect(Date.now() - t0).toBeLessThan(10_000);
  }, 60_000);
});
