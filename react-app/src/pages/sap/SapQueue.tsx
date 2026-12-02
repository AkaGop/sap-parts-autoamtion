/**
 * Ready-for-SAP queue (M5.1): the approved parts per SAP system, each with its MM01 copy view; Export for SAP
 * and the hand-over batches (M5.2).
 */
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { listHandovers, type Handover } from "../../services/sap-export-service";
import { loadSapContext, sapQueue, systemProblem, type SapContext } from "../../services/sap-service";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { useToast } from "../../ui/Toasts";
import { downloadBlob } from "../../ui/download";
import { ExportDialog } from "./ExportDialog";

type Part = RecordOf<"parts">;

export function SapQueue() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [rows, setRows] = useState<Part[] | null>(null);
  const [ctx, setCtx] = useState<SapContext | null>(null);
  const [batches, setBatches] = useState<Handover[]>([]);
  const [tab, setTab] = useState<string>("all");
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([sapQueue(ds), loadSapContext(ds), listHandovers(ds)]).then(
      ([q, c, h]) => {
        if (!live) return;
        setRows(q);
        setCtx(c);
        setBatches(h);
      },
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [ds, reload]);
  const tabs = useMemo<TabItem<string>[]>(
    () => [
      { key: "all", label: t("sap.tabCount", { label: t("sap.tab.all"), count: rows?.length ?? 0 }) },
      ...SAP_SYSTEMS.map((s) => ({
        key: s,
        label: t("sap.tabCount", { label: s, count: rows?.filter((p) => p.sap_system === s).length ?? 0 }),
      })),
    ],
    [rows],
  );
  const shown = (rows ?? []).filter((p) => tab === "all" || p.sap_system === tab);

  return (
    <>
      <PageHead title={t("nav.sap")} sub={t("page.sap.sub")}>
        {can("sap.export") ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!rows?.length}
            onClick={() => setExporting(true)}
          >
            <Icon name="download" size={14} />
            {t("sap.export")}
          </button>
        ) : null}
      </PageHead>
      {exporting ? (
        <ExportDialog
          initialSystem={tab === "all" ? (rows?.[0]?.sap_system ?? "P50") : tab}
          onClose={() => setExporting(false)}
          onDone={(r) => {
            downloadBlob(
              new Blob([r.bytes as BlobPart], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              }),
              r.fileName,
            );
            toast("success", t("sap.exported", { count: r.handover.part_ids.length, id: r.handover.id }));
            location.hash = hrefFor("sap", r.handover.id);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
      <Panel title={t("sap.queueTitle", { count: rows?.length ?? 0 })} icon="move">
        {error ? (
          <LoadFailed
            error={error}
            retry={() => {
              setError(null);
              setReload((n) => n + 1);
            }}
          />
        ) : !rows || !ctx ? (
          <p className="hint">{t("common.loading")}</p>
        ) : (
          <>
            <Tabs items={tabs} active={tab} onChange={setTab} label={t("sap.tabsLabel")} />
            {!shown.length ? (
              <Empty icon="check" title={t("sap.queueEmpty")} text={t("sap.queueEmptyHint")} />
            ) : (
              <div className="table-wrap">
                <table className="grid ref-grid" data-testid="sap-queue">
                  <thead>
                    <tr>
                      <th scope="col">{t("sap.col.id")}</th>
                      <th scope="col">{t("sap.col.system")}</th>
                      <th scope="col">{t("sap.col.desc")}</th>
                      <th scope="col">{t("sap.col.partNo")}</th>
                      <th scope="col">{t("sap.col.supplier")}</th>
                      <th scope="col">{t("sap.col.approved")}</th>
                      <th scope="col">{t("sap.col.copy")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((p) => {
                      const problem = systemProblem(p, ctx.allowedSystems);
                      return (
                        <tr key={p.id}>
                          <td className="nowrap">
                            <a href={hrefFor("parts", p.id)}>{p.id}</a>
                          </td>
                          <td>
                            <span
                              className={`chip ${problem ? "critical" : "neutral"}`}
                              title={problem || undefined}
                            >
                              {p.sap_system}
                            </span>
                            {problem ? <div className="hint">{problem}</div> : null}
                          </td>
                          <td>
                            <div>{p.desc_en}</div>
                            <div className="hint">{p.desc_de}</div>
                          </td>
                          <td>{p.mfr_part_no}</td>
                          <td>
                            {p.manufacturer_name}
                            {p.manufacturer_no ? (
                              <span className="hint supplier-no">{p.manufacturer_no}</span>
                            ) : null}
                          </td>
                          <td className="nowrap">
                            {String(p.approved_at ?? p.submitted_at ?? "").slice(0, 10)}
                            <div className="hint">{p.approved_by ?? p.submitted_by ?? ""}</div>
                          </td>
                          <td>
                            <a className="btn btn-sm" href={hrefFor("sap", p.id)}>
                              <Icon name="expand" size={14} />
                              {t("sap.openCopy")}
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Panel>
      <Panel title={t("sap.handoversTitle", { count: batches.length })} icon="archive">
        {!batches.length ? (
          <Empty icon="inbox" title={t("sap.handoversEmpty")} text={t("sap.handoversEmptyHint")} />
        ) : (
          <div className="table-wrap">
            <table className="grid ref-grid" data-testid="handovers">
              <thead>
                <tr>
                  <th scope="col">{t("sap.col.batch")}</th>
                  <th scope="col">{t("sap.col.system")}</th>
                  <th scope="col">{t("sap.col.parts")}</th>
                  <th scope="col">{t("sap.fileName")}</th>
                  <th scope="col">{t("sap.exportedBy")}</th>
                  <th scope="col">{t("sap.col.result")}</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="nowrap">
                      <a href={hrefFor("sap", b.id)}>{b.id}</a>
                    </td>
                    <td>
                      <span className="chip neutral">{b.sap_system}</span>
                    </td>
                    <td className="num">{(b.part_ids ?? []).length}</td>
                    <td>{b.file_name}</td>
                    <td className="nowrap">
                      {String(b.exported_at ?? "").slice(0, 10)}
                      <div className="hint">{b.exported_by}</div>
                    </td>
                    <td>{b.result_summary || t("sap.waitingResults")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
