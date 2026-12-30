/** One table of the business figures: the first rows here, all of them in the Excel. */
import type { StatTable } from "../../services/stats-service";
import { t } from "../../i18n/t";
import { Empty, Panel } from "../../ui/kit";

const SHOWN = 25;
/** A wide table scrolls: with the arrow keys too. */
const scrollable = { role: "group", tabIndex: 0 };
type Kind = StatTable["columns"][number]["kind"];

export function showCell(v: string | number | null | undefined, kind?: Kind): string {
  if (v === null || v === undefined || v === "") return t("common.dash");
  if (typeof v !== "number") return v;
  if (kind === "eur")
    return v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (kind === "percent") return t("stats.percent", { n: v });
  if (kind === "days") return t("dash.days", { n: v });
  return v.toLocaleString("en-GB");
}

export function StatTableView({
  table,
  hint,
  wide,
  limit = SHOWN,
  onPick,
}: {
  table: StatTable;
  hint?: string;
  wide?: boolean;
  /** rows shown on the page */
  limit?: number;
  /** a click on the first cell of a row */
  onPick?: (row: number) => void;
}) {
  const { columns, rows, links } = table;
  return (
    <Panel title={table.title} icon="grid" className={wide ? "dash-wide" : undefined}>
      {hint ? <p className="hint group-sub">{hint}</p> : null}
      {!rows.length ? (
        <Empty icon="inbox" title={t("stats.none")} />
      ) : (
        <div className="table-wrap" {...scrollable} aria-label={table.title}>
          <table className="grid ref-grid stats-table" data-testid={`stats-${table.key}`}>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.label} scope="col" className={c.kind ? "num" : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((r, i) => (
                <tr key={i}>
                  {columns.map((c, j) => (
                    <td key={c.label} className={c.kind ? "num" : undefined}>
                      {j === 0 && links?.[i] ? (
                        <a href={links[i]}>{showCell(r[j])}</a>
                      ) : j === 0 && onPick ? (
                        <button type="button" className="link-btn" onClick={() => onPick(i)}>
                          {showCell(r[j])}
                        </button>
                      ) : (
                        showCell(r[j], c.kind)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit ? <p className="hint">{t("stats.more", { count: rows.length - limit })}</p> : null}
    </Panel>
  );
}
