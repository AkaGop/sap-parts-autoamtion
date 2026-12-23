/** Settings -> Data on SharePoint (M7.4, decision 72): load the start data into the lists that are still empty. */
import { errorText } from "../../ui/errors";
import { useEffect, useState } from "react";
import { useConfirm } from "../../ui/Confirm";
import { useApp } from "../../app/AppContext";
import { SCHEMA, type EntityName } from "../../domain/schema";
import { t } from "../../i18n/t";
import { fetchSeed } from "../../seed/load-seed";
import type { SeedFile } from "../../seed/seed-format";
import { loadStartData, START_LISTS, startDataMissing } from "../../seed/start-data";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";

export function StartDataPanel({ loadSeed = fetchSeed }: { loadSeed?: () => Promise<SeedFile> }) {
  const { ds, can, access, refreshAccess } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [missing, setMissing] = useState<EntityName[] | null>(null);
  const [busy, setBusy] = useState<EntityName | "start" | null>(null);

  useEffect(() => {
    let live = true;
    startDataMissing(ds).then(
      (m) => live && setMissing(m),
      (e: unknown) => live && toast("error", errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [ds, toast]);

  const lists = (missing ?? []).map((e) => SCHEMA[e].label).join(", ");

  async function load() {
    setBusy("start");
    try {
      const seed = await loadSeed();
      if (!(await confirm({ message: t("data.startConfirm", { lists }), action: t("data.startShort") })))
        return;
      const n = await loadStartData(ds, seed, access, (e) => setBusy(e));
      setMissing(await startDataMissing(ds));
      await refreshAccess();
      toast("success", t("data.startDone", { count: n }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title={t("data.startTitle")} icon="upload">
      <p className="hint group-sub">{t("data.startSub")}</p>
      {missing && missing.length < START_LISTS.length ? (
        <p className="notice" data-testid="start-missing">
          {missing.length ? t("data.startMissing", { lists }) : t("data.startComplete")}
        </p>
      ) : null}
      <button
        type="button"
        className="btn-primary"
        disabled={!missing?.length || !!busy || !can("settings.edit") || !can("users.manage")}
        onClick={() => void load()}
      >
        <Icon name="upload" size={15} />
        {t("data.startLoad")}
      </button>
      {busy && busy !== "start" ? (
        <p className="hint" role="status">
          {t("data.startBusy", { list: SCHEMA[busy].label })}
        </p>
      ) : null}
    </Panel>
  );
}
