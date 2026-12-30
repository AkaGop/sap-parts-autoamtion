/**
 * SAP Monitor (decisions 90 and 95): two tiles (drop the results file, get the SAP script), then one panel per
 * run = per text file, with its parts. The results are saved as soon as the file is dropped. `sub` = open the runs
 * that have such parts (#/sap-monitor/failed). The figures are in domain/sap-monitor.ts, what the buttons do in
 * useSapRuns.ts, one run in RunPanel.tsx, its rows in RunTable.tsx.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import { MONITOR_OUTCOMES, type MonitorOutcome, type RunSummary } from "../../domain/sap-monitor";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { LoadFailed } from "../../ui/useLoad";
import { partLabel } from "../parts/part-format";
import { quoteTitle } from "../quotes/quote-format";
import { EnterNumberDialog, NotCreatedDialog } from "../sap/ResultDialogs";
import { RunPanel } from "./RunPanel";
import { RunTable } from "./RunTable";
import { useSapRuns } from "./useSapRuns";

type Part = RecordOf<"parts">;

const SCRIPT_URL = "sap-script/create_in_sap.vbs";
const RESULT_TYPES = ".txt,text/plain";
/** Runs shown at first; "Show more" adds as many again. */
const PAGE = 20;

export function SapMonitorPage({ sub }: { sub?: string }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const sap = useSapRuns();
  const { busy, load } = sap;
  const [view, setView] = useState<"active" | "archived">("active");
  const [limit, setLimit] = useState(PAGE);
  /** runs opened or closed by the user; the others: see isOpen */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [entering, setEntering] = useState<Part | null>(null);
  const [failing, setFailing] = useState<Part | null>(null);

  const head = (
    <PageHead title={t("nav.sapMonitor")} sub={t("page.sapMonitor.sub")}>
      {can("sap.check") ? (
        <a className="btn btn-sm" href={hrefFor("sap-monitor", "check")} data-testid="open-sap-check">
          <Icon name="check" size={14} />
          {t("check.title")}
        </a>
      ) : null}
    </PageHead>
  );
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

  /** The runs of the dropped files are opened. */
  const showRuns = (ids: string[]) => {
    setView("active");
    setToggled((x) => ({ ...x, ...Object.fromEntries(ids.map((id) => [id, true])) }));
  };
  const archive = (r: RunSummary) =>
    sap.archiveRun(r, () => {
      // the last archived run is back: nothing left to show there
      if (r.archived && archivedRuns.length === 1) setView("active");
    });
  const noRight = (right: "sap.import_results" | "sap.create") => (
    <p className="step-box no-right">{t("excel.noRight", { right: permissionLabel(right) })}</p>
  );
  const byHand = { parts: data.parts, onEnter: setEntering, onNotCreated: setFailing };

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
            onFiles={(files) => sap.takeFiles(files, showRuns)}
          />
        ) : (
          noRight("sap.import_results")
        )}
        {ds.training ? (
          <div className="step-box tile" data-testid="training-no-script">
            <Icon name="activity" size={20} />
            <strong>{t("training.noScript")}</strong>
            <span className="hint">{t("training.noScriptHint")}</span>
          </div>
        ) : can("sap.create") ? (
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

      {sap.notSaved.length ? (
        <div className="form-error monitor-run monitor-not-saved" role="alert" data-testid="import-problem">
          <strong>{t("monitor.notSaved")}</strong>
          <ul>
            {sap.notSaved.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm" onClick={() => sap.closeNotSaved()}>
            {t("monitor.close")}
          </button>
        </div>
      ) : null}

      {sap.finished.length ? (
        <div className="notice monitor-finished" role="status" data-testid="quotes-finished">
          {sap.finished.map((q) => (
            <p key={q.id}>
              <Icon name="check" size={14} /> {t("monitor.quoteDone", { name: quoteTitle(q) })}{" "}
              {can("quotes.upload") ? (
                <button type="button" className="btn btn-sm" onClick={() => void sap.archiveDone(q)}>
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

      {runs.slice(0, limit).map((r) => (
        <RunPanel
          key={r.id}
          run={r}
          open={isOpen(r)}
          busy={busy}
          robotOn={sap.robotFor(r.system)}
          onToggle={() => setToggled((x) => ({ ...x, [r.id]: !isOpen(r) }))}
          onNewFile={(ids) => void sap.newFile(ids)}
          onDownload={() => void sap.download(r.id)}
          onRobotStart={() => void sap.startRobotRun(r)}
          onRobotCancel={() => void sap.cancelRobotRun(r)}
          onArchive={() => void archive(r)}
          onSimulate={ds.training ? () => void sap.simulate(r.id, showRuns) : undefined}
          {...byHand}
        />
      ))}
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
            sap.changedByHand(p.id);
          }}
        />
      ) : null}
      {failing ? (
        <NotCreatedDialog
          part={failing}
          onClose={() => setFailing(null)}
          onDone={(p) => {
            toast("success", t("sap.notCreatedToast", { name: partLabel(p) }));
            sap.changedByHand();
          }}
        />
      ) : null}
    </>
  );
}
