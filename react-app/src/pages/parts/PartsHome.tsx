/**
 * Parts (M9.8, decision 92): the one way of working. Three steps at the top; below them the table to fill (or the filled
 * Excel while it is checked), then what was saved, and one line per quote in work. Parts are opened from their quote.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import { useSaveSapFiles } from "../../app/SapFiles";
import { quoteStages } from "../../domain/quote-stage";
import { TO_FILL_SHEET } from "../../domain/to-fill";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { readWorkbook } from "../../services/excel-read";
import { fillSources, type FillSources } from "../../services/fill-service";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import {
  isArchived,
  listQuotes,
  partsOfLines,
  quoteLines,
  readQuoteFile,
  restoreQuote,
  takeQuotes,
  type Quote,
  type QuoteLineRec,
} from "../../services/quote-service";
import { requestFilesFor, type SapFiles } from "../../services/sap-export-service";
import { robotOn as isRobotOn, startRobotFor } from "../../services/sap-robot-service";
import { getSetting } from "../../services/settings-service";
import {
  applyToFill,
  previewToFill,
  type ToFillApplied,
  type ToFillPreview,
} from "../../services/to-fill-service";
import { submitMany } from "../../services/workflow-service";
import { useConfirm } from "../../ui/Confirm";
import { PageHead } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed } from "../../ui/useLoad";
import { quoteTitle } from "../quotes/quote-format";
import { ExcelSteps } from "./ExcelSteps";
import { FillPreview, FillResult } from "./FillPreview";
import { takeFillRequest } from "./fill-request";
import { FillTable } from "./FillTable";
import { QuoteBoard } from "./QuoteBoard";
import { QuoteLinesDialog } from "./QuoteLinesDialog";

type Part = RecordOf<"parts">;
interface Picking {
  quote: Quote;
  lines: QuoteLineRec[];
  parts: Map<string, Part>;
}
interface Filling {
  quote: Quote;
  sources: FillSources;
}

export function PartsHome() {
  const { ds, access, can } = useApp();
  const saveSapFiles = useSaveSapFiles();
  const toast = useToast();
  const confirm = useConfirm();
  const [parts, setParts] = useState<Part[] | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [lists, setLists] = useState<PartLists | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  /** filled Excel files waiting to be checked and saved, one after the other */
  const [previews, setPreviews] = useState<ToFillPreview[]>([]);
  const [result, setResult] = useState<{ saved: ToFillApplied; sap: SapFiles } | null>(null);
  /** quotes whose lines are picked, one after the other */
  const [picking, setPicking] = useState<Picking[]>([]);
  /** tables to fill, one after the other */
  const [filling, setFilling] = useState<Filling[]>([]);
  /** setting "After the PDF" */
  const [inApp, setInApp] = useState(true);
  /** setting "SAP robot" */
  const [robotOn, setRobotOn] = useState(false);
  const work = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    const p = await ds.repo("parts").all();
    const [q, l, fillIn, robot] = await Promise.all([
      listQuotes(ds),
      loadPartRules(ds, p),
      getSetting<string>(ds, "workflow.fillIn"),
      isRobotOn(ds),
    ]);
    setError(null);
    setParts(p);
    setQuotes(q.filter((x) => !isArchived(x)));
    setLists(l);
    setInApp(fillIn !== "EXCEL");
    setRobotOn(robot === true);
  }, [ds]);
  const refresh = useCallback(() => void reload().catch((e: unknown) => setError(errorText(e))), [reload]);
  useEffect(refresh, [refresh]);

  const stages = useMemo(() => quoteStages(parts ?? []), [parts]);
  const byId = useMemo(() => new Map((parts ?? []).map((p) => [p.id, p])), [parts]);
  // the steps count only the parts of the quotes listed below (archived quotes, left-overs: not)
  const inWork = useMemo(() => {
    const ids = new Set(quotes.map((q) => q.id));
    return (parts ?? []).filter((p) => p.quote_id && ids.has(p.quote_id));
  }, [parts, quotes]);
  const table = result ? undefined : filling[0];
  const preview = result || table ? undefined : previews[0];
  // the preview and the result open below the steps: bring them into view
  const open = result
    ? "result"
    : table
      ? `table/${table.quote.id}`
      : preview
        ? `${previews.length}/${preview.file}`
        : "";
  useEffect(() => {
    if (open) work.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [open]);

  const openTable = useCallback(
    async (quote: Quote, only?: ReadonlySet<string>) => {
      const lines = await quoteLines(ds, quote.id);
      const sources = await fillSources(ds, quote, lines, { can, user: access.email || "local" }, only);
      setResult(null);
      setFilling((x) => (x.some((f) => f.quote.id === quote.id) ? x : [...x, { quote, sources }]));
    },
    [ds, can, access.email],
  );
  // lines ticked on the page of a quote
  const ready = !!lists;
  useEffect(() => {
    const ask = ready ? takeFillRequest() : null;
    if (!ask) return;
    ds.repo("quotes")
      .get(ask.quoteId)
      .then((q) => (q ? openTable(q, ask.lineIds) : undefined))
      .catch((e: unknown) => toast("error", errorText(e)));
  }, [ready, ds, openTable, toast]);

  const head = <PageHead title={t("nav.parts")} sub={t("page.parts.sub")} />;
  if (!parts || !lists)
    return (
      <>
        {head}
        {error ? <LoadFailed error={error} retry={refresh} /> : <p className="hint">{t("common.loading")}</p>}
      </>
    );
  const rules = lists;

  const toPick = async (quote: Quote): Promise<Picking> => {
    const lines = await quoteLines(ds, quote.id);
    return { quote, lines, parts: await partsOfLines(ds, lines) };
  };

  /** The next step for a quote: the table in the app, or its lines for the Excel. */
  async function start(quote: Quote) {
    if (inApp) return openTable(quote);
    const pick = await toPick(quote);
    setPicking((x) => [...x, pick]);
  }

  /** The new text files: saved on the PC, or handed to the SAP robot (a file it cannot take is saved on the PC). */
  async function deliver(sap: SapFiles, robot: boolean): Promise<SapFiles> {
    if (!robot || !sap.files.length) {
      saveSapFiles(sap.files);
      return sap;
    }
    const r = await startRobotFor(ds, sap.files, { user: access.email || "local", can, now: new Date() });
    const failed = new Set(r.failed.map((f) => f.file));
    saveSapFiles(sap.files.filter((f) => failed.has(f.fileName)));
    return { ...sap, robot: r };
  }

  /** The saved parts of a table: the complete ones become ready for SAP and go into the text file. */
  async function send(saved: Part[], robot = false) {
    const user = access.email || "local";
    const { submitted, kept } = await submitMany(ds, saved, { can, user: access.email, rules: rules.rules });
    let sap: SapFiles = { files: [], failed: [], noRight: false };
    try {
      const ids = submitted.map((p) => p.id);
      sap = await deliver(await requestFilesFor(ds, ids, { user, can, now: new Date() }), robot);
    } catch (e) {
      // the parts are ready; "Get text file" on the line of the quote tries it again
      toast("error", errorText(e));
    }
    const keptIds = new Set(kept.map((k) => k.part.id));
    setFilling((x) => x.slice(1));
    setResult({
      saved: { submitted, kept, saved: saved.filter((p) => keptIds.has(p.id)), skipped: [] },
      sap,
    });
    refresh();
  }

  /** A filled Excel goes to its preview; a supplier PDF or spare part list to the table, or to the picking of its lines. */
  async function readDropped(files: File[]) {
    setReading(true);
    try {
      for (const f of files) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        try {
          if (/\.xlsx$/i.test(f.name) && TO_FILL_SHEET in (await readWorkbook(bytes))) {
            const p = await previewToFill(ds, bytes, f.name, rules, access.email);
            setResult(null);
            setPreviews((x) => [...x, p]);
            continue;
          }
          const today = new Date();
          const { pdfjs } = await import("../../services/pdfjs-browser");
          const read = await readQuoteFile({ name: f.name, bytes }, { pdfjs, today });
          for (const q of (await takeQuotes(ds, read, can, today)).quotes) {
            let quote = q;
            if (isArchived(q)) {
              const name = quoteTitle(q);
              const back = await confirm({
                message: t("quotes.inArchive", { name }),
                action: t("quotes.restore"),
              });
              if (!back) continue;
              quote = await restoreQuote(ds, q, { can, user: access.email || "local" });
            }
            await start(quote);
          }
        } catch (e) {
          toast(
            "error",
            e instanceof ValidationError
              ? `${f.name}: ${e.issues.map((i) => i.message).join(" ")}`
              : errorText(e),
          );
        }
      }
    } finally {
      setReading(false);
    }
    refresh();
  }

  return (
    <>
      {head}
      <ExcelSteps
        inApp={inApp}
        toFill={inWork.filter((p) => p.status === "to_fill").length}
        waiting={inWork.filter((p) => p.status === "in_handover").length}
        reading={reading}
        onFiles={readDropped}
      />
      <div ref={work} className="parts-work">
        {result ? (
          <FillResult result={result.saved} sap={result.sap} onClose={() => setResult(null)} />
        ) : table ? (
          <FillTable
            key={table.quote.id}
            quote={table.quote}
            sources={table.sources}
            lists={rules}
            more={filling.length - 1}
            onSaved={refresh}
            onSend={send}
            robotOn={robotOn}
            onClose={() => setFilling((x) => x.slice(1))}
          />
        ) : preview ? (
          <FillPreview
            key={open}
            preview={preview}
            more={previews.length - 1}
            robotOn={robotOn}
            onClose={() => setPreviews((x) => x.slice(1))}
            onApply={async (useExcel, robot) => {
              const user = access.email || "local";
              const saved = await applyToFill(ds, preview, useExcel, {
                can,
                user: access.email,
                lists: rules,
              });
              const sap = await deliver(
                await requestFilesFor(
                  ds,
                  saved.submitted.map((p) => p.id),
                  { user, can, now: new Date() },
                ),
                robot,
              );
              setPreviews((x) => x.slice(1));
              setResult({ saved, sap });
              refresh();
            }}
          />
        ) : null}
      </div>
      <QuoteBoard
        quotes={quotes}
        stages={stages}
        parts={byId}
        inApp={inApp}
        onPick={(q) => void start(q).catch((e: unknown) => toast("error", errorText(e)))}
        onChanged={refresh}
      />
      {picking[0] ? (
        <QuoteLinesDialog
          key={picking[0].quote.id}
          quote={picking[0].quote}
          lines={picking[0].lines}
          parts={picking[0].parts}
          onClose={() => setPicking((x) => x.slice(1))}
          onDone={(r) => {
            const skipped = r.created.skipped.map((k) => `${k.pos}: ${k.reason}`).join("; ");
            const count = r.created.created.length + r.again.length;
            if (r.file) toast("success", t("toFill.linesDone", { count, file: r.file }));
            if (skipped) toast("warning", t("toFill.linesSkipped", { list: skipped }));
            refresh();
          }}
        />
      ) : null}
    </>
  );
}
