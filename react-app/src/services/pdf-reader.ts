/** Reads a PDF with pdf.js into pdfplumber-like pages (M4.1). The pdf.js module is injected (browser / Node). */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageText, type PageText, type RawItem } from "../domain/quotes/pdf-words";

export interface PdfJsLike {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; verbosity?: number }): {
    promise: Promise<PDFDocumentProxy>;
    /** Ends the document and its worker. */
    destroy(): Promise<void>;
  };
}

/** A quote has a few pages; a catalogue would keep the browser busy for minutes. */
export const MAX_PAGES = 200;
export class TooManyPages extends Error {
  constructor(readonly pages: number) {
    super(`The PDF has ${pages} pages - max. ${MAX_PAGES}. Save only the pages of the quote as a PDF.`);
    this.name = "TooManyPages";
  }
}

export async function readPdf(pdfjs: PdfJsLike, data: Uint8Array): Promise<PageText[]> {
  const task = pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new TooManyPages(doc.numPages);
    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: RawItem[] = [];
      for (const it of content.items) {
        if (!("str" in it) || !it.str) continue;
        const t = it.transform as number[];
        items.push({
          str: it.str,
          x: t[4] ?? 0,
          y: t[5] ?? 0,
          width: it.width,
          size: Math.hypot(t[2] ?? 0, t[3] ?? 0) || it.height,
        });
      }
      pages.push(pageText(n, vp.width, vp.height, items));
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
