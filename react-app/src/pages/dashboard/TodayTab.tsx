/**
 * Dashboard, tab Today of the team (M6.1, decision 129): what is there to do now. Open parts per step, what they still need, which ones
 * wait and which quotes have lines to check. Figures: domain/dashboard.ts.
 */
import { useMemo } from "react";
import { useApp } from "../../app/AppContext";
import {
  missingCount,
  openFigures,
  quotesToCheck,
  WAIT_LIMIT_DAYS,
  type DashLine,
  type DashPart,
  type DashQuote,
} from "../../domain/dashboard";
import { daysSince } from "../../domain/sap-check";
import { t } from "../../i18n/t";
import { sapChecks } from "../../services/sap-check-service";
import { listQuotes } from "../../services/quote-service";
import { hrefFor } from "../../shell/routes";
import { BarList } from "../../ui/charts";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { LoadFailed, useLoad } from "../../ui/useLoad";
import { partLabel, STATUS_CHIP, statusLabel } from "../parts/part-format";

interface Data {
  parts: DashPart[];
  quotes: DashQuote[];
  lines: DashLine[];
}

export function TodayTab() {
  const { ds, can } = useApp();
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
  const f = useMemo(
    () =>
      data && {
        ...openFigures(data.parts, today),
        unfilled: missingCount(data.parts),
        quotes: quotesToCheck(data.quotes, data.lines),
      },
    [data, today],
  );

  if (!f)
    return load.error ? (
      <LoadFailed error={load.error} retry={load.retry} />
    ) : (
      <p className="hint">{t("common.loading")}</p>
    );
  const tiles = [
    {
      label: statusLabel("to_fill"),
      icon: "edit",
      value: f.toFill,
      sub: t("dash.kpi.fillSub", { missing: f.unfilled }),
      href: hrefFor("parts"),
    },
    {
      label: statusLabel("ready_for_sap"),
      icon: "check",
      value: f.ready,
      sub: t("dash.kpi.readySub"),
      href: hrefFor("parts"),
    },
    {
      label: t("dash.kpi.forSap"),
      icon: "move",
      value: f.sent,
      sub: t("dash.kpi.forSapSub"),
      href: hrefFor("sap-monitor", "waiting"),
    },
    {
      label: t("dash.kpi.late"),
      icon: "hourglass",
      value: f.tooLong,
      sub: t("dash.kpi.lateSub", { days: WAIT_LIMIT_DAYS }),
    },
    {
      label: t("dash.kpi.quotes"),
      icon: "alert",
      value: f.quotes.length,
      sub: t("dash.kpi.quotesSub"),
      href: hrefFor("quotes"),
    },
  ];
  return (
    <>
      <h2 className="dash-question">{t("stats.question.today")}</h2>
      <div className="kpi-row" data-testid="dash-kpis">
        {tiles.map(({ label, icon, value, sub, href }) => {
          const body = (
            <>
              <span className="kpi-tile-head">
                <span className="kpi-tile-label">{label}</span>
                <span className="kpi-tile-icon">
                  <Icon name={icon} size={16} />
                </span>
              </span>
              <span className="kpi-tile-value">{value}</span>
              <span className="kpi-tile-sub">{sub}</span>
            </>
          );
          return href ? (
            <a key={label} className="kpi-tile" href={href}>
              {body}
            </a>
          ) : (
            <div key={label} className="kpi-tile">
              {body}
            </div>
          );
        })}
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
        <Panel title={t("dash.missing")} icon="edit">
          {f.missing.length ? (
            <BarList
              testId="dash-missing"
              label={t("dash.missing")}
              rows={f.missing.map((m) => ({ key: m.field, label: m.field, value: m.count }))}
            />
          ) : (
            <Empty icon="check" title={t("dash.nothingMissing")} />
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
      </div>
    </>
  );
}
