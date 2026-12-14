/**
 * SAP hand-over (M5.1-M5.3, decision 76): one list of the parts on their way into SAP, in three tabs -
 * To export (Ready for SAP), Waiting for SAP number (sent in an export file) and Done (created in the last
 * 30 days). No hand-over numbers: the results file the SAP tool filled is dropped on the Waiting tab and each
 * row is matched to its part by Description EN + Mfr part number. Every row opens the part's MM01 copy view.
 * Create in SAP (M8.2, decision 77): the same send step, but the file is the request for create_in_sap.vbs, whose
 * results file is dropped on the Waiting tab like the Excel file.
 */
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import {
  REQUEST_MIME,
  sentFile,
  sentInfo,
  XLSX_MIME,
  type SendFormat,
  type SentInfo,
} from "../../services/sap-export-service";
import { previewResults, type ResultPreview } from "../../services/sap-results-service";
import { loadSapContext, systemProblem, type SapContext } from "../../services/sap-service";
import { hrefFor } from "../../shell/routes";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { readStored, writeStored } from "../../ui/storage";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { useToast } from "../../ui/Toasts";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { downloadBlob } from "../../ui/download";
import { partLabel } from "../parts/part-format";
import { ExportDialog } from "./ExportDialog";
import { EnterNumberDialog, ImportResultsDialog, NotCreatedDialog } from "./ResultDialogs";

type Part = RecordOf<"parts">;
type TabKey = "export" | "waiting" | "done";
const TAB_KEYS: TabKey[] = ["export", "waiting", "done"];
const TAB_STORE = "sap.sapTab";
/** Done shows the parts created in SAP in the last 30 days (older ones are in the master list). */
const DONE_DAYS = 30;

interface Lists {
  export: Part[];
  waiting: Part[];
  done: Part[];
}

async function loadLists(ds: ReturnType<typeof useApp>["ds"], now: Date): Promise<Lists> {
  const [ready, waiting, created] = await Promise.all([
    ds.repo("parts").all({ status: "ready_for_sap" } as never),
    ds.repo("parts").all({ status: "in_handover" } as never),
    ds.repo("parts").all({ status: "created" } as never),
  ]);
  const since = new Date(now.getTime() - DONE_DAYS * 86_400_000).toISOString();
  const at = (p: Part) => String(p.sap_created_at ?? "");
  return {
    export: [...ready].sort((a, b) =>
      String(a.approved_at ?? a.submitted_at ?? "").localeCompare(
        String(b.approved_at ?? b.submitted_at ?? ""),
      ),
    ),
    waiting: [...waiting].sort((a, b) => a.modified_at.localeCompare(b.modified_at)),
    done: created.filter((p) => at(p) >= since).sort((a, b) => at(b).localeCompare(at(a))),
  };
}

const day = (iso: unknown) => String(iso ?? "").slice(0, 10);
/** The SAP script shipped with the app (public/sap-script). */
const SCRIPT_URL = "sap-script/create_in_sap.vbs";

export function SapQueue() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [lists, setLists] = useState<Lists | null>(null);
  const [ctx, setCtx] = useState<SapContext | null>(null);
  const [sent, setSent] = useState<Map<string, SentInfo>>(new Map());
  const [tab, setTabState] = useState<TabKey>(() => {
    const s = readStored(TAB_STORE, "session") as TabKey | null;
    return s && TAB_KEYS.includes(s) ? s : "export";
  });
  const [system, setSystem] = useState<string>("all");
  const [sending, setSending] = useState<SendFormat | null>(null);
  const [entering, setEntering] = useState<Part | null>(null);
  const [failing, setFailing] = useState<Part | null>(null);
  const [importing, setImporting] = useState<{
    name: string;
    bytes: Uint8Array;
    preview: ResultPreview;
  } | null>(null);
  const [reading, setReading] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const setTab = (k: TabKey) => {
    setTabState(k);
    writeStored(TAB_STORE, k, "session");
  };
  useEffect(() => {
    let live = true;
    Promise.all([loadLists(ds, new Date()), loadSapContext(ds), sentInfo(ds)]).then(
      ([l, c, s]) => {
        if (!live) return;
        setLists(l);
        setCtx(c);
        setSent(s);
      },
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [ds, reload]);
  const refresh = () => setReload((n) => n + 1);

  const tabs = useMemo<TabItem<TabKey>[]>(
    () =>
      TAB_KEYS.map((k) => ({
        key: k,
        label: t("sap.tabCount", { label: t(`sap.tab.${k}`), count: lists?.[k].length ?? 0 }),
      })),
    [lists],
  );
  const inTab = lists?.[tab] ?? [];
  const shown = inTab.filter((p) => system === "all" || p.sap_system === system);
  const systems = [
    { value: "all", label: t("sap.tabCount", { label: t("sap.tab.all"), count: inTab.length }) },
    ...SAP_SYSTEMS.map((s) => ({
      value: s,
      label: t("sap.tabCount", { label: s, count: inTab.filter((p) => p.sap_system === s).length }),
    })),
  ];

  const open = (p: Part) => (location.hash = hrefFor("sap", p.id));
  /** A click on a row opens the copy view, except on its buttons and links. */
  const rowClick = (p: Part) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button, input, label")) return;
    open(p);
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
  async function download(p: Part) {
    try {
      const f = await sentFile(ds, p);
      downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime }), f.name);
    } catch (e) {
      toast("error", errorText(e));
    }
  }

  const head = (
    <PageHead title={t("nav.sap")} sub={t("page.sap.sub")}>
      {can("sap.create") ? (
        <a
          className="btn"
          href={SCRIPT_URL}
          download="create_in_sap.vbs"
          title={t("sap.getScriptTitle", { version: SCRIPT_VERSION })}
          data-testid="get-script"
        >
          <Icon name="download" size={14} />
          {t("sap.getScript", { version: SCRIPT_VERSION })}
        </a>
      ) : null}
      {/* Export for SAP (Excel for the old Python tool) is hidden since M8.2c (decision 79): Create in SAP
          replaces it. The Excel code stays (sap-export-service, format "excel") so it can come back here. */}
      {can("sap.create") ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!lists?.export.length}
          onClick={() => setSending("script")}
        >
          <Icon name="move" size={14} />
          {t("sap.create")}
        </button>
      ) : null}
    </PageHead>
  );

  const descCell = (p: Part) => (
    <td>
      <a href={hrefFor("sap", p.id)} className="row-title">
        {partLabel(p)}
      </a>
      {p.desc_de ? <div className="hint">{p.desc_de}</div> : null}
    </td>
  );
  const systemCell = (p: Part) => {
    const problem = ctx ? systemProblem(p, ctx.allowedSystems) : "";
    return (
      <td>
        <span className={`chip ${problem ? "critical" : "neutral"}`} title={problem || undefined}>
          {p.sap_system}
        </span>
        {problem ? <div className="hint">{problem}</div> : null}
      </td>
    );
  };
  const partNoCell = (p: Part) => (
    <td>
      {p.mfr_part_no}
      {p.manufacturer_name ? <div className="hint">{p.manufacturer_name}</div> : null}
    </td>
  );

  const table = () => {
    if (!shown.length)
      return (
        <Empty
          icon="check"
          title={t(`sap.empty.${tab}`)}
          text={t(`sap.emptyHint.${tab}`, { days: DONE_DAYS })}
        />
      );
    return (
      <div className="table-wrap">
        <table className="grid ref-grid" data-testid={`sap-${tab}`}>
          <thead>
            <tr>
              <th scope="col">{t("sap.col.desc")}</th>
              <th scope="col">{t("sap.col.system")}</th>
              <th scope="col">{t("sap.col.partNo")}</th>
              {tab === "export" ? (
                <>
                  <th scope="col">{t("sap.col.approved")}</th>
                  <th scope="col">{t("sap.col.next")}</th>
                </>
              ) : tab === "waiting" ? (
                <>
                  <th scope="col">{t("sap.col.sent")}</th>
                  <th scope="col">{t("sap.col.actions")}</th>
                </>
              ) : (
                <>
                  <th scope="col">{t("sap.matnr")}</th>
                  <th scope="col">{t("sap.col.createdAt")}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const info = p.handover_batch_id ? sent.get(p.handover_batch_id) : undefined;
              return (
                <tr key={p.id} data-row={p.id} className="click-row" onClick={rowClick(p)}>
                  {descCell(p)}
                  {systemCell(p)}
                  {partNoCell(p)}
                  {tab === "export" ? (
                    <>
                      <td className="nowrap">
                        {day(p.approved_at ?? p.submitted_at)}
                        <div className="hint">{p.approved_by ?? p.submitted_by ?? ""}</div>
                      </td>
                      <td>
                        <span className="next-step export">{t("sap.nextExport")}</span>
                        {p.sap_message ? (
                          <div className="hint sap-last-message">
                            {t("sap.lastMessage", { message: p.sap_message })}
                          </div>
                        ) : null}
                      </td>
                    </>
                  ) : tab === "waiting" ? (
                    <>
                      <td className="nowrap">
                        {info ? (
                          <>
                            {day(info.at)}
                            <div className="hint">{info.by}</div>
                            {info.hasFile ? (
                              <button
                                type="button"
                                className="link-btn hint"
                                onClick={() => void download(p)}
                              >
                                {info.file}
                              </button>
                            ) : (
                              <div className="hint">{info.file}</div>
                            )}
                          </>
                        ) : (
                          t("common.dash")
                        )}
                      </td>
                      <td className="row-actions nowrap">
                        {can("sap.enter_number") ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => setEntering(p)}
                          >
                            {t("sap.enterNumber")}
                          </button>
                        ) : null}
                        {can("sap.enter_number") ? (
                          <button type="button" className="btn btn-sm" onClick={() => setFailing(p)}>
                            {t("sap.notCreated")}
                          </button>
                        ) : null}
                      </td>
                    </>
                  ) : (
                    <>
                      <td>
                        <span className="nowrap mono">{p.sap_matnr}</span>
                        {p.sap_message ? (
                          <div className="hint">{t("sap.note", { message: p.sap_message })}</div>
                        ) : null}
                      </td>
                      <td className="nowrap">
                        {day(p.sap_created_at)}
                        <div className="hint">{p.sap_created_by ?? ""}</div>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      {head}
      {sending ? (
        <ExportDialog
          initialSystem={system === "all" ? (lists?.export[0]?.sap_system ?? "P50") : system}
          format={sending}
          onClose={() => setSending(null)}
          onDone={(r) => {
            const script = sending === "script";
            downloadBlob(
              new Blob([r.bytes as BlobPart], { type: script ? REQUEST_MIME : XLSX_MIME }),
              r.fileName,
            );
            toast(
              "success",
              t(script ? "sap.createdToast" : "sap.exported", { count: r.parts.length, file: r.fileName }),
            );
            setTab("waiting");
            refresh();
          }}
        />
      ) : null}
      {entering ? (
        <EnterNumberDialog
          part={entering}
          onClose={() => setEntering(null)}
          onDone={(p) => {
            toast("success", t("sap.enteredToast", { name: partLabel(p), matnr: p.sap_matnr ?? "" }));
            refresh();
          }}
        />
      ) : null}
      {failing ? (
        <NotCreatedDialog
          part={failing}
          onClose={() => setFailing(null)}
          onDone={(p) => {
            toast("success", t("sap.notCreatedToast", { name: partLabel(p) }));
            refresh();
          }}
        />
      ) : null}
      {importing ? (
        <ImportResultsDialog
          fileName={importing.name}
          bytes={importing.bytes}
          preview={importing.preview}
          onClose={() => setImporting(null)}
          onDone={(r) => {
            toast("success", t("sap.importedToast", { created: r.created.length, failed: r.failed.length }));
            refresh();
          }}
        />
      ) : null}
      <Panel title={t("sap.listTitle")} icon="move">
        {error ? (
          <LoadFailed
            error={error}
            retry={() => {
              setError(null);
              refresh();
            }}
          />
        ) : !lists || !ctx ? (
          <p className="hint">{t("common.loading")}</p>
        ) : (
          <>
            <Tabs items={tabs} active={tab} onChange={setTab} label={t("sap.tabsLabel")} />
            <div className="sap-toolbar">
              <SegFilter
                name="sap-system"
                label={t("sap.systemLabel")}
                value={system}
                options={systems}
                onChange={setSystem}
              />
              <p className="hint">{t(`sap.tabHint.${tab}`)}</p>
            </div>
            {tab === "waiting" && can("sap.import_results") && lists.waiting.length ? (
              <DropZone
                id="result-file"
                testId="result-drop"
                title={reading ? t("sap.reading") : t("sap.dropTitle")}
                hint={t("sap.dropHint")}
                chooseLabel={t("sap.chooseResults")}
                accept=".xlsx,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain"
                busy={reading}
                onFiles={readResults}
              />
            ) : null}
            {table()}
          </>
        )}
      </Panel>
    </>
  );
}
