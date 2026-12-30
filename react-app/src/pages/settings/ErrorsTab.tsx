/** Settings > Error log (M12.1): what went wrong, newest first, for support. */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import { Empty, Panel } from "../../ui/kit";
import { LoadFailed } from "../../ui/useLoad";
import { LoadOlder } from "./LoadOlder";
import { useNewest } from "./useNewest";

const PAGE = 50;
const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "medium" });

export function ErrorsTab() {
  const { ds, can } = useApp();
  const allowed = can("settings.edit");
  const log = useNewest("errors", allowed);
  const { rows: data, error, retry } = log;
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return (data ?? []).filter(
      (r) => !q || [r.message, r.by, r.page, r.detail].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [data, text]);

  if (!allowed)
    return (
      <Panel title={t("errors.title")} icon="alert">
        <Empty icon="lock" title={t("errors.title")} text={t("errors.noRight")} />
      </Panel>
    );
  if (error) return <LoadFailed error={error} retry={retry} />;
  if (!data) return <p className="hint">{t("common.loading")}</p>;
  return (
    <Panel title={t("errors.title")} icon="alert">
      <p className="hint group-sub">{t("errors.sub")}</p>
      {!ds.hasList("errors") ? (
        <p className="notice" data-testid="errors-missing">
          {t("errors.missing", { list: SCHEMA.errors.list })}
        </p>
      ) : null}
      <div className="audit-filters">
        <label className="audit-text-filter">
          <span>{t("common.search")}</span>
          <input
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setShown(PAGE);
            }}
          />
        </label>
      </div>
      {!rows.length ? <Empty icon="check" title={t("errors.none")} /> : null}
      <ul className="error-log">
        {rows.slice(0, shown).map((r) => (
          <li key={r.id} data-testid="error-row">
            <strong>{r.message}</strong>
            <p className="hint">
              {fmt.format(new Date(r.at))} · {r.by} · {r.page}
            </p>
            <p className="hint">
              {t("errors.version", { app: r.app_version, script: r.script_version ?? "" })}
            </p>
            {r.detail ? (
              <details>
                <summary>{t("errors.detail")}</summary>
                <pre>{r.detail}</pre>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
      {rows.length > shown ? (
        <button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>
          {t("errors.more", { count: rows.length - shown })}
        </button>
      ) : null}
      <LoadOlder log={log} />
    </Panel>
  );
}
