/** Settings > Data (SharePoint): finds rows that were changed by hand in the lists (M12.4). */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { OutsideReport } from "../../domain/outside-check";
import { SCHEMA, type EntityDef, type EntityName } from "../../domain/schema";
import { t } from "../../i18n/t";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";

const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short" });
const when = (at: string) => (Number.isNaN(Date.parse(at)) ? "" : fmt.format(new Date(at)));

export function OutsidePanel() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<OutsideReport | null>(null);
  if (!ds.checkOutside || !can("settings.edit")) return null;

  async function run() {
    setBusy(true);
    try {
      setReport(await ds.checkOutside!());
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t("outside.title")} icon="search">
      <p className="hint group-sub">{t("outside.sub")}</p>
      <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
        <Icon name="search" size={15} />
        {busy ? t("outside.running") : t("outside.run")}
      </button>
      {report ? (
        <div data-testid="outside-report">
          <p>
            {report.rows.length
              ? t("outside.found", { found: report.rows.length, count: report.checked })
              : t("outside.clean", { count: report.checked })}
          </p>
          {report.withoutChecksum ? (
            <p className="hint">{t("outside.old", { count: report.withoutChecksum })}</p>
          ) : null}
          {report.rows.length ? (
            <>
              <div className="table-wrap">
                <table className="grid">
                  <thead>
                    <tr>
                      <th scope="col">{t("outside.colList")}</th>
                      <th scope="col">{t("outside.colName")}</th>
                      <th scope="col">{t("outside.colWhat")}</th>
                      <th scope="col">{t("outside.colWho")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r, i) => (
                      <tr key={i}>
                        <td>{SCHEMA[r.entity as EntityName].label}</td>
                        <td>{r.name || t("outside.noName")}</td>
                        <td>
                          {t(`outside.kind.${r.kind}`, {
                            columns: r.columns
                              .map((c) => (SCHEMA[r.entity as EntityName] as EntityDef).fields[c]?.label ?? c)
                              .join(", "),
                          })}
                        </td>
                        <td>{[r.by, when(r.at)].filter(Boolean).join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">{t("outside.help")}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
