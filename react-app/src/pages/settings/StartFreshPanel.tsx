/** Settings > Data > Start fresh (M12.3): empties all work lists before go-live, after a backup and typed words. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import { backupFileName, buildBackup } from "../../services/backup-service";
import { freshState, START_FRESH_WORDS, startFresh } from "../../services/start-fresh-service";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";

export function StartFreshPanel() {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const allowed = can("settings.edit") && can("users.manage");
  const { data, error, retry } = useLoad(async () => (allowed ? freshState(ds) : null), [ds, allowed]);

  async function go() {
    setBusy(true);
    try {
      const backup = await buildBackup(ds, access.email);
      downloadBlob(
        new Blob([JSON.stringify(backup, null, 1)], { type: "application/json" }),
        backupFileName(backup),
      );
      const n = await startFresh(ds, { typed, backup, user: access.name, now: new Date() });
      setOpen(false);
      setTyped("");
      toast("success", t("fresh.done", { quotes: n.quotes, parts: n.parts }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
      retry();
    }
  }

  return (
    <Panel title={t("fresh.title")} icon="trash">
      <p className="hint group-sub">{t("fresh.sub")}</p>
      {!allowed ? (
        <p className="notice">{t("fresh.noRight")}</p>
      ) : error ? (
        <LoadFailed error={error} retry={retry} />
      ) : !data ? (
        <p className="hint">{t("common.loading")}</p>
      ) : data.p50 ? (
        <p className="notice" data-testid="fresh-p50">
          {t("fresh.p50")}
        </p>
      ) : !open ? (
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <Icon name="trash" size={15} />
          {t("fresh.start")}
        </button>
      ) : (
        <div className="restore-preview" data-testid="start-fresh">
          <p className="warn-text">
            {t("fresh.goes", { parts: data.parts, quotes: data.quotes, runs: data.runs })}
          </p>
          <p>{t("fresh.stays")}</p>
          <p>{t("fresh.backup")}</p>
          <label className="fresh-words">
            <span>{t("fresh.type", { words: START_FRESH_WORDS })}</span>
            <input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <div className="row-actions">
            <button type="button" className="btn" disabled={busy} onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busy || typed.trim() !== START_FRESH_WORDS}
              onClick={() => void go()}
            >
              {t("fresh.go")}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
