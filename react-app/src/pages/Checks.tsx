import { useState } from "react";
import { t } from "../i18n/t";
import { buildStyledWorkbook } from "../spikes/excel-styled";
import type { PdfPage } from "../spikes/pdf-text";
import { PageHead, Panel } from "../ui/kit";

type PdfState =
  | { status: "idle" }
  | { status: "ok"; file: string; pages: PdfPage[] }
  | { status: "error"; message: string };

/** M0.1 technical checks (pdf.js + exceljs), kept reachable at #/checks. */
export function Checks() {
  const [pdf, setPdf] = useState<PdfState>({ status: "idle" });
  const [excelBytes, setExcelBytes] = useState<number | null>(null);

  async function onPdf(file: File | undefined) {
    if (!file) return;
    try {
      const { readPdfInBrowser } = await import("../spikes/pdf-browser");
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
    setExcelBytes(buf.byteLength);
  }

  const lines = pdf.status === "ok" ? pdf.pages.flatMap((p) => p.lines) : [];

  return (
    <>
      <PageHead title={t("page.checks.title")} sub={t("page.checks.sub")} />
      <Panel title={t("checks.pdf.title")} icon="inbox">
        <label className="btn-primary">
          {t("checks.pdf.choose")}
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
            <p data-testid="pdf-result">
              {t("checks.pdf.result", { file: pdf.file, pages: pdf.pages.length, lines: lines.length })}
            </p>
            <pre className="mono checks-pre" data-testid="pdf-lines">
              {lines.join("\n")}
            </pre>
          </>
        )}
        {pdf.status === "error" && <p role="alert">{t("checks.pdf.error", { message: pdf.message })}</p>}
      </Panel>
      <Panel title={t("checks.excel.title")} icon="download">
        <button type="button" className="btn-primary" onClick={() => void onExcel()}>
          {t("checks.excel.button")}
        </button>
        {excelBytes !== null && (
          <p data-testid="excel-result">{t("checks.excel.result", { bytes: excelBytes.toLocaleString() })}</p>
        )}
      </Panel>
    </>
  );
}
