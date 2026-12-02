import { useState } from "react";
import type { PdfPage } from "./spikes/pdf-text";
import { buildStyledWorkbook } from "./spikes/excel-styled";

type PdfState =
  | { status: "idle" }
  | { status: "ok"; file: string; pages: PdfPage[] }
  | { status: "error"; message: string };

export function App() {
  const [pdf, setPdf] = useState<PdfState>({ status: "idle" });
  const [excelStatus, setExcelStatus] = useState("");

  async function onPdf(file: File | undefined) {
    if (!file) return;
    try {
      const { readPdfInBrowser } = await import("./spikes/pdf-browser");
      setPdf({ status: "ok", file: file.name, pages: await readPdfInBrowser(file) });
    } catch (e) {
      setPdf({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  async function onExcel() {
    const buf = await buildStyledWorkbook();
    const url = URL.createObjectURL(
      new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "spike-styled.xlsx";
    a.click();
    URL.revokeObjectURL(url);
    setExcelStatus(`Excel file created (${buf.byteLength.toLocaleString()} bytes)`);
  }

  const lines = pdf.status === "ok" ? pdf.pages.flatMap((p) => p.lines) : [];

  return (
    <main className="app">
      <h1>SAP Parts Automation</h1>
      <p className="muted">Milestone M0.1 - skeleton and technical checks</p>

      <section className="panel" aria-labelledby="pdf-h">
        <h2 id="pdf-h">Check 1: read a supplier PDF in the browser (pdf.js)</h2>
        <label className="file-label">
          Choose PDF…
          <input
            type="file"
            accept="application/pdf"
            hidden
            data-testid="pdf-input"
            onChange={(e) => void onPdf(e.target.files?.[0])}
          />
        </label>
        {pdf.status === "ok" && (
          <>
            <p className="ok" data-testid="pdf-result">
              {pdf.file}: {pdf.pages.length} page(s), {lines.length} lines read
            </p>
            <pre data-testid="pdf-lines">{lines.join("\n")}</pre>
          </>
        )}
        {pdf.status === "error" && <p className="err">Could not read the PDF: {pdf.message}</p>}
      </section>

      <section className="panel" aria-labelledby="xl-h">
        <h2 id="xl-h">Check 2: write a styled Excel file (exceljs)</h2>
        <button type="button" onClick={() => void onExcel()}>
          Download test Excel
        </button>
        {excelStatus && (
          <p className="ok" data-testid="excel-result">
            {excelStatus}
          </p>
        )}
      </section>
    </main>
  );
}
