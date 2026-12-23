/**
 * The parts of one SAP run: description, part number, SAP number, NEW, UNV, time, status. A click on a part opens
 * its details: what to check, the duplicate search, the seconds per step, and what can be done by hand.
 */
import { Fragment, useState } from "react";
import { useApp } from "../../app/AppContext";
import { isCheck, type Finding, type LogInfo } from "../../domain/sap-log";
import { needsCheck, type MonitorRow } from "../../domain/sap-monitor";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";

type Part = RecordOf<"parts">;

/** Rows shown at first; "Show more" adds as many again. */
const PAGE = 100;
const COLS = 7;

const dash = () => t("common.dash");
const say = (f: Finding) => t(`monitor.find.${f.k}`, { v: f.v ?? "" });

function status(r: MonitorRow): { text: string; chip: string } {
  if (r.outcome === "created")
    return needsCheck(r)
      ? { text: t("monitor.out.check"), chip: "warning" }
      : { text: t("monitor.out.created"), chip: "ok" };
  if (!r.last) return { text: t("monitor.out.again"), chip: "neutral" };
  const chip = { waiting: "neutral", duplicate: "warning", failed: "critical" }[r.outcome];
  return { text: t(`monitor.out.${r.outcome}`), chip };
}

/** NEW / UNV in words: Created, Already there, Failed, Not done. */
function step(r: MonitorRow, which: "new" | "unv"): string {
  if (r.outcome !== "created" || r.by_hand) return dash();
  if (r.findings.some((f) => f.k === (which === "new" ? "thereNew" : "thereUnv")))
    return t("monitor.step.there");
  const v = r[which].toUpperCase();
  return t(v === "OK" ? "monitor.step.ok" : v ? "monitor.step.failed" : "monitor.step.open");
}

export function RunTable({
  rows,
  info,
  parts,
  onEnter,
  onNotCreated,
}: {
  rows: MonitorRow[];
  info: LogInfo | null;
  parts: ReadonlyMap<string, Part>;
  onEnter: (p: Part) => void;
  onNotCreated: (p: Part) => void;
}) {
  const { can } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const list = (title: string, found: Finding[]) =>
    found.length ? (
      <>
        <h3>{title}</h3>
        <ul>
          {found.map((f) => (
            <li key={`${f.k}${f.v ?? ""}`}>{say(f)}</li>
          ))}
        </ul>
      </>
    ) : null;

  const detail = (r: MonitorRow) => {
    const part = parts.get(r.part_id);
    const log = info?.parts[r.part_id];
    const check = r.findings.filter(isCheck);
    const waiting = r.outcome === "waiting" && r.last;
    return (
      <>
        <div className="monitor-detail-grid">
          <div>
            {waiting ? <p className="hint">{t("monitor.waitingHint")}</p> : null}
            {list(t("monitor.toCheck"), check)}
            {/* a later step failed: what SAP said is one of the findings already */}
            {r.outcome === "failed" || r.outcome === "duplicate" ? (
              <>
                <h3>{t("monitor.said")}</h3>
                <p>{r.message || dash()}</p>
                {r.outcome === "failed" && r.last ? <p className="hint">{t("monitor.retry")}</p> : null}
              </>
            ) : null}
            {r.outcome === "created" && !needsCheck(r) ? (
              <>
                <h3>{t("monitor.toCheck")}</h3>
                <p>{t("monitor.nothing")}</p>
              </>
            ) : null}
            {list(
              t("monitor.notes"),
              r.findings.filter((f) => !isCheck(f)),
            )}
            {r.by_hand ? <p className="hint">{t("monitor.byHand")}</p> : null}
          </div>
          {waiting || r.by_hand ? null : (
            <div>
              <h3>{t("monitor.searches")}</h3>
              {log?.searches.length ? (
                <ul data-testid="monitor-searches">
                  {log.searches.map(([what, hits]) => (
                    <li key={`${what}${hits}`}>
                      <span className="mono">{what}</span> {t("monitor.hits", { count: hits })}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">{t("monitor.searchesNone")}</p>
              )}
              {log && Object.keys(log.steps).length ? (
                <>
                  <h3>{t("monitor.times")}</h3>
                  <ul>
                    {Object.entries(log.steps).map(([name, s]) => (
                      <li key={name}>
                        {name} {t("monitor.seconds", { seconds: s.toFixed(1) })}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          )}
        </div>
        {part ? (
          <div className="btn-row">
            {waiting ? (
              <a className="btn btn-sm" href={hrefFor("sap", part.id)} title={t("monitor.valuesTitle")}>
                {t("monitor.values")}
              </a>
            ) : null}
            {waiting && can("sap.enter_number") ? (
              <>
                <button type="button" className="btn btn-sm" onClick={() => onEnter(part)}>
                  {t("sap.enterNumber")}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onNotCreated(part)}>
                  {t("sap.notCreated")}
                </button>
              </>
            ) : null}
            <a className="btn btn-sm" href={hrefFor("parts", part.id)}>
              {t("monitor.openPart")}
            </a>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <>
      <div className="table-wrap">
        <table className="grid ref-grid" data-testid="monitor-list">
          <thead>
            <tr>
              <th scope="col">{t("dash.col.part")}</th>
              <th scope="col">{t("monitor.col.partNo")}</th>
              <th scope="col">{t("monitor.col.matnr")}</th>
              <th scope="col">{t("monitor.col.new")}</th>
              <th scope="col">{t("monitor.col.unv")}</th>
              <th scope="col" className="num">
                {t("monitor.col.time")}
              </th>
              <th scope="col">{t("monitor.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((r) => {
              const s = status(r);
              const shown = open === r.part_id;
              return (
                <Fragment key={r.part_id}>
                  {/* the button is for the keyboard; a click anywhere in the line does the same */}
                  <tr className="monitor-row" onClick={() => setOpen(shown ? null : r.part_id)}>
                    <td className="monitor-name">
                      <button type="button" aria-expanded={shown}>
                        <span className="monitor-turn">
                          <Icon name="chevron_right" size={12} />
                        </span>
                        {r.name}
                      </button>
                    </td>
                    <td>{r.part_no && r.part_no !== r.name ? r.part_no : dash()}</td>
                    <td className="mono nowrap">{r.matnr || dash()}</td>
                    <td className="nowrap">{step(r, "new")}</td>
                    <td className="nowrap">{step(r, "unv")}</td>
                    <td className="num nowrap">
                      {r.seconds === null ? dash() : t("monitor.seconds", { seconds: Math.round(r.seconds) })}
                    </td>
                    <td className="nowrap">
                      <span className={`chip ${s.chip}`}>{s.text}</span>
                    </td>
                  </tr>
                  {shown ? (
                    <tr data-testid="monitor-detail">
                      <td className="monitor-detail" colSpan={COLS}>
                        {detail(r)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > limit ? (
        <button type="button" className="btn btn-sm" onClick={() => setLimit(limit + PAGE)}>
          {t("monitor.more", { count: Math.min(PAGE, rows.length - limit) })}
        </button>
      ) : null}
    </>
  );
}
