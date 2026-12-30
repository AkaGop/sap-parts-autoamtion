/** pdf.js for the browser: the worker file is copied next to the app by webpack (no CDN, works in Power Apps). */
import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("assets/pdf.worker.min.mjs", document.baseURI).toString();
export { pdfjs };
