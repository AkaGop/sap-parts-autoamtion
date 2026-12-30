/** M12.8 Input files: limits against files that would freeze the browser, and text that Excel must not calculate. */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { MAX_UNPACKED, loadExcel, normalizeXlsx } from "../../src/services/excel-read";
import { writeExport } from "../../src/services/export-service";
import { MAX_PAGES } from "../../src/services/pdf-reader";
import { readQuoteFile } from "../../src/services/quote-service";

const today = new Date("2026-12-23T00:00:00Z");

describe("limits", () => {
  it("a PDF with too many pages is refused with the reason, and the document is closed", async () => {
    let closed = false;
    const pdfjs = {
      getDocument: () => ({
        promise: Promise.resolve({ numPages: MAX_PAGES + 1 } as never),
        destroy: async () => {
          closed = true;
        },
      }),
    };
    await expect(
      readQuoteFile({ name: "catalogue.pdf", bytes: new Uint8Array([1]) }, { pdfjs, today }),
    ).rejects.toThrow(/201 pages - max\. 200/);
    expect(closed).toBe(true);
  });

  it("an Excel that unpacks to more than the limit is refused before it is read", async () => {
    const zip = new JSZip();
    zip.file("xl/worksheets/sheet1.xml", "<x/>");
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    // the size a zip says its file has (central directory, 24 bytes after its signature)
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < bytes.length - 4; i++)
      if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, MAX_UNPACKED + 1, true);
    await expect(normalizeXlsx(bytes)).rejects.toThrow(/too large when it is unpacked/);
  });
});

it("text that starts like a formula stays text in every Excel of the app", async () => {
  const bad = ["=1+1", "+SUM(A1)", "-2+3", "@cmd", '=HYPERLINK("http://x","y")'];
  const bytes = await writeExport({
    kind: "xlsx",
    sheets: [{ name: "S", header: ["a"], rows: bad.map((b) => [b]), widths: [10] }],
  } as never);
  const ws = (await loadExcel(bytes)).getWorksheet("S")!;
  bad.forEach((b, i) => {
    const cell = ws.getCell(i + 2, 1);
    expect(cell.value).toBe(b);
    expect(cell.formula).toBeFalsy();
  });
});
