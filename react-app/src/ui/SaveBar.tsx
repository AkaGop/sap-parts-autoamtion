/** Sticky bar shown while a form has unsaved changes: count, Discard, Save. */
import { t } from "../i18n/t";

export function SaveBar({
  count,
  busy,
  canSave,
  onDiscard,
}: {
  count: number;
  busy: boolean;
  canSave: boolean;
  onDiscard: () => void;
}) {
  if (!count) return null;
  return (
    <div className="save-bar" role="region" aria-label={t("common.unsaved", { count })}>
      <span>{t("common.unsaved", { count })}</span>
      <div className="spacer" />
      <button type="button" className="btn" disabled={busy} onClick={onDiscard}>
        {t("common.discard")}
      </button>
      <button type="submit" className="btn-primary" disabled={!canSave}>
        {busy ? t("common.saving") : t("common.save")}
      </button>
    </div>
  );
}
