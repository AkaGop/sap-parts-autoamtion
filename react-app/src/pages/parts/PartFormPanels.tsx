/** The two boxes above the part form (M7.6): progress with the mistakes, and possible duplicates. */
import { PART_REQUIRED, type PartIssue } from "../../domain/part-checks";
import type { DupResult } from "../../domain/duplicates";
import { PART_FIELD_DEFS } from "../../domain/part-form";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";

/** The id of a field's input in the part form (labels, focus, "show the first"). */
export const fieldId = (k: string) => `pf-${k}`;

/** M7.6: "8 of 12 required fields filled" + a bar; only real mistakes listed in red, warnings below. */
export function ProgressPanel({
  missing,
  mistakes,
  warnings,
}: {
  missing: string[];
  mistakes: PartIssue[];
  warnings: PartIssue[];
}) {
  const go = (field: string) => document.getElementById(fieldId(field))?.focus();
  const total = PART_REQUIRED.length;
  const filled = total - PART_REQUIRED.filter((f) => missing.includes(f)).length;
  const done = !missing.length && !mistakes.length;
  const item = (i: PartIssue, n: number) => (
    <li key={n}>
      <button type="button" className="link-btn" onClick={() => go(i.field)}>
        {i.code === "too_long"
          ? i.message
          : t("parts.issue", { label: PART_FIELD_DEFS[i.field]?.label ?? i.field, message: i.message })}
      </button>
    </li>
  );
  return (
    <section
      className={`progress-bar${done ? " complete" : ""}`}
      aria-label={t("parts.checks")}
      data-testid="part-checks"
    >
      <strong>{done ? t("parts.allFilled") : t("parts.progress", { filled, total })}</strong>
      <progress max={total} value={filled} aria-label={t("parts.progress", { filled, total })} />
      {mistakes.length ? (
        <div className="mistakes">
          <span>{t("parts.mistakes", { count: mistakes.length })}</span>
          <ul>{mistakes.map(item)}</ul>
        </div>
      ) : null}
      {warnings.length ? <ul className="warn-text">{warnings.map(item)}</ul> : null}
    </section>
  );
}

export function DuplicatesPanel({
  result,
  partNames,
}: {
  result: DupResult;
  partNames: ReadonlyMap<string, string>;
}) {
  return (
    <section
      className="checks-bar has-warnings dup-bar"
      aria-label={t("dup.title", { count: result.hits.length })}
      data-testid="part-duplicates"
    >
      <Icon name="alert" size={16} />
      <strong>{t("dup.title", { count: result.hits.length })}</strong>
      <span className="dup-hint">{t("dup.hint")}</span>
      <ul>
        {result.hits.map((h) => {
          const rest = h.text.slice(h.matnr.length);
          return (
            <li key={h.matnr}>
              {partNames.has(h.matnr) ? (
                // another part in the app: named by its text, not its internal id (decision 74)
                <>
                  <a href={hrefFor("parts", h.matnr)}>{partNames.get(h.matnr) || t("parts.newPartName")}</a>
                  {rest}
                </>
              ) : (
                <>
                  <span className="mono">{h.matnr}</span>
                  {rest}
                </>
              )}
            </li>
          );
        })}
        {result.more ? <li>{t("dup.more", { count: result.more })}</li> : null}
      </ul>
    </section>
  );
}
