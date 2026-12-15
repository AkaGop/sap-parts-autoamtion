/**
 * SAP Monitor (decisions 90 and 95): two tiles (drop the results file, get the SAP script), then one panel per
 * run = per text file, with its parts. The results are saved as soon as the file is dropped. `sub` = open the runs
 * that have such parts (#/sap-monitor/failed). The figures are in domain/sap-monitor.ts, the rows in RunTable.tsx.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import { MONITOR_OUTCOMES, type MonitorOutcome, type RunSummary } from "../../domain/sap-monitor";
import { quoteStages } from "../../domain/quote-stage";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { archiveQuote, isArchived, type Quote } from "../../services/quote-service";
import { requestFilesFor, sentFile } from "../../services/sap-export-service";
import { loadMonitor, setRunArchived } from "../../services/sap-monitor-service";
import { takeSapFiles, type TakenFiles } from "../../services/sap-results-service";
import { useConfirm } from "../../ui/Confirm";
import { downloadBlob } from "../../ui/download";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { partLabel } from "../parts/part-format";
import { saveSapFile } from "../parts/sap-file";
import { quoteTitle } from "../quotes/quote-format";
import { EnterNumberDialog, NotCreatedDialog } from "../sap/ResultDialogs";
import { RunTable } from "./RunTable";

type Part = RecordOf<"parts">;

const SCRIPT_URL = "sap-script/create_in_sap.vbs";
const RESULT_TYPES =
  ".xlsx,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain";
/** Runs shown at first; "Show more" adds as many again. */
const PAGE = 20;

/** ISO -> "2026-12-15 09:30" in local time */
function when(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return t("common.dash");
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const CHIP: Record<MonitorOutcome, string> = {
  created: "ok",
  duplicate: "warning",
  failed: "critical",
  waiting: "neutral",
};

export function SapMonitorPage({ sub }: { sub?: string }) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const load = useLoad(() => loadMonitor(ds), [ds]);
  const [view, setView] = useState<"active" | "archived">("active");
  const [limit, setLimit] = useState(PAGE);
  /** runs opened or closed by the user; the others: see isOpen */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState<string[]>([]);
  const [entering, setEntering] = useState<Part | null>(null);
  const [failing, setFailing] = useState<Part | null>(null);
  /** quotes the last results finished: the app offers to archive them */
  const [finished, setFinished] = useState<Quote[]>([]);
  const user = access.email || "local";

  const head = <PageHead title={t("nav.sapMonitor")} sub={t("page.sapMonitor.sub")} />;
  const data = load.data;
  if (!data)
    return (
      <>
        {head}
        {load.error ? (
          <LoadFailed error={load.error} retry={load.retry} />
        ) : (
          <p className="hint">{t("common.loading")}</p>
        )}
      </>
    );

  const active = data.runs.filter((r) => !r.archived);
  const archivedRuns = data.runs.filter((r) => r.archived);
  const runs = view === "active" ? active : archivedRuns;
  const wanted = MONITOR_OUTCOMES.includes(sub as MonitorOutcome) ? (sub as MonitorOutcome) : null;
  // the newest run is open; a link like #/sap-monitor/failed opens the runs with failed parts
  const isOpen = (r: RunSummary) =>
    toggled[r.id] ??
    (r.id === runs[0]?.id || !!(wanted && r.rows.some((x) => x.last && x.outcome === wanted)));

  async function guarded(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const takeFiles = (files: File[]) =>
    guarded(async () => {
      const dropped = await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
      );
      const r: TakenFiles = await takeSapFiles(ds, dropped, { user, can, now: new Date() });
      setNotSaved([
        ...r.problems.map((p) => t("monitor.fileProblem", p)),
        ...r.notTaken.map((p) => t("monitor.fileProblem", { name: p.name, problem: p.note })),
      ]);
      if (r.created.length || r.failed.length)
        toast("success", t("monitor.saved", { created: r.created.length, failed: r.failed.length }));
      else if (r.logs.length) toast("success", t("monitor.logSaved"));
      else if (!r.problems.length && !r.notTaken.length) toast("info", t("monitor.nothingNew"));
      setView("active");
      setToggled((x) => ({ ...x, ...Object.fromEntries(r.runs.map((id) => [id, true])) }));
      load.retry();
      await findFinished([...r.created, ...r.failed]);
    });
  /** Not created last time: a new text file, when the reason is out of the way. */
  const newFile = (ids: string[]) =>
    guarded(async () => {
      const p50 = ids.some((id) => data.parts.get(id)?.sap_system === "P50");
      if (p50 && !(await confirm({ message: t("toFill.sapP50"), action: t("monitor.newFileAction") })))
        return;
      const r = await requestFilesFor(ds, ids, { user, can, now: new Date() });
      r.files.forEach(saveSapFile);
      if (r.files.length)
        toast("success", t("board.textSaved", { file: r.files.map((f) => f.fileName).join(", ") }));
      for (const f of r.failed) toast("error", t("toFill.sapFailed", f));
      load.retry();
    });
  /** Which quotes of these parts are done now? */
  async function findFinished(partIds: string[]) {
    const all = await ds.repo("parts").all();
    const stages = quoteStages(all);
    const ids = new Set(all.filter((p) => p.quote_id && partIds.includes(p.id)).map((p) => p.quote_id!));
    const found = await Promise.all(
      [...ids].filter((id) => stages.get(id)?.done).map((id) => ds.repo("quotes").get(id)),
    );
    setFinished(found.filter((q): q is Quote => !!q && !isArchived(q)));
  }
  const archiveDone = (q: Quote) =>
    guarded(async () => {
      await archiveQuote(ds, q, { can, user });
      setFinished((x) => x.filter((y) => y.id !== q.id));
      toast("success", t("quotes.archived", { name: quoteTitle(q) }));
    });
  const archiveRun = (r: RunSummary) =>
    guarded(async () => {
      if (
        !r.archived &&
        r.waiting &&
        !(await confirm({
          message: t("monitor.archiveOpen", { count: r.waiting }),
          action: t("monitor.archive"),
        }))
      )
        return;
      await setRunArchived(ds, r.id, !r.archived, { user, can, now: new Date() });
      toast("success", t(r.archived ? "monitor.restoredToast" : "monitor.archivedToast", { at: when(r.at) }));
      // the last archived run is back: nothing left to show there
      if (r.archived && archivedRuns.length === 1) setView("active");
      load.retry();
    });
  const download = (runId: string) =>
    guarded(async () => {
      const f = await sentFile(ds, { handover_batch_id: runId });
      downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime }), f.name);
    });
  const noRight = (right: "sap.import_results" | "sap.create") => (
    <p className="step-box no-right">{t("excel.noRight", { right: permissionLabel(right) })}</p>
  );
  const byHand = { parts: data.parts, onEnter: setEntering, onNotCreated: setFailing };

  const runPanel = (r: RunSummary) => {
    const open = isOpen(r);
    const title = t("monitor.run", { at: when(r.at), system: r.system, parts: r.parts });
    // not changed since: a part opened for changes gets its file from its own page
    const again = r.rows
      .filter(
        (x) => x.last && x.outcome === "failed" && data.parts.get(x.part_id)?.status === "ready_for_sap",
      )
      .map((x) => x.part_id);
    const reason = r.info?.stopped === "?" ? t("monitor.stoppedUnknown") : (r.info?.stopped ?? "");
    return (
      <section
        key={r.id}
        className={`panel monitor-run${open ? "" : " closed"}`}
        aria-label={title}
        data-testid="monitor-run"
      >
        <div className="monitor-run-head">
          <h2>
            <button
              type="button"
              className="monitor-run-toggle"
              aria-expanded={open}
              title={t("monitor.toggle")}
              onClick={() => setToggled((x) => ({ ...x, [r.id]: !open }))}
            >
              <span className="monitor-turn">
                <Icon name="chevron_right" size={14} />
              </span>
              {title}
            </button>
          </h2>
          {MONITOR_OUTCOMES.filter((o) => r[o]).map((o) => (
            <span key={o} className={`chip ${CHIP[o]}`} data-testid={`run-${o}`}>
              {t(`monitor.n.${o}`, { count: r[o] })}
            </span>
          ))}
          {r.toCheck ? (
            <span className="chip warning" data-testid="run-toCheck">
              {t("monitor.n.toCheck", { count: r.toCheck })}
            </span>
          ) : null}
          {r.seconds ? (
            <span className="hint">
              {t("monitor.minutes", { minutes: Math.max(0.1, r.seconds / 60).toFixed(1) })}
            </span>
          ) : null}
          <div className="btn-row">
            {again.length && can("sap.create") ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                data-testid="new-text-file"
                onClick={() => void newFile(again)}
              >
                <Icon name="download" size={14} />
                {t("monitor.newFile", { count: again.length })}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              title={`${t("monitor.fileAgain")}: ${r.file}`}
              onClick={() => void download(r.id)}
            >
              <Icon name="download" size={14} />
              {t("monitor.file")}
            </button>
            {can("sap.import_results") ? (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void archiveRun(r)}>
                <Icon name="archive" size={14} />
                {t(r.archived ? "monitor.restore" : "monitor.archive")}
              </button>
            ) : null}
          </div>
        </div>
        {open ? (
          <div className="panel-body">
            {reason ? (
              <p className="monitor-stopped" role="note">
                {r.info?.stoppedAt
                  ? t("monitor.stoppedAt", { part: r.info.stoppedAt, reason })
                  : t("monitor.stopped", { reason })}
              </p>
            ) : null}
            <RunTable rows={r.rows} info={r.info} {...byHand} />
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <>
      {head}
      <div className="monitor-top">
        {can("sap.import_results") ? (
          <DropZone
            id="monitor-result-file"
            testId="monitor-result-drop"
            variant="tile"
            title={busy ? t("sap.reading") : t("monitor.drop")}
            hint={t("monitor.dropHint")}
            chooseLabel={t("excel.choose")}
            accept={RESULT_TYPES}
            multiple
            busy={busy}
            onFiles={takeFiles}
          />
        ) : (
          noRight("sap.import_results")
        )}
        {can("sap.create") ? (
          <a
            className="step-box tile"
            href={SCRIPT_URL}
            download="create_in_sap.vbs"
            title={t("sap.getScriptTitle", { version: SCRIPT_VERSION })}
            data-testid="get-script"
          >
            <Icon name="download" size={20} />
            <strong>{t("monitor.script")}</strong>
            <span className="hint">{t("monitor.scriptHint")}</span>
            <span className="step-box-go">{t("monitor.scriptGet", { version: SCRIPT_VERSION })}</span>
          </a>
        ) : (
          noRight("sap.create")
        )}
      </div>

      {notSaved.length ? (
        <div className="form-error monitor-run monitor-not-saved" role="alert" data-testid="import-problem">
          <strong>{t("monitor.notSaved")}</strong>
          <ul>
            {notSaved.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm" onClick={() => setNotSaved([])}>
            {t("monitor.close")}
          </button>
        </div>
      ) : null}

      {finished.length ? (
        <div className="notice monitor-finished" role="status" data-testid="quotes-finished">
          {finished.map((q) => (
            <p key={q.id}>
              <Icon name="check" size={14} /> {t("monitor.quoteDone", { name: quoteTitle(q) })}{" "}
              {can("quotes.upload") ? (
                <button type="button" className="btn btn-sm" onClick={() => void archiveDone(q)}>
                  <Icon name="archive" size={14} />
                  {t("monitor.archiveQuote")}
                </button>
              ) : null}
            </p>
          ))}
        </div>
      ) : null}

      {archivedRuns.length ? (
        <div className="monitor-view">
          <SegFilter
            name="monitor-view"
            label={t("monitor.view")}
            value={view}
            options={[
              { value: "active", label: t("monitor.active", { count: active.length }) },
              { value: "archived", label: t("monitor.archived", { count: archivedRuns.length }) },
            ]}
            onChange={setView}
          />
        </div>
      ) : null}

      {runs.slice(0, limit).map(runPanel)}
      {runs.length > limit ? (
        <button type="button" className="btn btn-sm" onClick={() => setLimit(limit + PAGE)}>
          {t("monitor.more", { count: Math.min(PAGE, runs.length - limit) })}
        </button>
      ) : null}
      {view === "active" && data.others.length ? (
        <section className="panel monitor-run" aria-label={t("monitor.others")} data-testid="monitor-others">
          <div className="monitor-run-head">
            <h2>{t("monitor.others")}</h2>
          </div>
          <div className="panel-body">
            <RunTable rows={data.others} info={null} {...byHand} />
          </div>
        </section>
      ) : null}
      {!runs.length && (view === "archived" || !data.others.length) ? (
        <Empty
          icon="archive"
          title={t(view === "active" ? "monitor.empty" : "monitor.emptyArchive")}
          text={view === "active" ? t("monitor.emptyText") : undefined}
        />
      ) : null}

      {entering ? (
        <EnterNumberDialog
          part={entering}
          onClose={() => setEntering(null)}
          onDone={(p) => {
            toast("success", t("sap.enteredToast", { name: partLabel(p), matnr: p.sap_matnr ?? "" }));
            load.retry();
            findFinished([p.id]).catch((e: unknown) => toast("error", errorText(e)));
          }}
        />
      ) : null}
      {failing ? (
        <NotCreatedDialog
          part={failing}
          onClose={() => setFailing(null)}
          onDone={(p) => {
            toast("success", t("sap.notCreatedToast", { name: partLabel(p) }));
            load.retry();
          }}
        />
      ) : null}
    </>
  );
}
