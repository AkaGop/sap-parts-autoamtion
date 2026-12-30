/** Shows one PDF page (pdf.js canvas) with the selected line's row highlighted (M4.4). */
import { errorText } from "../../ui/errors";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { t } from "../../i18n/t";
import type { SourceArea } from "../../services/quote-service";
import { Icon } from "../../ui/Icon";

const PAD = 3;

export function PdfView({ bytes, area }: { bytes: Uint8Array; area: SourceArea | null }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(0);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let task: { promise: Promise<PDFDocumentProxy>; destroy(): Promise<void> } | null = null;
    void import("../../services/pdfjs-browser")
      .then(({ pdfjs }) => {
        if (!live) return null;
        task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 });
        return task.promise;
      })
      .then((d) => live && d && setDoc(d))
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
      void task?.destroy();
    };
  }, [bytes]);

  useEffect(() => {
    if (area) setPage(area.page);
  }, [area]);

  useEffect(() => {
    if (!doc || !canvas.current || !box.current) return;
    let task: { cancel(): void; promise: Promise<void> } | null = null;
    let live = true;
    const draw = (p: PDFPageProxy) => {
      if (!live || !canvas.current || !box.current) return;
      const base = p.getViewport({ scale: 1 });
      const s = Math.max(0.5, Math.min(2, (box.current.clientWidth || 600) / base.width));
      const vp = p.getViewport({ scale: s });
      const ratio = window.devicePixelRatio || 1;
      const c = canvas.current;
      c.width = Math.floor(vp.width * ratio);
      c.height = Math.floor(vp.height * ratio);
      c.style.width = `${Math.floor(vp.width)}px`;
      c.style.height = `${Math.floor(vp.height)}px`;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      task = p.render({ canvasContext: ctx, viewport: vp, canvas: c });
      task.promise.then(
        () => live && setScale(s),
        () => undefined, // cancelled: another page was chosen
      );
    };
    doc
      .getPage(Math.min(page, doc.numPages))
      .then(draw)
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page]);

  if (error) return <p className="form-error">{t("quotes.pdfError", { message: error })}</p>;
  const pages = doc?.numPages ?? 0;
  const show = area && area.page === page && scale > 0;
  return (
    <div className="pdf-view">
      {pages > 1 ? (
        <div className="pdf-pager">
          <button
            type="button"
            className="btn-icon"
            aria-label={t("quotes.prevPage")}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <Icon name="chevron_left" size={14} />
          </button>
          <span>{t("quotes.pageOf", { page, pages })}</span>
          <button
            type="button"
            className="btn-icon"
            aria-label={t("quotes.nextPage")}
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            <Icon name="chevron_right" size={14} />
          </button>
        </div>
      ) : null}
      <div ref={box} className="pdf-page" data-testid="pdf-page" data-rendered={scale > 0 ? "yes" : "no"}>
        <canvas ref={canvas} aria-label={t("quotes.pdfPage", { page })} role="img" />
        {show ? (
          <div
            className="pdf-highlight"
            data-testid="pdf-highlight"
            style={{
              left: area.x0 * scale - PAD,
              top: area.top * scale - PAD,
              width: (area.x1 - area.x0) * scale + 2 * PAD,
              height: (area.bottom - area.top) * scale + 2 * PAD,
            }}
          />
        ) : null}
      </div>
      {!doc ? <p className="hint">{t("common.loading")}</p> : null}
    </div>
  );
}
