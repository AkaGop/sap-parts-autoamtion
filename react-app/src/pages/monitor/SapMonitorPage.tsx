/**
 * SAP Monitor (M9.7, decision 90): the results of the SAP script. Drop the results file, then see per tile what is
 * waiting, created, already in SAP or failed, why parts failed, and every SAP file with its figures.
 * `sub` = the chosen tile (#/sap-monitor/failed). Figures: domain/sap-monitor.ts.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import {
  countOutcomes,
  failReasons,
  MONITOR_OUTCOMES,
  reasonOf,
  rowsFor,
  type MonitorOutcome,
  type MonitorRow,
} from "../../domain/sap-monitor";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { sentFile } from "../../services/sap-export-service";
import { loadMonitor } from "../../services/sap-monitor-service";
import { previewResults, type ResultPreview } from "../../services/sap-results-service";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { partLabel } from "../parts/part-format";
import { EnterNumberDialog, ImportResultsDialog, NotCreatedDialog } from "../sap/ResultDialogs";

type Part = RecordOf<"parts">;

const SCRIPT_URL = "sap-script/create_in_sap.vbs";
const RESULT_TYPES =
  ".xlsx,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain";
/** Rows shown at first; "Show more" adds as many again. */
const PAGE = 100;

const TILE: Record<MonitorOutcome, { icon: string; tone: string; chip: string }> = {
  waiting: { icon: "hourglass", tone: "", chip: "neutral" },
  created: { icon: "check", tone: "ok", chip: "ok" },
  duplicate: { icon: "copy", tone: "warning", chip: "warning" },
  failed: { icon: "alert", tone: "critical", chip: "critical" },
};

/** ISO -> "2026-12-15 09:30" in local time */
function when(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return t("common.dash");
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const secs = (n: number | null) => (n === null ? t("common.dash") : n.toFixed(1));

export function SapMonitorPage({ sub }: { sub?: string }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const load = useLoad(() => loadMonitor(ds), [ds]);
  const [system, setSystem] = useState("");
  const [run, setRun] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState<{
    name: string;
    bytes: Uint8Array;
    preview: ResultPreview;
  } | null>(null);
  const [entering, setEntering] = useState<Part | null>(null);
  const [failing, setFailing] = useState<Part | null>(null);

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

  const rows = rowsFor(data.rows, { run, system });
  const counts = countOutcomes(rows);
  const toCheck = rows.filter((r) => r.outcome === "created" && r.partial).length;
  const tab: MonitorOutcome = MONITOR_OUTCOMES.includes(sub as MonitorOutcome)
    ? (sub as MonitorOutcome)
    : (MONITOR_OUTCOMES.find((o) => (o === "waiting" || o === "failed") && counts[o]) ?? "created");
  const reasons = failReasons(rows);
  const inTab = rows.filter((r) => r.outcome === tab);
  // a reason that is gone after new results or another filter does not hide the list
  const only = tab === "failed" && reasons.some((r) => r.reason === reason) ? reason : null;
  const shown = only === null ? inTab : inTab.filter((r) => reasonOf(r.message) === only);
  const runs = data.runs.filter((r) => !system || r.system === system);
  const runById = new Map(data.runs.map((r) => [r.id, r]));
  const go = (o: MonitorOutcome) => (window.location.hash = hrefFor("sap-monitor", o));
  const reset = () => {
    setReason(null);
    setLimit(PAGE);
  };

  async function readResults(files: File[]) {
    const f = files[0];
    if (!f) return;
    setReading(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      setImporting({ name: f.name, bytes, preview: await previewResults(ds, bytes) });
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setReading(false);
    }
  }
  async function download(runId: string) {
    try {
      const f = await sentFile(ds, { handover_batch_id: runId });
      downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime }), f.name);
    } catch (e) {
      toast("error", errorText(e));
    }
  }
  const fileButton = (id: string, file: string, label = file) => (
    <button
      type="button"
      className="link-btn"
      title={label === file ? t("monitor.fileAgain") : `${t("monitor.fileAgain")}: ${file}`}
      onClick={() => void download(id)}
    >
      {label}
    </button>
  );
  const noRight = (right: "sap.import_results" | "sap.create") => (
    <p className="step-box no-right">{t("excel.noRight", { right: permissionLabel(right) })}</p>
  );

  const partCell = (r: MonitorRow) => (
    <td className="monitor-part">
      {data.parts.has(r.part_id) ? (
        <a className="row-title" href={hrefFor("parts", r.part_id)}>
          {r.name}
        </a>
      ) : (
        <span className="row-title">{r.name}</span>
      )}
      <div className="hint">
        {[r.part_no !== r.name ? r.part_no : "", r.system].filter(Boolean).join(" · ")}
      </div>
    </td>
  );
  const waitingRow = (r: MonitorRow) => {
    const h = runById.get(r.run);
    const part = data.parts.get(r.part_id);
    return (
      <tr key={`${r.run}/${r.part_id}`}>
        {partCell(r)}
        <td className="monitor-by">
          {h ? when(h.at) : t("common.dash")}
          {h ? <div className="hint">{h.by}</div> : null}
        </td>
        <td>{h ? fileButton(h.id, h.file, t("monitor.fileGet")) : t("common.dash")}</td>
        <td className="row-actions nowrap">
          {part && can("sap.enter_number") ? (
            <>
              <button type="button" className="btn btn-sm" onClick={() => setEntering(part)}>
                {t("sap.enterNumber")}
              </button>{" "}
              <button type="button" className="btn btn-sm" onClick={() => setFailing(part)}>
                {t("sap.notCreated")}
              </button>
            </>
          ) : null}
        </td>
      </tr>
    );
  };
  const doneRow = (r: MonitorRow) => (
    <tr key={`${r.run}/${r.part_id}`}>
      {partCell(r)}
      {tab === "created" ? (
        <td>
          <span className="mono nowrap">{r.matnr}</span>
          {r.partial ? <div className="chip warning">{t("monitor.check")}</div> : null}
        </td>
      ) : null}
      <td className="nowrap">
        {[r.main, r.new, r.unv].some(Boolean)
          ? [r.main, r.new, r.unv].map((s) => s || t("common.dash")).join(" / ")
          : t("common.dash")}
      </td>
      <td className="monitor-msg">
        {r.message || (r.by_hand ? null : t("common.dash"))}
        {r.by_hand ? <div className="hint">{t("monitor.byHand")}</div> : null}
      </td>
      <td className="nowrap">{when(r.time)}</td>
      <td className="num">{secs(r.seconds)}</td>
    </tr>
  );

  return (
    <>
      {head}
      <div className="monitor-top">
        {can("sap.import_results") ? (
          <DropZone
            id="monitor-result-file"
            testId="monitor-result-drop"
            variant="tile"
            title={reading ? t("sap.reading") : t("monitor.drop")}
            hint={t("monitor.dropHint")}
            chooseLabel={t("excel.choose")}
            accept={RESULT_TYPES}
            busy={reading}
            onFiles={readResults}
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

      <div className="monitor-filters">
        <SegFilter
          name="monitor-system"
          label={t("monitor.system")}
          value={system}
          options={[
            { value: "", label: t("monitor.allSystems") },
            ...SAP_SYSTEMS.map((s) => ({ value: s as string, label: s as string })),
          ]}
          onChange={(v) => {
            setSystem(v);
            if (run && v && runById.get(run)?.system !== v) setRun("");
            reset();
          }}
        />
        <select
          className="input"
          aria-label={t("monitor.run")}
          value={run}
          onChange={(e) => {
            setRun(e.target.value);
            reset();
          }}
        >
          <option value="">{t("monitor.allRuns")}</option>
          {runs.map((r) => (
            <option key={r.id} value={r.id}>
              {t("monitor.runOption", { at: when(r.at), system: r.system, parts: r.parts })}
            </option>
          ))}
        </select>
      </div>

      <nav className="kpi-row" aria-label={t("monitor.tiles")} data-testid="monitor-tiles">
        {MONITOR_OUTCOMES.map((o) => (
          <a
            key={o}
            href={hrefFor("sap-monitor", o)}
            className={`kpi-tile ${counts[o] ? TILE[o].tone : ""}${o === tab ? " chosen" : ""}`}
            aria-current={o === tab ? "true" : undefined}
            data-testid={`monitor-${o}`}
            onClick={reset}
          >
            <span className="kpi-tile-head">
              <span className="kpi-tile-label">{t(`monitor.out.${o}`)}</span>
              <span className="kpi-tile-icon">
                <Icon name={TILE[o].icon} size={16} />
              </span>
            </span>
            <span className="kpi-tile-value">{counts[o]}</span>
            <span className="kpi-tile-sub">
              {o === "created" && toCheck
                ? t("monitor.sub.createdCheck", { count: toCheck })
                : t(`monitor.sub.${o}`)}
            </span>
          </a>
        ))}
      </nav>

      {reasons.length ? (
        <Panel title={t("monitor.reasons")} icon="alert" className="monitor-panel">
          <p className="hint">{t("monitor.reasonsHint")}</p>
          <div className="table-wrap">
            <table className="grid ref-grid" data-testid="monitor-reasons">
              <thead>
                <tr>
                  <th scope="col">{t("monitor.reason")}</th>
                  <th scope="col" className="num">
                    {t("monitor.count")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {reasons.map((r) => (
                  <tr key={r.reason}>
                    <td>
                      <button
                        type="button"
                        className="link-btn reason"
                        aria-pressed={only === r.reason}
                        onClick={() => {
                          setReason(r.reason);
                          setLimit(PAGE);
                          go("failed");
                        }}
                      >
                        {r.reason || t("monitor.noReason")}
                      </button>
                    </td>
                    <td className="num">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      <Panel
        title={t("sap.tabCount", { label: t(`monitor.out.${tab}`), count: shown.length })}
        icon={TILE[tab].icon}
        className="monitor-panel"
      >
        {only !== null ? (
          <p className="hint">
            {t("monitor.onlyReason", { reason: only || t("monitor.noReason") })}{" "}
            <button type="button" className="link-btn" onClick={() => setReason(null)}>
              {t("monitor.clearReason")}
            </button>
          </p>
        ) : null}
        {(tab === "failed" || tab === "duplicate") && shown.length ? (
          <p className="hint">{t("monitor.retry")}</p>
        ) : null}
        {!shown.length ? (
          <Empty icon={TILE[tab].icon} title={t("monitor.empty")} text={t("monitor.emptyText")} />
        ) : (
          <div className="table-wrap">
            <table className="grid ref-grid" data-testid="monitor-list">
              <thead>
                <tr>
                  <th scope="col">{t("dash.col.part")}</th>
                  {tab === "waiting" ? (
                    <>
                      <th scope="col">{t("sap.col.sent")}</th>
                      <th scope="col">{t("monitor.run")}</th>
                      <th scope="col">{t("sap.col.actions")}</th>
                    </>
                  ) : (
                    <>
                      {tab === "created" ? <th scope="col">{t("sap.matnr")}</th> : null}
                      <th scope="col">{t("monitor.steps")}</th>
                      <th scope="col">{t("monitor.reason")}</th>
                      <th scope="col">{t("monitor.date")}</th>
                      <th scope="col" className="num">
                        {t("monitor.seconds")}
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>{shown.slice(0, limit).map(tab === "waiting" ? waitingRow : doneRow)}</tbody>
            </table>
          </div>
        )}
        {shown.length > limit ? (
          <button type="button" className="btn btn-sm" onClick={() => setLimit(limit + PAGE)}>
            {t("monitor.more", { count: Math.min(PAGE, shown.length - limit) })}
          </button>
        ) : null}
      </Panel>

      {runs.length ? (
        <Panel title={t("monitor.runs")} icon="archive" className="monitor-panel">
          <div className="table-wrap">
            <table className="grid ref-grid" data-testid="monitor-runs">
              <thead>
                <tr>
                  <th scope="col">{t("monitor.runFile")}</th>
                  <th scope="col" className="num">
                    {t("monitor.count")}
                  </th>
                  {MONITOR_OUTCOMES.map((o) => (
                    <th key={o} scope="col" className="num">
                      {t(`monitor.out.${o}`)}
                    </th>
                  ))}
                  <th scope="col" className="num">
                    {t("monitor.avg")}
                  </th>
                  <th scope="col">{t("sap.col.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="monitor-file">
                      {fileButton(r.id, r.file)}
                      <div className="hint">{[when(r.at), r.by].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="num">{r.parts}</td>
                    {MONITOR_OUTCOMES.map((o) => (
                      <td key={o} className="num">
                        {r[o]}
                      </td>
                    ))}
                    <td className="num">{secs(r.seconds)}</td>
                    <td className="nowrap">
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={t("monitor.showRun")}
                        onClick={() => {
                          setRun(r.id);
                          reset();
                          go(MONITOR_OUTCOMES.find((o) => o !== "created" && r[o]) ?? "created");
                          document.getElementById("main")?.scrollTo?.({ top: 0 });
                        }}
                      >
                        {t("monitor.show")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {importing ? (
        <ImportResultsDialog
          fileName={importing.name}
          bytes={importing.bytes}
          preview={importing.preview}
          onClose={() => setImporting(null)}
          onDone={(r) => {
            toast("success", t("sap.importedToast", { created: r.created.length, failed: r.failed.length }));
            reset();
            const back = (o: string) =>
              importing.preview.rows.some((x) => x.outcome === o && r.failed.includes(x.part_id ?? ""));
            go(back("failed") ? "failed" : back("duplicate") ? "duplicate" : "created");
            load.retry();
          }}
        />
      ) : null}
      {entering ? (
        <EnterNumberDialog
          part={entering}
          onClose={() => setEntering(null)}
          onDone={(p) => {
            toast("success", t("sap.enteredToast", { name: partLabel(p), matnr: p.sap_matnr ?? "" }));
            load.retry();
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
