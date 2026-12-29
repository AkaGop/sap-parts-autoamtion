/**
 * Dashboard, first tab (M6.1): parts per status, new / created in SAP per week or month, top suppliers and lines,
 * what is missing or waiting, quote-to-SAP lead time and quotes with lines to check. Figures: domain/dashboard.ts.
 */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  leadTime,
  missingCount,
  perPeriod,
  quotesToCheck,
  statusCounts,
  topLines,
  topSuppliers,
  waiting,
  type DashLine,
  type DashPart,
  type DashQuote,
  type PeriodUnit,
} from "../../domain/dashboard";
import { daysSince } from "../../domain/sap-check";
import { t, type TextKey } from "../../i18n/t";
import { sapChecks } from "../../services/sap-check-service";
import { listQuotes } from "../../services/quote-service";
import { hrefFor } from "../../shell/routes";
import { BarList, ColumnChart } from "../../ui/charts";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { LoadFailed, useLoad } from "../../ui/useLoad";
import { partLabel, STATUS_CHIP, statusLabel } from "../parts/part-format";

interface Data {
  parts: DashPart[];
  quotes: DashQuote[];
  lines: DashLine[];
}

export function OverviewTab() {
  const { ds, can } = useApp();
  const [unit, setUnit] = useState<PeriodUnit>("week");
  const load = useLoad<Data>(async () => {
    const [parts, quotes, lines] = await Promise.all([
      ds.repo("parts").all(),
      listQuotes(ds),
      ds.repo("quoteLines").all(),
    ]);
    return {
      parts: parts as unknown as DashPart[],
      quotes: quotes as unknown as DashQuote[],
      lines: lines as unknown as DashLine[],
    };
  }, [ds]);
  const checks = useLoad(() => sapChecks(ds), [ds]);
  const data = load.data;
  const today = useMemo(() => new Date(), []);
  const f = useMemo(() => {
    if (!data) return null;
    const status = statusCounts(data.parts);
    const n = (s: string) => status.find((x) => x.status === s)?.count ?? 0;
    const month = perPeriod(data.parts, "month", 1, today)[0]!;
    const inWork = data.parts.filter((p) => p.status !== "created");
    return {
      status,
      open: n("to_fill") + n("ready_for_sap") + n("in_handover"),
      forSap: n("in_handover"),
      createdMonth: month.sap,
      periods: perPeriod(data.parts, unit, unit === "week" ? 8 : 12, today),
      suppliers: topSuppliers(inWork),
      lines: topLines(inWork),
      waiting: waiting(data.parts, today),
      missing: missingCount(data.parts),
      lead: leadTime(data.parts, data.quotes),
      quotes: quotesToCheck(data.quotes, data.lines),
    };
  }, [data, unit, today]);

  if (!f)
    return load.error ? (
      <LoadFailed error={load.error} retry={load.retry} />
    ) : (
      <p className="hint">{t("common.loading")}</p>
    );
  const days = (v: number | null) => (v === null ? t("common.dash") : t("dash.days", { n: v }));
  return (
    <>
      <div className="kpi-row" data-testid="dash-kpis">
        <a className="kpi-tile" href={hrefFor("parts")}>
          <span className="kpi-tile-head">
            <span className="kpi-tile-label">{t("dash.kpi.open")}</span>
            <span className="kpi-tile-icon">
              <Icon name="grid" size={16} />
            </span>
          </span>
          <span className="kpi-tile-value">{f.open}</span>
          <span className="kpi-tile-sub">{t("dash.kpi.openSub", { missing: f.missing })}</span>
        </a>
        <a className="kpi-tile" href={hrefFor("sap-monitor", "waiting")}>
          <span className="kpi-tile-head">
            <span className="kpi-tile-label">{t("dash.kpi.forSap")}</span>
            <span className="kpi-tile-icon">
              <Icon name="move" size={16} />
            </span>
          </span>
          <span className="kpi-tile-value">{f.forSap}</span>
          <span className="kpi-tile-sub">{t("dash.kpi.forSapSub")}</span>
        </a>
        <a className="kpi-tile" href={hrefFor("sap-monitor", "created")}>
          <span className="kpi-tile-head">
            <span className="kpi-tile-label">{t("dash.kpi.created")}</span>
            <span className="kpi-tile-icon">
              <Icon name="check" size={16} />
            </span>
          </span>
          <span className="kpi-tile-value">{f.createdMonth}</span>
          <span className="kpi-tile-sub">{t("dash.kpi.createdSub")}</span>
        </a>
        <div className="kpi-tile">
          <span className="kpi-tile-head">
            <span className="kpi-tile-label">{t("dash.kpi.lead")}</span>
            <span className="kpi-tile-icon">
              <Icon name="hourglass" size={16} />
            </span>
          </span>
          <span className="kpi-tile-value">{days(f.lead.median)}</span>
          <span className="kpi-tile-sub">{t("dash.kpi.leadSub", { count: f.lead.count })}</span>
        </div>
      </div>
      {can("sap.check") && checks.data ? (
        <p className="hint" data-testid="dash-sap-check">
          {checks.data[0]
            ? t("dash.sapCheck", { days: daysSince(checks.data[0].at, today) })
            : t("dash.sapCheckNever")}{" "}
          <a href={hrefFor("sap-monitor", "check")}>{t("check.title")}</a>
        </p>
      ) : null}

      <p className="hint">{t("dash.todayHint")}</p>
      <div className="dash-grid">
        <Panel title={t("dash.status")} icon="chart">
          <BarList
            testId="dash-status"
            label={t("dash.status")}
            rows={f.status.map((s) => ({ key: s.status, label: statusLabel(s.status), value: s.count }))}
          />
        </Panel>
        <Panel
          title={t("dash.periods")}
          icon="activity"
          actions={
            <div className="seg" role="radiogroup" aria-label={t("dash.periodUnit")}>
              {(["week", "month"] as const).map((u) => (
                <label key={u} className="seg-opt">
                  <input
                    type="radio"
                    name="dash-unit"
                    value={u}
                    checked={unit === u}
                    onChange={() => setUnit(u)}
                  />
                  <span>{t(`dash.unit.${u}` as TextKey)}</span>
                </label>
              ))}
            </div>
          }
        >
          <ColumnChart
            testId="dash-periods"
            label={t("dash.periods")}
            series={[
              { key: "created", label: t("dash.series.new") },
              { key: "sap", label: t("dash.series.sap") },
            ]}
            rows={f.periods.map((p) => ({ label: p.label, values: { created: p.created, sap: p.sap } }))}
          />
        </Panel>
        <Panel title={t("dash.suppliers")} icon="user">
          {f.suppliers.length ? (
            <BarList
              testId="dash-suppliers"
              label={t("dash.suppliers")}
              rows={f.suppliers.map((s) => ({ key: s.name, label: s.name, value: s.count }))}
            />
          ) : (
            <Empty icon="inbox" title={t("dash.none")} />
          )}
        </Panel>
        <Panel title={t("dash.lines")} icon="split">
          {f.lines.length ? (
            <BarList
              testId="dash-lines"
              label={t("dash.lines")}
              rows={f.lines.map((s) => ({ key: s.name, label: s.name, value: s.count }))}
            />
          ) : (
            <Empty icon="inbox" title={t("dash.none")} />
          )}
        </Panel>
        <Panel title={t("dash.waiting")} icon="clock" className="dash-wide">
          {!f.waiting.length ? (
            <Empty icon="check" title={t("dash.nothingWaiting")} />
          ) : (
            <div className="table-wrap">
              <table className="grid ref-grid" data-testid="dash-waiting">
                <thead>
                  <tr>
                    <th scope="col">{t("dash.col.part")}</th>
                    <th scope="col">{t("dash.col.status")}</th>
                    <th scope="col">{t("dash.col.days")}</th>
                    <th scope="col">{t("dash.col.missing")}</th>
                  </tr>
                </thead>
                <tbody>
                  {f.waiting.map((w) => (
                    <tr key={w.id}>
                      <td>
                        <a href={hrefFor("parts", w.id)}>{partLabel(w)}</a>
                      </td>
                      <td>
                        <span className={`chip ${STATUS_CHIP[w.status as keyof typeof STATUS_CHIP]}`}>
                          {statusLabel(w.status)}
                        </span>
                      </td>
                      <td className="num">{w.days}</td>
                      <td>{w.missing.length ? w.missing.join(", ") : t("common.dash")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title={t("dash.quotes")} icon="alert">
          {!f.quotes.length ? (
            <Empty icon="check" title={t("dash.noQuotes")} />
          ) : (
            <div className="table-wrap">
              <table className="grid ref-grid" data-testid="dash-quotes">
                <thead>
                  <tr>
                    <th scope="col">{t("dash.col.quote")}</th>
                    <th scope="col">{t("dash.col.lines")}</th>
                    <th scope="col">{t("dash.col.doc")}</th>
                  </tr>
                </thead>
                <tbody>
                  {f.quotes.map((q) => (
                    <tr key={q.id}>
                      <td>
                        <a href={hrefFor("quotes", q.id)}>{q.name}</a>
                        <div className="hint">{q.supplier}</div>
                      </td>
                      <td className="num">
                        {q.lines}
                        {q.errors ? <div className="hint">{t("dash.errors", { n: q.errors })}</div> : null}
                      </td>
                      <td className="num">{q.doc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title={t("dash.lead")} icon="hourglass">
          <p className="hint" data-testid="dash-lead">
            {t("dash.leadHint", {
              count: f.lead.count,
              fromQuote: f.lead.fromQuote,
              median: days(f.lead.median),
              average: days(f.lead.average),
              max: days(f.lead.max),
            })}
          </p>
          <BarList
            label={t("dash.lead")}
            rows={f.lead.buckets.map((b) => ({ key: b.label, label: b.label, value: b.count }))}
          />
        </Panel>
      </div>
    </>
  );
}
