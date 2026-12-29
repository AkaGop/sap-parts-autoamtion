/**
 * Small charts for the dashboard (M6.1), plain HTML / SVG: bar list (one series, values written next to the bars)
 * and a grouped column chart (two series) with hover tooltip, legend and a table view. Colours are the validated
 * series tokens --series-1 / --series-2 (light and dark steps in app.css); text keeps the text tokens.
 */
import { useState } from "react";
import { t } from "../i18n/t";

export interface BarRow {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/** Horizontal bars, one series: label, bar, value. */
export function BarList({
  rows,
  label,
  testId,
  format = String,
  wide,
  onPick,
}: {
  rows: readonly BarRow[];
  label: string;
  testId?: string;
  format?: (v: number) => string;
  /** room for amounts of money */
  wide?: boolean;
  /** rows without a link become buttons */
  onPick?: (key: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={wide ? "bar-list wide-values" : "bar-list"} aria-label={label} data-testid={testId}>
      {rows.map((r) => (
        <li key={r.key} title={`${r.label}: ${format(r.value)}`}>
          <span className="bar-label">
            {r.href ? (
              <a href={r.href}>{r.label}</a>
            ) : onPick ? (
              <button type="button" className="link-btn" onClick={() => onPick(r.key)}>
                {r.label}
              </button>
            ) : (
              r.label
            )}
          </span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="bar-value">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export interface ColumnSeries {
  key: string;
  label: string;
}

export interface ColumnRow {
  label: string;
  values: Record<string, number>;
}

const W = 640;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 32 };

/** Top of the axis: 4 grid steps of 1, 2 or 5 x 10^k, so every tick is a round number. */
export function niceMax(v: number) {
  if (v <= 4) return 4;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return 4 * m * p;
  return 40 * p;
}

/** 1234 -> "1,234" */
const shown = (v: number | undefined) => (v ?? 0).toLocaleString("en-GB");
/** Room for the axis is small: 20000 -> "20k". */
const axis = (v: number) => (v >= 10_000 ? `${v / 1000}k` : Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Keep the tooltip inside the chart: first quarter opens to the right, last quarter to the left. */
const tipSide = (i: number, n: number) => (i < n / 4 ? " tip-start" : i >= (3 * n) / 4 ? " tip-end" : "");

/** Grouped columns (up to 2 series), one y axis from 0, recessive grid, hover tooltip per group. */
export function ColumnChart({
  rows,
  series,
  label,
  testId,
  rowLabel = t("dash.period"),
  onPick,
}: {
  rows: readonly ColumnRow[];
  series: readonly ColumnSeries[];
  label: string;
  testId?: string;
  /** what the rows are, for the table view */
  rowLabel?: string;
  /** a click on the columns of a row; with the keyboard: the buttons of the table view */
  onPick?: (row: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(0, ...rows.flatMap((r) => series.map((s) => r.values[s.key] ?? 0))));
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const band = iw / Math.max(1, rows.length);
  const barW = Math.min(24, (band * 0.7 - 2 * (series.length - 1)) / series.length);
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  return (
    <div className="column-chart" data-testid={testId}>
      <div className="chart-head">
        <ul className="chart-legend">
          {/* one series is named by the title of the chart */}
          {(series.length > 1 ? series : []).map((s, i) => (
            <li key={s.key}>
              <span className={`swatch s${i + 1}`} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? t("dash.showChart") : t("dash.showTable")}
        </button>
      </div>
      {table ? (
        <div className="table-wrap">
          <table className="grid ref-grid">
            <thead>
              <tr>
                <th scope="col">{rowLabel}</th>
                {series.map((s) => (
                  <th key={s.key} scope="col">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.label}>
                  <td>
                    {onPick ? (
                      <button type="button" className="link-btn" onClick={() => onPick(i)}>
                        {r.label}
                      </button>
                    ) : (
                      r.label
                    )}
                  </td>
                  {series.map((s) => (
                    <td key={s.key} className="num">
                      {shown(r.values[s.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-box">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
            {ticks.map((v) => (
              <g key={v}>
                <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
                <text className="chart-axis" x={PAD.left - 6} y={y(v) + 4} textAnchor="end">
                  {axis(v)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => {
              const x0 = PAD.left + i * band;
              const groupW = series.length * barW + (series.length - 1) * 2;
              return (
                <g key={r.label}>
                  {hover === i ? (
                    <rect className="chart-band" x={x0} y={PAD.top} width={band} height={ih} />
                  ) : null}
                  {series.map((s, j) => {
                    const v = r.values[s.key] ?? 0;
                    const h = (v / max) * ih;
                    const x = x0 + (band - groupW) / 2 + j * (barW + 2);
                    const top = PAD.top + ih - h;
                    const rr = Math.min(4, h, barW / 2);
                    return h > 0 ? (
                      <path
                        key={s.key}
                        className={`chart-bar s${j + 1}`}
                        d={`M${x},${PAD.top + ih} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + barW - rr} Q${x + barW},${top} ${x + barW},${top + rr} V${PAD.top + ih} Z`}
                      />
                    ) : null;
                  })}
                  <text className="chart-axis" x={x0 + band / 2} y={H - 8} textAnchor="middle">
                    {r.label}
                  </text>
                  <rect
                    className={onPick ? "chart-hit can-pick" : "chart-hit"}
                    x={x0}
                    y={PAD.top}
                    width={band}
                    height={ih + PAD.bottom}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onClick={onPick && (() => onPick(i))}
                  />
                </g>
              );
            })}
            <line className="chart-baseline" x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
          </svg>
          {hover !== null && rows[hover] ? (
            <div
              className={`chart-tip${tipSide(hover, rows.length)}`}
              role="status"
              style={{ left: `${((PAD.left + (hover + 0.5) * band) / W) * 100}%` }}
            >
              <strong>{rows[hover].label}</strong>
              {series.map((s, i) => (
                <span key={s.key}>
                  <span className={`swatch s${i + 1}`} aria-hidden="true" />
                  {s.label}
                  <b>{shown(rows[hover]!.values[s.key])}</b>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
