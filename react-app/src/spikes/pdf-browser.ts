import * as pdfjs from "pdfjs-dist";
import { extractPdfText, type PdfPage } from "./pdf-text";

// The worker file is copied next to the app by webpack (no CDN, works inside Power Apps hosting).
pdfjs.GlobalWorkerOptions.workerSrc = new URL("assets/pdf.worker.min.mjs", document.baseURI).toString();

export function readPdfInBrowser(file: File): Promise<PdfPage[]> {
  return file.arrayBuffer().then((buf) => extractPdfText(pdfjs, new Uint8Array(buf)));
}
