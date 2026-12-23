/** Training only: says on every page that nothing is real, and loads or resets the data to practise with. */
import { useState } from "react";
import { useApp } from "../app/AppContext";
import { t } from "../i18n/t";
import { fetchSeed } from "../seed/load-seed";
import { hasTrainingData, resetTraining } from "../services/training-service";
import { useConfirm } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { useToast } from "../ui/Toasts";
import { errorText, useLoad } from "../ui/useLoad";
import { hrefFor } from "./routes";

export function TrainingBanner({ onReset }: { onReset: () => void }) {
  const { ds, refreshAccess } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const data = useLoad(() => hasTrainingData(ds), [ds]);
  if (!ds.training) return null;

  async function load() {
    if (await hasTrainingData(ds)) {
      const sure = await confirm({
        message: t("training.resetSure"),
        action: t("training.reset"),
        danger: true,
      });
      if (!sure) return;
    }
    setBusy(true);
    try {
      await resetTraining(ds, fetchSeed);
      await refreshAccess();
      toast("success", t("training.loaded"));
      onReset();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
      data.retry();
    }
  }

  return (
    <div
      className="training-banner"
      role="region"
      aria-label={t("training.label")}
      data-testid="training-banner"
    >
      <Icon name="alert" size={16} />
      <strong>{t("training.banner")}</strong>
      <a href={hrefFor("help", "training")}>{t("training.exercise")}</a>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() => void load().catch((e: unknown) => toast("error", errorText(e)))}
      >
        {busy ? t("common.loading") : t(data.data ? "training.reset" : "training.load")}
      </button>
    </div>
  );
}
