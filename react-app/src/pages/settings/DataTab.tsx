/** Data (M1.4): download a JSON backup of everything; restore one after a full check + preview; start data (M7.4). */
import { errorText } from "../../ui/errors";
import { useState } from "react";
import { useConfirm } from "../../ui/Confirm";
import { useApp } from "../../app/AppContext";
import { BACKUP_ENTITIES, SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import {
  backupFileName,
  buildBackup,
  countOf,
  parseBackup,
  restoreBackup,
  type Backup,
} from "../../services/backup-service";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { CleanUpPanel } from "./CleanUpPanel";
import { LibraryTrialPanel } from "./LibraryTrialPanel";
import { OutsidePanel } from "./OutsidePanel";
import { StartDataPanel } from "./StartDataPanel";
import { StartFreshPanel } from "./StartFreshPanel";

export function DataTab() {
  const { ds, can, access, refreshAccess } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const editable = can("settings.edit");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{
    name: string;
    backup?: Backup;
    issues?: string[];
    current?: Record<string, number>;
  } | null>(null);

  async function download() {
    setBusy(true);
    try {
      const b = await buildBackup(ds, access.email);
      downloadBlob(new Blob([JSON.stringify(b, null, 1)], { type: "application/json" }), backupFileName(b));
      const total = Object.values(countOf(b)).reduce((x, y) => x + y, 0);
      toast("success", t("data.downloaded", { count: total }));
    } finally {
      setBusy(false);
    }
  }

  async function choose(f: File) {
    const res = parseBackup(await f.text());
    if (!res.ok) return setFile({ name: f.name, issues: res.issues });
    const current: Record<string, number> = {};
    for (const e of BACKUP_ENTITIES) current[e] = await ds.repo(e).count();
    setFile({ name: f.name, backup: res.backup, current });
  }

  async function restore() {
    if (!file?.backup) return;
    const sure = await confirm({
      message: t("data.restoreConfirm"),
      action: t("data.restoreShort"),
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      const n = await restoreBackup(ds, file.backup, access);
      setFile(null);
      await refreshAccess();
      toast("success", t("data.restored", { count: n }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const counts = file?.backup ? countOf(file.backup) : null;
  return (
    <>
      {ds.backend === "sharepoint" ? <StartDataPanel /> : null}
      <Panel title={t("data.backupTitle")} icon="download">
        <p className="hint group-sub">{t("data.backupSub")}</p>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || !editable}
          onClick={() => void download()}
        >
          <Icon name="download" size={15} />
          {t("data.download")}
        </button>
        {!editable ? <p className="notice">{t("common.readOnly")}</p> : null}
      </Panel>
      <OutsidePanel />
      <LibraryTrialPanel />
      <CleanUpPanel />
      <StartFreshPanel />
      <Panel title={t("data.restoreTitle")} icon="restore">
        <p className="hint group-sub">{ds.replaceAll ? t("data.restoreSub") : t("data.restoreLocalOnly")}</p>
        {ds.replaceAll && editable && can("users.manage") ? (
          <label className="btn file-btn">
            <Icon name="folder" size={15} />
            {t("data.choose")}
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void choose(f);
              }}
            />
          </label>
        ) : null}
        {file?.issues ? (
          <div className="form-error" role="alert">
            <strong>{t("data.invalid", { file: file.name })}</strong>
            <ul className="issue-list">
              {file.issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {file?.backup && counts ? (
          <div className="restore-preview">
            <p>
              {t("data.preview", {
                file: file.name,
                at: new Date(file.backup.created_at).toLocaleString("en-GB"),
                by: file.backup.created_by,
              })}
            </p>
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">{t("data.colList")}</th>
                    <th scope="col" className="num">
                      {t("data.colNow")}
                    </th>
                    <th scope="col" className="num">
                      {t("data.colBackup")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {BACKUP_ENTITIES.filter((e) => counts[e] || file.current?.[e]).map((e) => (
                    <tr key={e} data-entity={e}>
                      <td>{SCHEMA[e].label}</td>
                      <td className="num">{file.current?.[e] ?? 0}</td>
                      <td className="num">{counts[e]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="warn-text">{t("data.replaceWarning")}</p>
            <div className="row-actions">
              <button type="button" className="btn" onClick={() => setFile(null)}>
                {t("common.cancel")}
              </button>
              <button type="button" className="btn-danger" disabled={busy} onClick={() => void restore()}>
                {t("data.restore")}
              </button>
            </div>
          </div>
        ) : null}
      </Panel>
    </>
  );
}
