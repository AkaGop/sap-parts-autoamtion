/** Tiles, bars and tables the dashboard tabs are made of (decision 128). A click on one of them shows its parts. */
import {
  inGroup,
  LONG_DELIVERY_DAYS,
  type GroupBy,
  type ListGroup,
  type ListPart,
} from "../../domain/list-stats";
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
}
export type Show = (p: Pick) => void;

export const longest = (a: ListPart, b: ListPart) => (b.days ?? -1) - (a.days ?? -1);
export const euro = (v: number) => Math.round(v).toLocaleString("en-GB");
export const nameOf = (s: string) => s || t("stats.notFilled");
export const partName = (p: ListPart) => p.description || p.partNo || p.matnr;
export const fieldName = (f: string) => t(`listkpi.field.${f}` as TextKey);

/** Shows the parts of a supplier, a manufacturer, ... */
export const showGroup = (show: Show, by: GroupBy) => (g: { name: string; key: string }) =>
  show({ title: nameOf(g.name), has: (p) => inGroup(p, by, g.key) });

export function Tile({
  label,
  value,
  sub,
  id,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  id: string;
  /** left out: there are no parts behind it */
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="kpi-tile-head">
        <span className="kpi-tile-label">{label}</span>
      </span>
      <span className="kpi-tile-value">{value}</span>
      {sub ? <span className="kpi-tile-sub">{sub}</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" className="kpi-tile" data-testid={`kpi-${id}`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="kpi-tile" data-testid={`kpi-${id}`}>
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
  onPick,
}: {
  title: string;
  rows: readonly BarRow[];
  format?: (v: number) => string;
  testId: string;
  hint?: string;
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
              {t("listkpi.rest", {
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
    { label: t("listkpi.col.late", { days: LONG_DELIVERY_DAYS }), kind: "number" },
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

export const partsTable = (title: string, parts: readonly ListPart[]): StatTable => ({
  key: "list-parts",
  title,
  columns: [
    { label: t("listkpi.col.part") },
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
