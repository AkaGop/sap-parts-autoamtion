/**
 * Parts (M9.8, decision 92): the one way of working. Three steps at the top; below them the filled Excel while it is
 * checked (or what was saved from it), and one line per quote in work. Parts are opened from their quote.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import { quoteStages } from "../../domain/quote-stage";
import { TO_FILL_SHEET } from "../../domain/to-fill";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { readWorkbook } from "../../services/excel-read";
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
import {
  applyToFill,
  previewToFill,
  type ToFillApplied,
  type ToFillPreview,
} from "../../services/to-fill-service";
import { useConfirm } from "../../ui/Confirm";
import { PageHead } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed } from "../../ui/useLoad";
import { quoteTitle } from "../quotes/quote-format";
import { ExcelSteps } from "./ExcelSteps";
import { FillPreview, FillResult } from "./FillPreview";
import { QuoteBoard } from "./QuoteBoard";
import { QuoteLinesDialog } from "./QuoteLinesDialog";
import { saveSapFile } from "./sap-file";

type Part = RecordOf<"parts">;
interface Picking {
  quote: Quote;
  lines: QuoteLineRec[];
  parts: Map<string, Part>;
}

export function PartsHome() {
  const { ds, access, can } = useApp();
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
  const work = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    const p = await ds.repo("parts").all();
    const [q, l] = await Promise.all([listQuotes(ds), loadPartRules(ds, p)]);
    setError(null);
    setParts(p);
    setQuotes(q.filter((x) => !isArchived(x)));
    setLists(l);
  }, [ds]);
  const refresh = useCallback(() => void reload().catch((e: unknown) => setError(errorText(e))), [reload]);
  useEffect(refresh, [refresh]);

  const stages = useMemo(() => quoteStages(parts ?? []), [parts]);
  const byId = useMemo(() => new Map((parts ?? []).map((p) => [p.id, p])), [parts]);
  const preview = result ? undefined : previews[0];
  // the preview and the result open below the steps: bring them into view
  const open = result ? "result" : preview ? `${previews.length}/${preview.file}` : "";
  useEffect(() => {
    if (open) work.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [open]);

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

  /** A filled Excel goes to its preview; a supplier PDF or spare part list to the picking of its lines. */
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
            const pick = await toPick(quote);
            setPicking((x) => [...x, pick]);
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
        waiting={parts.filter((p) => p.status === "in_handover").length}
        reading={reading}
        onFiles={readDropped}
      />
      <div ref={work} className="parts-work">
        {result ? (
          <FillResult result={result.saved} sap={result.sap} onClose={() => setResult(null)} />
        ) : preview ? (
          <FillPreview
            key={open}
            preview={preview}
            more={previews.length - 1}
            onClose={() => setPreviews((x) => x.slice(1))}
            onApply={async (useExcel) => {
              const user = access.email || "local";
              const saved = await applyToFill(ds, preview, useExcel, {
                can,
                user: access.email,
                lists: rules,
              });
              const sap = await requestFilesFor(
                ds,
                saved.submitted.map((p) => p.id),
                { user, can, now: new Date() },
              );
              sap.files.forEach(saveSapFile);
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
        onPick={(q) =>
          void toPick(q).then(
            (p) => setPicking((x) => [...x, p]),
            (e: unknown) => toast("error", errorText(e)),
          )
        }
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
