/** Ready-for-SAP queue (M5.1): the approved parts per SAP system, each with its MM01 copy view. */
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { loadSapContext, sapQueue, systemProblem, type SapContext } from "../../services/sap-service";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";

type Part = RecordOf<"parts">;

export function SapQueue() {
  const { ds } = useApp();
  const [rows, setRows] = useState<Part[] | null>(null);
  const [ctx, setCtx] = useState<SapContext | null>(null);
  const [tab, setTab] = useState<string>("all");
  useEffect(() => {
    let live = true;
    void Promise.all([sapQueue(ds), loadSapContext(ds)]).then(([q, c]) => {
      if (!live) return;
      setRows(q);
      setCtx(c);
    });
    return () => {
      live = false;
    };
  }, [ds]);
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
      <PageHead title={t("nav.sap")} sub={t("page.sap.sub")} />
      <Panel title={t("sap.queueTitle", { count: rows?.length ?? 0 })} icon="move">
        {!rows || !ctx ? (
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
    </>
  );
}
