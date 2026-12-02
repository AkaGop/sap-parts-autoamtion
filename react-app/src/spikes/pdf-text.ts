/**
 * Spike (M0.1): read a PDF with pdf.js and return its text with positions.
 * Phase 4 grows this into the real extract layer (words -> lines -> columns).
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

export interface TextItem {
  text: string;
  x: number;
  /** Distance from the top of the page (pdf.js measures from the bottom). */
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  pageNumber: number;
  items: TextItem[];
  /** Items grouped into lines (same baseline within a tolerance), read left to right. */
  lines: string[];
}

/** The part of the pdf.js API we use; injected so the same code runs in the browser and in Node tests. */
export interface PdfJsLike {
  getDocument(src: { data: Uint8Array }): { promise: Promise<PDFDocumentProxy> };
}

export async function extractPdfText(pdfjs: PdfJsLike, data: Uint8Array): Promise<PdfPage[]> {
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    const pages: PdfPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const height = page.getViewport({ scale: 1 }).height;
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const item of content.items) {
        if (!("str" in item) || item.str.trim() === "") continue;
        const [, , , , x = 0, yFromBottom = 0] = item.transform as number[];
        items.push({ text: item.str, x, y: height - yFromBottom, width: item.width, height: item.height });
      }
      pages.push({ pageNumber: n, items, lines: groupLines(items) });
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

export function groupLines(items: TextItem[], tolerance = 2): string[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (row && first && Math.abs(first.y - item.y) <= tolerance) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) =>
    row
      .sort((a, b) => a.x - b.x)
      .map((i) => i.text.trim())
      .join(" ")
      .replace(/\s+/g, " "),
  );
}
