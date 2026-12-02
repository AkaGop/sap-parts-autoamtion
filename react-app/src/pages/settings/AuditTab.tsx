/** Audit log viewer (M1.4): filter by who / what / action / date / text, newest first, changes per field. */
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { AUDIT_ACTIONS, SCHEMA, type EntityName } from "../../domain/schema";
import type { AuditEntry } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { Empty, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";

const PAGE = 50;
const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "medium" });
const show = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "string" ? v : JSON.stringify(v);
const entityLabel = (e: string) => (e in SCHEMA ? SCHEMA[e as EntityName].label : e);

export function AuditTab() {
  const { ds, can } = useApp();
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [who, setWho] = useState("");
  const [what, setWhat] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!can("audit.view")) return;
    ds.repo("audit")
      .all()
      .then(
        (r) => setRows(r.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))),
        (e: unknown) => setError(errorText(e)),
      );
  }, [ds, can, reload]);

  const people = useMemo(() => [...new Set((rows ?? []).map((r) => r.by))].sort(), [rows]);
  const entities = useMemo(() => [...new Set((rows ?? []).map((r) => r.entity))].sort(), [rows]);
  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) =>
        (!who || r.by === who) &&
        (!what || r.entity === what) &&
        (!action || r.action === action) &&
        (!from || r.at.slice(0, 10) >= from) &&
        (!to || r.at.slice(0, 10) <= to) &&
        (!q ||
          `${r.summary ?? ""} ${r.record_id} ${JSON.stringify(r.changes ?? "")}`.toLowerCase().includes(q)),
    );
  }, [rows, who, what, action, from, to, text]);

  if (!can("audit.view"))
    return (
      <div className="panel">
        <div className="panel-body">
          <Empty icon="lock" title={t("audit.title")} text={t("audit.noRight")} />
        </div>
      </div>
    );
  if (error)
    return (
      <LoadFailed
        error={error}
        retry={() => {
          setError(null);
          setReload((n) => n + 1);
        }}
      />
    );
  if (!rows) return <p className="hint">{t("common.loading")}</p>;

  const reset = () => {
    setWho("");
    setWhat("");
    setAction("");
    setFrom("");
    setTo("");
    setText("");
  };
  return (
    <Panel title={t("audit.title")} icon="activity">
      <p className="hint group-sub">{t("audit.sub")}</p>
      <div className="audit-filters" role="group" aria-label={t("audit.filters")}>
        <label>
          <span>{t("audit.who")}</span>
          <select
            value={who}
            onChange={(e) => {
              setWho(e.target.value);
              setShown(PAGE);
            }}
          >
            <option value="">{t("audit.all")}</option>
            {people.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("audit.what")}</span>
          <select
            value={what}
            onChange={(e) => {
              setWhat(e.target.value);
              setShown(PAGE);
            }}
          >
            <option value="">{t("audit.all")}</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {entityLabel(e)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("audit.action")}</span>
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setShown(PAGE);
            }}
          >
            <option value="">{t("audit.all")}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`audit.action.${a}` as TextKey)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("audit.from")}</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span>{t("audit.to")}</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="audit-text-filter">
          <span>{t("common.search")}</span>
          <input
            type="search"
            value={text}
            placeholder={t("audit.searchHint")}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button type="button" className="btn btn-sm" onClick={reset}>
          {t("audit.clear")}
        </button>
      </div>
      <p className="hint" aria-live="polite">
        {t("audit.count", { count: filtered.length, total: rows.length })}
      </p>
      {filtered.length === 0 ? (
        <Empty icon="search" title={t("audit.none")} />
      ) : (
        <ol className="audit-list">
          {filtered.slice(0, shown).map((r) => {
            const changes = Object.entries((r.changes ?? {}) as Record<string, [unknown, unknown]>);
            return (
              <li key={r.id} className="audit-item" data-action={r.action}>
                <span className="audit-ts">{fmt.format(new Date(r.at))}</span>
                <div className="audit-main">
                  <div className="audit-line">
                    <span className={`chip action-${r.action}`}>
                      {t(`audit.action.${r.action}` as TextKey)}
                    </span>
                    <strong>{entityLabel(r.entity)}</strong>
                    <span className="audit-summary">{r.summary}</span>
                  </div>
                  <div className="audit-by">{t("audit.byLine", { by: r.by, id: r.record_id })}</div>
                  {changes.length ? (
                    <>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        aria-expanded={open === r.id}
                        onClick={() => setOpen(open === r.id ? null : r.id)}
                      >
                        {t("audit.changes", { count: changes.length })}
                      </button>
                      {open === r.id ? (
                        <table className="grid audit-changes">
                          <thead>
                            <tr>
                              <th scope="col">{t("audit.field")}</th>
                              <th scope="col">{t("audit.before")}</th>
                              <th scope="col">{t("audit.after")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {changes.map(([f, [a, b]]) => (
                              <tr key={f}>
                                <td className="mono">{f}</td>
                                <td className="mono old">{show(a)}</td>
                                <td className="mono new">{show(b)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {filtered.length > shown ? (
        <button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>
          {t("audit.more", { count: Math.min(PAGE, filtered.length - shown) })}
        </button>
      ) : null}
    </Panel>
  );
}
