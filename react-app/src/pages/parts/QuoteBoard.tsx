/**
 * Below the three steps on the Parts page (M9.8, decision 92): one line per quote in work, with where it stands and
 * the one thing to do next. Archived quotes are on the Quotes page.
 */
import { useState, type ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { useSaveSapFiles, type SapFile } from "../../app/SapFiles";
import type { QuoteStage } from "../../domain/quote-stage";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { archiveQuote, type Quote } from "../../services/quote-service";
import { requestFilesFor, sentFile } from "../../services/sap-export-service";
import { downloadToFill } from "../../services/to-fill-service";
import { hrefFor } from "../../shell/routes";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { errorText } from "../../ui/useLoad";
import { useToast } from "../../ui/Toasts";
import { quoteTitle } from "../quotes/quote-format";
import { useDeleteQuote } from "../quotes/use-delete-quote";

type Part = RecordOf<"parts">;

/** "12 to fill": every count that is not 0, in the order of the work. */
export function StageChips({ stage }: { stage: QuoteStage | undefined }) {
  if (!stage?.parts) return <span className="chip neutral">{t("board.none")}</span>;
  if (stage.done) return <span className="chip ok">{t("board.done")}</span>;
  const chips: [string, number, string][] = [
    [t("board.toFill", { count: stage.toFill.length }), stage.toFill.length, "neutral"],
    [t("board.noFile", { count: stage.noFile.length }), stage.noFile.length, "warning"],
    [t("board.waiting", { count: stage.waiting.length }), stage.waiting.length, "info"],
    [t("board.failed", { count: stage.failed.length }), stage.failed.length, "critical"],
    [
      t("board.inSap", { count: stage.created.length + stage.duplicate.length }),
      stage.created.length + stage.duplicate.length,
      "ok",
    ],
  ];
  return (
    <span className="stage-chips">
      {chips
        .filter(([, n]) => n)
        .map(([label, , tone]) => (
          <span key={label} className={`chip ${tone}`}>
            {label}
          </span>
        ))}
    </span>
  );
}

export function QuoteBoard({
  quotes,
  stages,
  parts,
  inApp,
  onPick,
  onChanged,
}: {
  /** quotes that are not archived, newest first */
  quotes: Quote[];
  stages: Map<string, QuoteStage>;
  parts: Map<string, Part>;
  /** fill in the app instead of an Excel */
  inApp: boolean;
  /** open the fill table, or pick the lines for the Excel */
  onPick: (q: Quote) => void;
  onChanged: () => void;
}) {
  const { ds, can, access } = useApp();
  const saveSapFiles = useSaveSapFiles();
  const toast = useToast();
  const confirm = useConfirm();
  const deleteQuote = useDeleteQuote();
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const excelAgain = (ids: string[]) =>
    run(async () => {
      const list = ids.map((id) => parts.get(id)!);
      const file = await downloadToFill(ds, list);
      toast("success", t("toFill.linesDone", { file, count: list.length }));
    });
  const textAgain = (runs: string[]) =>
    run(async () => {
      const files: SapFile[] = [];
      for (const id of runs) {
        const f = await sentFile(ds, { handover_batch_id: id });
        files.push({ fileName: f.name, bytes: f.bytes, mime: f.mime });
      }
      saveSapFiles(files);
    });
  const makeText = (ids: string[]) =>
    run(async () => {
      const p50 = ids.some((id) => parts.get(id)?.sap_system === "P50");
      if (p50 && !(await confirm({ message: t("toFill.sapP50"), action: t("board.makeText") }))) return;
      const r = await requestFilesFor(ds, ids, { user: access.email || "local", can, now: new Date() });
      saveSapFiles(r.files);
      if (r.files.length)
        toast("success", t("board.textSaved", { file: r.files.map((f) => f.fileName).join(", ") }));
      for (const f of r.failed) toast("error", t("toFill.sapFailed", f));
      onChanged();
    });
  const archive = (q: Quote) =>
    run(async () => {
      await archiveQuote(ds, q, { can, user: access.email || "local", now: new Date() });
      toast("success", t("quotes.archived", { name: quoteTitle(q) }));
      onChanged();
    });

  const remove = (q: Quote) =>
    run(async () => {
      if (await deleteQuote(q)) onChanged();
    });

  const button = (label: string, icon: string, onClick: () => void, title?: string) => (
    <button key={label} type="button" className="btn btn-sm" disabled={busy} title={title} onClick={onClick}>
      <Icon name={icon} size={14} />
      {label}
    </button>
  );
  const actions = (q: Quote): ReactNode[] => {
    const s = stages.get(q.id);
    if (!s?.parts)
      return can("parts.create") && q.line_count
        ? [button(t(inApp ? "board.fill" : "board.pick"), inApp ? "grid" : "download", () => onPick(q))]
        : [];
    if (s.done)
      return can("quotes.upload") ? [button(t("quotes.archive"), "archive", () => void archive(q)())] : [];
    const out: ReactNode[] = [];
    if (s.toFill.length && can("parts.edit"))
      out.push(
        inApp
          ? button(t("board.fill"), "grid", () => onPick(q))
          : button(
              t("board.excelAgain"),
              "download",
              () => void excelAgain(s.toFill)(),
              t("board.excelTitle"),
            ),
      );
    if (s.noFile.length && can("sap.create"))
      out.push(button(t("board.makeText"), "download", () => void makeText(s.noFile)()));
    if (s.waiting.length && s.runs.length)
      out.push(
        button(t("board.textAgain"), "download", () => void textAgain(s.runs)(), t("board.textTitle")),
      );
    if (s.failed.length)
      out.push(
        <a key="failed" className="btn btn-sm" href={hrefFor("sap-monitor", "failed")}>
          <Icon name="activity" size={14} />
          {t("board.seeFailed")}
        </a>,
      );
    return out;
  };

  return (
    <Panel title={t("board.title", { count: quotes.length })} icon="inbox">
      {!quotes.length ? (
        <Empty icon="inbox" title={t("board.empty")} text={t("board.emptyText")} />
      ) : (
        <div className="table-wrap">
          <table className="grid ref-grid quote-board" data-testid="quote-board">
            <thead>
              <tr>
                <th scope="col">{t("quotes.col.id")}</th>
                <th scope="col" className="num">
                  {t("quotes.col.lines")}
                </th>
                <th scope="col">{t("board.stage")}</th>
                <th scope="col">{t("board.next")}</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id}>
                  <td>
                    <a className="row-title" href={hrefFor("quotes", q.id)}>
                      {quoteTitle(q)}
                    </a>
                    <div className="hint">{q.file_name}</div>
                  </td>
                  <td className="num">{stages.get(q.id)?.parts || q.line_count || 0}</td>
                  <td>
                    <StageChips stage={stages.get(q.id)} />
                  </td>
                  <td className="row-actions">
                    {actions(q)}
                    {can("quotes.upload")
                      ? button(t("common.delete"), "trash", () => void remove(q)())
                      : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
