/** Business figures (M15.2): time per part, suppliers, number of parts, prices. Figures: domain/analytics.ts. */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  partStats,
  priceComparison,
  statYears,
  STEPS,
  supplierStats,
  timePerPart,
  WAIT_LIMIT_DAYS,
  waitingTooLong,
  type CountRow,
  type StatFilter,
  type Step,
} from "../../domain/analytics";
import { SAP_SYSTEMS } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { exportStats, loadStatData, type StatData, type StatTable } from "../../services/stats-service";
import { XLSX_MIME } from "../../services/sap-export-service";
import { hrefFor } from "../../shell/routes";
import { BarList, ColumnChart } from "../../ui/charts";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { partLabel, statusLabel } from "../parts/part-format";
import { showCell, StatTableView } from "./StatTableView";

export type StatTab = "time" | "suppliers" | "parts" | "prices";

const TOP = 8;
const stepLabel = (s: Step) => t(`stats.step.${s}` as TextKey);

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="kpi-tile">
      <span className="kpi-tile-head">
        <span className="kpi-tile-label">{label}</span>
      </span>
      <span className="kpi-tile-value">{value}</span>
      {sub ? <span className="kpi-tile-sub">{sub}</span> : null}
    </div>
  );
}

/** The biggest ones as bars; the rest together, all of them are in the Excel. */
function TopBars({ rows, title, testId }: { rows: readonly CountRow[]; title: string; testId: string }) {
  const rest = rows.slice(TOP).reduce((n, r) => n + r.count, 0);
  const bars = rows.slice(0, TOP).map((r) => ({
    key: r.name || "-",
    label: r.name || t("stats.notFilled"),
    value: r.count,
  }));
  if (rest) bars.push({ key: "rest", label: t("stats.rest", { count: rows.length - TOP }), value: rest });
  return (
    <Panel title={title} icon="chart">
      {bars.length ? (
        <BarList testId={testId} label={title} rows={bars} />
      ) : (
        <Empty icon="inbox" title={t("stats.none")} />
      )}
    </Panel>
  );
}

const countTable = (key: string, title: string, first: string, rows: readonly CountRow[]): StatTable => ({
  key,
  title,
  columns: [{ label: first }, { label: t("stats.col.parts"), kind: "number" }],
  rows: rows.map((r) => [r.name || t("stats.notFilled"), r.count]),
});

interface View {
  tables: StatTable[];
  body: React.ReactNode;
}

function timeView(d: StatData, f: StatFilter, today: Date): View {
  const s = timePerPart(d.parts, d.quotes, d.runs, f, today);
  const late = waitingTooLong(d.parts, f, today);
  // a step nobody knows the times of is not "0 days"
  const steps = STEPS.flatMap((x) => {
    const value = s.all.steps[x];
    return value === null ? [] : [{ key: x, label: stepLabel(x), value }];
  });
  const months: StatTable = {
    key: "time-months",
    title: t("stats.time.table"),
    columns: [
      { label: t("stats.col.month") },
      { label: t("stats.col.parts"), kind: "number" },
      { label: t("stats.col.total"), kind: "days" },
      ...STEPS.map((x) => ({ label: stepLabel(x), kind: "days" as const })),
      { label: t("stats.col.slowest") },
    ],
    rows: s.months.map((m) => [
      m.month,
      m.parts,
      m.total,
      ...STEPS.map((x) => m.steps[x]),
      m.slowest ? stepLabel(m.slowest) : null,
    ]),
  };
  const waiting: StatTable = {
    key: "time-waiting",
    title: t("stats.time.waiting", { days: WAIT_LIMIT_DAYS }),
    columns: [
      { label: t("dash.col.part") },
      { label: t("dash.col.status") },
      { label: t("dash.col.days"), kind: "days" },
      { label: t("dash.col.missing") },
    ],
    rows: late.map((w) => [partLabel(w), statusLabel(w.status), w.days, w.missing.join(", ")]),
    links: late.map((w) => hrefFor("parts", w.id)),
  };
  return {
    tables: [months, waiting],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            label={t("dash.kpi.lead")}
            value={showCell(s.all.total, "days")}
            sub={t("dash.kpi.leadSub", { count: s.all.parts })}
          />
          <Tile
            label={t("stats.col.slowest")}
            value={s.all.slowest ? showCell(s.all.steps[s.all.slowest], "days") : t("common.dash")}
            sub={s.all.slowest ? stepLabel(s.all.slowest) : undefined}
          />
          <Tile
            label={t("stats.time.late")}
            value={showCell(late.length)}
            sub={t("stats.time.lateSub", { days: WAIT_LIMIT_DAYS })}
          />
        </div>
        <div className="dash-grid">
          <Panel title={t("stats.time.trend")} icon="activity">
            <ColumnChart
              testId="stats-time-trend"
              label={t("stats.time.trend")}
              series={[{ key: "days", label: t("stats.time.median") }]}
              rows={s.months.map((m) => ({ label: m.month, values: { days: m.total ?? 0 } }))}
            />
          </Panel>
          <Panel title={t("stats.time.steps")} icon="hourglass">
            {steps.length ? (
              <BarList
                testId="stats-time-steps"
                label={t("stats.time.steps")}
                format={(v) => showCell(v, "days")}
                rows={steps}
              />
            ) : (
              <Empty icon="inbox" title={t("stats.none")} />
            )}
            <p className="hint">{t("stats.time.hint")}</p>
          </Panel>
          <StatTableView table={months} wide />
          <StatTableView table={waiting} wide />
        </div>
      </>
    ),
  };
}

function suppliersView(d: StatData, f: StatFilter, today: Date): View {
  const s = supplierStats(d.parts, d.quotes, d.lines, f, today);
  const table: StatTable = {
    key: "suppliers",
    title: t("stats.suppliers.table"),
    columns: [
      { label: t("stats.col.supplier") },
      { label: t("stats.col.quotes"), kind: "number" },
      { label: t("stats.col.parts"), kind: "number" },
      { label: t("stats.col.share"), kind: "percent" },
      { label: t("stats.col.value"), kind: "eur" },
      { label: t("stats.col.since") },
      ...(f.year === null ? [] : [{ label: t("stats.col.new") }]),
    ],
    rows: s.rows.map((r) => [
      r.supplier,
      r.quotes,
      r.parts,
      r.share,
      r.value,
      r.since,
      ...(f.year === null ? [] : [r.isNew ? t("stats.yes") : null]),
    ]),
  };
  const sum = (k: "quotes" | "parts") => s.rows.reduce((n, r) => n + r[k], 0);
  const months: StatTable = {
    key: "suppliers-months",
    title: t("stats.suppliers.months"),
    columns: [
      { label: t("stats.col.month") },
      { label: t("stats.col.quotes"), kind: "number" },
      { label: t("stats.col.parts"), kind: "number" },
    ],
    rows: s.months.map((m) => [m.month, m.quotes, m.parts]),
  };
  return {
    tables: [table, months],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            label={t("stats.tab.suppliers")}
            value={showCell(s.rows.length)}
            sub={
              f.year === null
                ? undefined
                : t("stats.suppliers.new", { count: s.rows.filter((r) => r.isNew).length, year: f.year })
            }
          />
          <Tile label={t("stats.col.quotes")} value={showCell(sum("quotes"))} />
          <Tile label={t("stats.col.parts")} value={showCell(sum("parts"))} />
        </div>
        <div className="dash-grid">
          <Panel title={months.title} icon="activity">
            <ColumnChart
              testId="stats-suppliers-months"
              label={months.title}
              series={[
                { key: "quotes", label: t("stats.col.quotes") },
                { key: "parts", label: t("stats.col.parts") },
              ]}
              rows={s.months.map((m) => ({ label: m.month, values: { quotes: m.quotes, parts: m.parts } }))}
            />
          </Panel>
          <TopBars
            testId="stats-suppliers-top"
            title={t("stats.suppliers.top")}
            rows={s.rows.filter((r) => r.parts).map((r) => ({ name: r.supplier, count: r.parts }))}
          />
          <StatTableView table={table} hint={t("stats.suppliers.hint")} wide />
        </div>
      </>
    ),
  };
}

function partsView(d: StatData, f: StatFilter, today: Date): View {
  const s = partStats(d.parts, f, today);
  const years: StatTable = {
    key: "parts-years",
    title: t("stats.parts.years"),
    columns: [{ label: t("stats.year") }, { label: t("stats.col.parts"), kind: "number" }],
    rows: s.years.map((y) => [String(y.year), y.count]),
  };
  const byMonth = countTable(
    "parts-months",
    t("stats.parts.months"),
    t("stats.col.month"),
    s.months.map((m) => ({ name: m.month, count: m.count })),
  );
  const lines = countTable("parts-lines", t("stats.parts.lines"), t("stats.col.line"), s.lines);
  const types = countTable("parts-types", t("stats.parts.types"), t("stats.col.type"), s.types);
  const makers = countTable("parts-makers", t("stats.parts.makers"), t("stats.col.maker"), s.manufacturers);
  return {
    tables: [byMonth, years, lines, types, makers],
    body: (
      <div className="dash-grid">
        <Panel title={byMonth.title} icon="activity">
          <ColumnChart
            testId="stats-parts-months"
            label={byMonth.title}
            series={[{ key: "count", label: t("stats.col.parts") }]}
            rows={s.months.map((m) => ({ label: m.month, values: { count: m.count } }))}
          />
        </Panel>
        <StatTableView table={years} />
        <TopBars testId="stats-parts-lines" title={lines.title} rows={s.lines} />
        <TopBars testId="stats-parts-types" title={types.title} rows={s.types} />
        <TopBars testId="stats-parts-makers" title={makers.title} rows={s.manufacturers} />
      </div>
    ),
  };
}

function pricesView(d: StatData, f: StatFilter, today: Date): View {
  const s = supplierStats(d.parts, d.quotes, d.lines, f, today);
  const same: StatTable = {
    key: "prices-same",
    title: t("stats.prices.same"),
    columns: [
      { label: t("stats.col.partNo") },
      { label: t("stats.col.description") },
      { label: t("stats.col.offers"), kind: "number" },
      { label: t("stats.col.lowest"), kind: "eur" },
      { label: t("stats.col.lowestBy") },
      { label: t("stats.col.highest"), kind: "eur" },
      { label: t("stats.col.highestBy") },
      { label: t("stats.col.spread"), kind: "percent" },
      { label: t("stats.col.latest"), kind: "eur" },
      { label: t("stats.col.latestAt") },
      { label: t("stats.col.change"), kind: "percent" },
    ],
    rows: priceComparison(d.quotes, d.lines).map((p) => [
      p.mfr_part_no,
      p.description,
      p.offers,
      p.lowest,
      p.lowestBy,
      p.highest,
      p.highestBy,
      p.spread,
      p.latest,
      p.latestAt,
      p.change,
    ]),
  };
  const months: StatTable = {
    key: "prices-months",
    title: t("stats.prices.months"),
    columns: [{ label: t("stats.col.month") }, { label: t("stats.col.value"), kind: "eur" }],
    rows: s.months.map((m) => [m.month, m.value]),
  };
  const suppliers: StatTable = {
    key: "prices-suppliers",
    title: t("stats.prices.suppliers"),
    columns: [
      { label: t("stats.col.supplier") },
      { label: t("stats.col.quotes"), kind: "number" },
      { label: t("stats.col.value"), kind: "eur" },
    ],
    rows: s.rows
      .filter((r) => r.value)
      .sort((a, b) => b.value - a.value)
      .map((r) => [r.supplier, r.quotes, r.value]),
  };
  return {
    tables: [same, months, suppliers],
    body: (
      <div className="dash-grid">
        <Panel title={months.title} icon="activity">
          <ColumnChart
            testId="stats-prices-months"
            label={months.title}
            series={[{ key: "value", label: t("stats.col.value") }]}
            rows={s.months.map((m) => ({ label: m.month, values: { value: Math.round(m.value) } }))}
          />
          {s.withoutRate ? (
            <p className="hint">{t("stats.prices.noRate", { count: s.withoutRate })}</p>
          ) : null}
        </Panel>
        <StatTableView table={suppliers} />
        <StatTableView table={same} hint={t("stats.prices.sameHint")} wide />
      </div>
    ),
  };
}

const VIEWS: Record<StatTab, (d: StatData, f: StatFilter, today: Date) => View> = {
  time: timeView,
  suppliers: suppliersView,
  parts: partsView,
  prices: pricesView,
};

export function StatsTab({ tab }: { tab: StatTab }) {
  const { ds } = useApp();
  const load = useLoad<StatData>(() => loadStatData(ds), [ds]);
  if (load.error) return <LoadFailed error={load.error} retry={load.retry} />;
  if (!load.data) return <p className="hint">{t("common.loading")}</p>;
  return <Figures tab={tab} data={load.data} />;
}

function Figures({ tab, data }: { tab: StatTab; data: StatData }) {
  const { ds } = useApp();
  const toast = useToast();
  const today = useMemo(() => new Date(), []);
  const years = useMemo(() => statYears(data.parts, data.quotes), [data]);
  // the real system counts; before the first part in P50 (testing) both do
  const [system, setSystem] = useState<string | null>(() =>
    data.parts.some((p) => p.sap_system === "P50" && p.status === "created") ? "P50" : null,
  );
  const [year, setYear] = useState<number | null>(() =>
    years.includes(today.getFullYear()) ? today.getFullYear() : null,
  );
  const [busy, setBusy] = useState(false);
  const view = useMemo(() => VIEWS[tab](data, { year, system }, today), [tab, data, year, system, today]);

  async function excel() {
    setBusy(true);
    try {
      const out = await exportStats(ds, `${tab}_${year ?? "all"}`, view.tables);
      downloadBlob(new Blob([out.bytes as BlobPart], { type: XLSX_MIME }), out.fileName);
      toast("success", t("stats.exported", { file: out.fileName }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="audit-filters stats-filters" data-testid="stats-filters">
        <label>
          <span>{t("stats.year")}</span>
          <select
            value={year ?? ""}
            onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{t("stats.allYears")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {/* a quote belongs to no SAP system */}
        {tab === "prices" ? null : (
          <label>
            <span>{t("stats.system")}</span>
            <select value={system ?? ""} onChange={(e) => setSystem(e.target.value || null)}>
              <option value="">{t("stats.bothSystems")}</option>
              {SAP_SYSTEMS.map((s) => (
                <option key={s} value={s}>
                  {t(`option.${s}` as TextKey)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="btn" disabled={busy} onClick={() => void excel()}>
          <Icon name="download" size={14} />
          {t("stats.excel")}
        </button>
      </div>
      {view.body}
    </>
  );
}
