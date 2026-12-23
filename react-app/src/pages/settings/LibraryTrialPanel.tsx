/** Settings > Data: tries the document library (M12.9). Only there when the SharePoint actions are connected. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import { actionSource, PowerAppsLibraryClient } from "../../repositories/sharepoint/library-client";
import { tryLibrary, type TrialResult } from "../../services/library-trial";
import { Panel } from "../../ui/kit";

export function LibraryTrialPanel() {
  const { ds, can } = useApp();
  const [site, setSite] = useState("");
  const [folder, setFolder] = useState("/SAP_Documents");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<TrialResult[] | null>(null);
  const source = actionSource();
  if (!source || !ds.flows || !can("settings.edit")) return null;

  async function run() {
    setBusy(true);
    setResults(null);
    setResults(await tryLibrary(new PowerAppsLibraryClient(source!, site.trim()), folder.trim(), new Date()));
    setBusy(false);
  }

  return (
    <Panel title={t("library.title")} icon="folder">
      <p className="hint group-sub">{t("library.sub")}</p>
      <div className="audit-filters">
        <label className="audit-text-filter">
          <span>{t("library.site")}</span>
          <input value={site} onChange={(e) => setSite(e.target.value)} />
        </label>
        <label className="audit-text-filter">
          <span>{t("library.folder")}</span>
          <input value={folder} onChange={(e) => setFolder(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy || !/^https:\/\//.test(site.trim())}
          onClick={() => void run()}
        >
          {busy ? t("library.running") : t("library.run")}
        </button>
      </div>
      {results ? (
        <ul className="issue-list" data-testid="library-results">
          {results.map((r) => (
            <li key={r.step}>
              <span className={`chip ${r.ok ? "ok" : "critical"}`}>
                {t(r.ok ? "library.ok" : "library.failed")}
              </span>{" "}
              {t(`library.step.${r.step}`)} <span className="hint">{r.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
