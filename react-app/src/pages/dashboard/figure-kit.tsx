/** Tiles, bars and tables the dashboard tabs are made of (decision 128). A click on one of them shows its parts. */
import { DELIVERY_STEPS } from "../../domain/dash-figures";
import { inGroup, type GroupBy, type ListGroup, type ListPart } from "../../domain/list-stats";
import type { KpiState } from "../../domain/management";
import { t, type TextKey } from "../../i18n/t";
import type { StatTable } from "../../services/stats-service";
import { hrefFor } from "../../shell/routes";
import { BarList, ColumnChart, type BarRow } from "../../ui/charts";
import { Empty, Panel } from "../../ui/kit";

const TOP = 8;

/** Which parts the table at the end of the page shows. */
export interface Pick {
  title: string;
  has: (p: ListPart) => boolean;
  /** then by costs */
  sort?: (a: ListPart, b: ListPart) => number;
  /** columns only this table needs, next to the name */
  more?: readonly Extra[];
}
type Extra = StatTable["columns"][number] & { value: (p: ListPart) => string | number | null };
export type Show = (p: Pick) => void;

export const longest = (a: ListPart, b: ListPart) => (b.days ?? -1) - (a.days ?? -1);
export const euro = (v: number) => Math.round(v).toLocaleString("en-GB");
export const nameOf = (s: string) => s || t("stats.notFilled");
export const partName = (p: ListPart) => p.description || p.partNo || p.matnr;
export const fieldName = (f: string) => t(`listkpi.field.${f}` as TextKey);

export const deliveryLabel = (i: number) => {
  const [from, to] = DELIVERY_STEPS[i]!;
  return to === Infinity ? t("stats.stock.over", { from: from - 1 }) : t("stats.stock.range", { from, to });
};

/** Shows the parts of a supplier, a manufacturer, ... */
export const showGroup = (show: Show, by: GroupBy) => (g: { name: string; key: string }) =>
  show({ title: nameOf(g.name), has: (p) => inGroup(p, by, g.key) });

/** What one smallest order of a part costs. */
export const orderColumn: Extra = { label: t("stats.col.order"), kind: "eur", value: (p) => p.order };
export const stockColumn: Extra = { label: t("listkpi.col.stock"), kind: "eur", value: (p) => p.stock };
export const makerColumns: readonly Extra[] = [
  { label: t("listkpi.field.manufacturer"), value: (p) => p.manufacturer },
  { label: t("stats.col.partNo"), value: (p) => p.mfrPartNo },
];

const STATE_LOOK = { good: "ok", watch: "warning", act: "critical" } as const;

export function Tile({
  label,
  value,
  sub,
  goal,
  state,
  id,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  /** the target, and what the figure was before */
  goal?: string;
  /** how far from the target: a colour and a word */
  state?: KpiState | null;
  id: string;
  /** left out: there are no parts behind it */
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="kpi-tile-head">
        <span className="kpi-tile-label">{label}</span>
        {state ? <span className={`chip ${STATE_LOOK[state]}`}>{t(`stats.state.${state}`)}</span> : null}
      </span>
      <span className="kpi-tile-value">{value}</span>
      {sub ? <span className="kpi-tile-sub">{sub}</span> : null}
      {goal ? <span className="kpi-tile-sub kpi-goal">{goal}</span> : null}
    </>
  );
  const look = state ? `kpi-tile ${STATE_LOOK[state]}` : "kpi-tile";
  return onClick ? (
    <button type="button" className={look} data-testid={`kpi-${id}`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={look} data-testid={`kpi-${id}`}>
      {body}
    </div>
  );
}

/** The biggest ones as bars, the others in one line; all of them are in the Excel. */
export function TopBars({
  title,
  rows,
  format = String,
  testId,
  hint,
  restWithoutSum,
  onPick,
}: {
  title: string;
  rows: readonly BarRow[];
  format?: (v: number) => string;
  testId: string;
  hint?: string;
  /** adding up the others makes no sense, like days */
  restWithoutSum?: boolean;
  onPick: (key: string) => void;
}) {
  const rest = rows.slice(TOP);
  return (
    <Panel title={title} icon="chart">
      {rows.length ? (
        <>
          {hint ? <p className="hint group-sub">{hint}</p> : null}
          <BarList
            testId={testId}
            label={title}
            wide
            format={format}
            onPick={onPick}
            rows={rows.slice(0, TOP)}
          />
          {rest.length ? (
            <p className="hint">
              {restWithoutSum
                ? t("stats.more", { count: rest.length })
                : t("listkpi.rest", {
                    count: rest.length,
                    value: format(rest.reduce((n, r) => n + r.value, 0)),
                  })}
            </p>
          ) : null}
        </>
      ) : (
        <Empty icon="inbox" title={t("stats.none")} />
      )}
    </Panel>
  );
}

export function GroupBars({
  groups,
  value,
  onPick,
  ...rest
}: {
  title: string;
  groups: readonly ListGroup[];
  value: (g: ListGroup) => number;
  format?: (v: number) => string;
  testId: string;
  onPick: (g: ListGroup) => void;
}) {
  const rows = groups
    .map((g) => ({ key: g.key, label: nameOf(g.name), value: value(g) }))
    .filter((r) => r.value)
    .sort((a, b) => b.value - a.value);
  return <TopBars {...rest} rows={rows} onPick={(key) => onPick(groups.find((g) => g.key === key)!)} />;
}

/** One column per month or year. */
export function PeriodChart({
  title,
  periods,
  values,
  label,
  testId,
  onPick,
}: {
  title: string;
  periods: readonly string[];
  values: readonly number[];
  /** what the columns are */
  label: string;
  testId: string;
  onPick: (period: string) => void;
}) {
  return (
    <Panel title={title} icon="activity">
      {periods.length ? (
        <ColumnChart
          testId={testId}
          label={title}
          series={[{ key: "value", label }]}
          rows={periods.map((period, i) => ({ label: period, values: { value: Math.round(values[i]!) } }))}
          onPick={(i) => onPick(periods[i]!)}
        />
      ) : (
        <Empty icon="inbox" title={t("stats.none")} />
      )}
    </Panel>
  );
}

export const periodTable = (
  key: string,
  title: string,
  periods: readonly string[],
  series: readonly { label: string; values: readonly number[]; kind?: "number" | "eur" }[],
): StatTable => ({
  key,
  title,
  columns: [
    { label: t("dash.period") },
    ...series.map((x) => ({ label: x.label, kind: x.kind ?? "number" })),
  ],
  rows: periods.map((p, i) => [p, ...series.map((x) => x.values[i]!)]),
});

export const countTable = (
  key: string,
  title: string,
  first: string,
  rows: readonly { name: string; count: number }[],
): StatTable => ({
  key,
  title,
  columns: [{ label: first }, { label: t("stats.col.parts"), kind: "number" }],
  rows: rows.map((r) => [nameOf(r.name), r.count]),
});

/** For the Excel: every figure of a group. */
export const groupTable = (
  key: string,
  title: string,
  first: string,
  groups: readonly ListGroup[],
): StatTable => ({
  key,
  title,
  columns: [
    { label: first },
    { label: t("stats.col.parts"), kind: "number" },
    { label: t("stats.col.share"), kind: "percent" },
    { label: t("listkpi.col.cost"), kind: "eur" },
    { label: t("listkpi.col.costShare"), kind: "percent" },
    { label: t("listkpi.col.days"), kind: "days" },
    { label: t("listkpi.col.late"), kind: "number" },
    { label: t("listkpi.col.stock"), kind: "eur" },
  ],
  rows: groups.map((g) => [
    nameOf(g.name),
    g.parts,
    g.partsShare,
    g.cost,
    g.costShare,
    g.days,
    g.late,
    g.stock,
  ]),
});

export const partsTable = (
  title: string,
  parts: readonly ListPart[],
  more: readonly Extra[] = [],
): StatTable => ({
  key: "list-parts",
  title,
  columns: [
    { label: t("listkpi.col.part") },
    ...more.map(({ label, kind }) => ({ label, kind })),
    { label: t("check.col.matnr") },
    { label: t("listkpi.col.partNo") },
    { label: t("stats.col.supplier") },
    { label: t("listkpi.col.machine") },
    { label: t("listkpi.col.qty"), kind: "number" },
    { label: t("listkpi.col.moq"), kind: "number" },
    { label: t("listkpi.col.price"), kind: "eur" },
    { label: t("listkpi.field.currency") },
    { label: t("listkpi.col.cost"), kind: "eur" },
    { label: t("listkpi.field.lead_time"), kind: "days" },
    { label: t("listkpi.field.min_stock"), kind: "number" },
    { label: t("listkpi.field.date") },
  ],
  rows: parts.map((p) => [
    partName(p),
    ...more.map((c) => c.value(p)),
    p.matnr,
    p.partNo,
    p.supplier,
    p.machine,
    p.quantity,
    p.moq,
    p.price,
    p.currency,
    p.cost,
    p.days,
    p.minStock,
    p.date,
  ]),
  links: parts.map((p) => (p.part_id ? hrefFor("parts", p.part_id) : "")),
});
