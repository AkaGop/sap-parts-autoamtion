/** Under a log: how far back it is loaded, and the button for older entries (M13.1). */
import { t } from "../../i18n/t";
import type { useNewest } from "./useNewest";

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export function LoadOlder({ log }: { log: ReturnType<typeof useNewest> }) {
  const last = log.rows?.at(-1);
  if (!log.older || !last) return null;
  return (
    <p className="log-older">
      <span className="hint">
        {t("log.backTo", { count: log.rows!.length, date: day.format(new Date(last.at)) })}
      </span>{" "}
      <button type="button" className="btn btn-sm" disabled={log.busy} onClick={log.older}>
        {log.busy ? t("common.loading") : t("log.older")}
      </button>
    </p>
  );
}
