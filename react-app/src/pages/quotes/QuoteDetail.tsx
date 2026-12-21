/**
 * One quote (M4.4): header, document checks (QuoteInfo), the parts read from it with their checks
 * (QuoteLinesPanel) and the file with the part highlighted (PdfView).
 */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { quoteStage } from "../../domain/quote-stage";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import {
  archiveQuote,
  type CreatedFromQuote,
  deleteQuote,
  isArchived,
  quoteFile,
  quoteLines,
  restoreQuote,
  type Quote,
  type QuoteLineRec,
  type SourceArea,
} from "../../services/quote-service";
import { getSetting } from "../../services/settings-service";
import { hrefFor } from "../../shell/routes";
import { useConfirm } from "../../ui/Confirm";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed } from "../../ui/useLoad";
import { writeNav } from "../parts/part-format";
import { StageChips } from "../parts/QuoteBoard";
import { PdfView } from "./PdfView";
import { quoteTitle } from "./quote-format";
import { QuoteInfo } from "./QuoteInfo";
import { QuoteLinesPanel } from "./QuoteLinesPanel";

type Part = RecordOf<"parts">;

/** The quote with its lines, its file and the parts made from it. */
function useQuote(id: string) {
  const { ds } = useApp();
  /** undefined = still reading, null = there is no such quote */
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined);
  const [lines, setLines] = useState<QuoteLineRec[]>([]);
  /** by id (decision 74: the internal id is not shown) */
  const [parts, setParts] = useState<ReadonlyMap<string, Part>>(new Map());
  /** undefined = still reading, null = the quote has no file any more */
  const [file, setFile] = useState<{ name: string; mime: string; bytes: Uint8Array } | null | undefined>();
  /** setting "After the PDF": the ticked lines go to the table on Parts, or into an Excel */
  const [inApp, setInApp] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    // the parts only label the "Part" links: if they cannot be read, the links say "Open"
    ds.repo("parts")
      .all({ quote_id: id })
      .then((ps) => live && setParts(new Map(ps.map((p) => [p.id, p]))))
      .catch(() => undefined);
    Promise.all([ds.repo("quotes").get(id), quoteLines(ds, id), getSetting<string>(ds, "workflow.fillIn")])
      .then(async ([q, ls, fillIn]) => {
        if (!live) return;
        setInApp(fillIn !== "EXCEL");
        setQuote(q);
        setLines(ls);
        const f = q?.content ? await quoteFile(ds, id) : null;
        if (live) setFile(f ?? null);
      })
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [ds, id, round]);
  // the way through the parts of this quote on the part page (Part 3 of 9, Save and next)
  useEffect(() => {
    const own = lines.flatMap((l) => (l.part_id ? (parts.get(l.part_id) ?? []) : []));
    if (own.length) writeNav(own.map((p) => ({ id: p.id, s: p.status })));
  }, [lines, parts]);
  const retry = () => {
    setError(null);
    setRound((n) => n + 1);
  };
  /** Parts were made from lines of the quote. */
  const addParts = async (r: CreatedFromQuote) => {
    setParts((m) => new Map([...m, ...r.created.map((c) => [c.part.id, c.part] as const)]));
    setLines(await quoteLines(ds, id));
  };
  return { quote, setQuote, lines, parts, file, inApp, error, retry, addParts };
}

export function QuoteDetail({ id }: { id: string }) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { quote, setQuote, lines, parts, file, inApp, error, retry, addParts } = useQuote(id);
  const [busy, setBusy] = useState(false);
  /** the line shown in the file; the first one until another is clicked */
  const [clicked, setClicked] = useState<string | null>(null);
  const selected = lines.find((l) => l.id === clicked) ?? lines[0] ?? null;

  const setArchive = async (q: Quote, on: boolean) => {
    const open = quoteStage([...parts.values()]);
    if (on && open.parts && !open.done) {
      const left = open.parts - open.created.length - open.duplicate.length;
      const msg = t("quotes.archiveOpen", { count: left });
      if (!(await confirm({ message: msg, action: t("quotes.archive") }))) return;
    }
    setBusy(true);
    try {
      const user = access.email || "local";
      const saved = on ? await archiveQuote(ds, q, { can, user }) : await restoreQuote(ds, q, { can, user });
      setQuote(saved);
      toast("success", t(on ? "quotes.archived" : "quotes.restored", { name: quoteTitle(q) }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (q: Quote) => {
    const name = quoteTitle(q);
    const message = t("quotes.deleteConfirm", { name });
    if (!(await confirm({ message, action: t("common.delete"), danger: true }))) return;
    try {
      await deleteQuote(ds, q, can);
      toast("success", t("quotes.deleted", { name }));
      window.location.hash = hrefFor("quotes");
    } catch (e) {
      toast("error", errorText(e));
    }
  };

  const back = (
    <a className="btn btn-sm" href={hrefFor("quotes")}>
      <Icon name="chevron_left" size={14} />
      {t("quotes.back")}
    </a>
  );
  if (error)
    return (
      <>
        {back}
        <LoadFailed error={error} retry={retry} />
      </>
    );
  if (quote === undefined) return <p className="hint">{t("common.loading")}</p>;
  if (quote === null)
    return (
      <>
        <PageHead title={t("nav.quotes")}>{back}</PageHead>
        <Empty icon="search" title={t("quotes.notFound")} />
      </>
    );
  const isPdf = quote.kind === "pdf";
  const archived = isArchived(quote);

  return (
    <>
      <PageHead
        title={quoteTitle(quote)}
        sub={
          <>
            {quote.file_name}
            <div className="quote-stage-line" data-testid="quote-stage">
              {archived ? (
                <span className="chip neutral">{t("quotes.show.archived")}</span>
              ) : (
                <StageChips stage={quoteStage([...parts.values()])} />
              )}
            </div>
          </>
        }
      >
        {back}
        {file ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => downloadBlob(new Blob([file.bytes as BlobPart], { type: file.mime }), file.name)}
          >
            <Icon name="download" size={14} />
            {t("quotes.download")}
          </button>
        ) : null}
        {can("quotes.upload") ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => void setArchive(quote, !archived)}
          >
            <Icon name={archived ? "restore" : "archive"} size={14} />
            {t(archived ? "quotes.restore" : "quotes.archive")}
          </button>
        ) : null}
        {can("quotes.upload") ? (
          <button type="button" className="btn btn-sm" onClick={() => void remove(quote)}>
            <Icon name="trash" size={14} />
            {t("common.delete")}
          </button>
        ) : null}
      </PageHead>
      <QuoteInfo quote={quote} />
      <div className={isPdf ? "quote-review" : undefined}>
        <QuoteLinesPanel
          quote={quote}
          lines={lines}
          parts={parts}
          inApp={inApp}
          sel={selected?.id ?? null}
          onSel={setClicked}
          onCreated={(r) => void addParts(r)}
        />
        {isPdf ? (
          <Panel title={t("quotes.fileTitle")} icon="folder">
            {file ? (
              <PdfView bytes={file.bytes} area={(selected?.source_area as SourceArea | null) ?? null} />
            ) : (
              <p className="hint">{t(file === null ? "quotes.noFile" : "common.loading")}</p>
            )}
            {selected && !selected.source_area ? <p className="hint">{t("quotes.notLocated")}</p> : null}
          </Panel>
        ) : null}
      </div>
    </>
  );
}
