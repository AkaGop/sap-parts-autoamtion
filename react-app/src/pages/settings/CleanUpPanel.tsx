/** Settings > Data: delete parts whose quote is gone (left from earlier deletes). Created parts never go. */
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import { cleanUpParts, partsWithoutQuote } from "../../services/work-data-service";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";

export function CleanUpPanel() {
  const { ds, can } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      partsWithoutQuote(ds).then(
        (p) => setCount(p.length),
        (e: unknown) => toast("error", errorText(e)),
      ),
    [ds, toast],
  );
  useEffect(() => void load(), [load]);

  async function clean() {
    if (!count) return;
    const ok = await confirm({
      message: t("data.cleanConfirm", { count }),
      action: t("data.clean"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      toast("success", t("data.cleaned", { count: await cleanUpParts(ds, can) }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
      await load();
    }
  }

  return (
    <Panel title={t("data.cleanTitle")} icon="trash">
      <p className="hint group-sub">{t("data.cleanSub")}</p>
      {count === null ? (
        <p className="hint">{t("common.loading")}</p>
      ) : !count ? (
        <p className="hint" data-testid="clean-count">
          {t("data.cleanNone")}
        </p>
      ) : (
        <>
          <p data-testid="clean-count">{t("data.cleanCount", { count })}</p>
          {can("settings.edit") ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void clean()}>
              <Icon name="trash" size={15} />
              {t("data.clean")}
            </button>
          ) : (
            <p className="notice">{t("common.readOnly")}</p>
          )}
        </>
      )}
    </Panel>
  );
}
