/**
 * Preview of one part next to the list (M7.6, decision 74): the key facts on one screen, what is missing,
 * and Edit / Open. Esc or the close button closes it; focus moves into the panel and back to the row.
 */
import { useEffect, useRef } from "react";
import type { PartRules } from "../../domain/part-checks";
import { PART_FIELD_DEFS } from "../../domain/part-form";
import { nextStep, partProgress } from "../../domain/part-progress";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { nextStepText, partCell, partLabel, STATUS_CHIP, statusLabel } from "./part-format";

const FACTS: readonly string[] = [
  "desc_de",
  "manufacturer_name",
  "mfr_part_no",
  "manufacturer_no",
  "price",
  "moq",
  "base_uom",
  "planned_deliv_time",
  "material_group",
  "class_name",
  "use_for",
  "sap_matnr",
];

export function PartPreview({
  part,
  rules,
  editable,
  onClose,
  onEdit,
}: {
  part: RecordOf<"parts">;
  rules: PartRules | null;
  editable: boolean;
  onClose: () => void;
  onEdit: (field?: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [part.id]);
  const row = part as unknown as Record<string, unknown>;
  const progress = part.status === "to_fill" && rules ? partProgress(row, rules) : null;
  const step = nextStep(row, progress);
  const name = partLabel(part);
  return (
    <aside
      ref={ref}
      className="part-preview"
      tabIndex={-1}
      aria-label={name}
      data-testid="part-preview"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <header className="part-preview-head">
        <div>
          <h2>{name}</h2>
          <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP] ?? "neutral"}`}>
            {statusLabel(part.status)}
          </span>
          <span className="hint"> {part.sap_system}</span>
        </div>
        <button type="button" className="btn-icon" aria-label={t("parts.closePreview")} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <p className="part-preview-step" data-testid="preview-step">
        <strong>{nextStepText(step)}</strong>
      </p>
      {progress?.missing.length ? (
        <p className="part-preview-missing">
          {t("parts.previewMissing", {
            list: progress.missing.map((f) => PART_FIELD_DEFS[f]?.label ?? f).join(", "),
          })}
        </p>
      ) : null}
      <dl className="part-preview-facts">
        {FACTS.map((k) => {
          const d = PART_FIELD_DEFS[k]!;
          const v = partCell(k, d.type, row[k]);
          const missing = progress?.missing.includes(k);
          return (
            <div key={k} className={missing ? "missing-fact" : undefined}>
              <dt>{d.label}</dt>
              <dd>{v || t("common.dash")}</dd>
            </div>
          );
        })}
      </dl>
      <div className="row-actions">
        {editable ? (
          <button type="button" className="btn-primary" onClick={() => onEdit(progress?.missing[0])}>
            <Icon name="edit" size={14} />
            {t("parts.edit")}
          </button>
        ) : (
          <a className="btn" href={hrefFor("parts", part.id)}>
            {t("parts.open")}
          </a>
        )}
      </div>
      <p className="hint part-preview-id">{t("parts.internalId", { id: part.id })}</p>
    </aside>
  );
}
