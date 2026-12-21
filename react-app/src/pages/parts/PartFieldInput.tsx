/**
 * One field of a part: its input, the helpers under it (suggested texts, classes, lines, suppliers) and the lists it
 * picks from. Used by the part page and by the fill table, so both work the same way.
 */
import type { ReactNode } from "react";
import { ClassIndex, type PartIssue } from "../../domain/part-checks";
import { PART_FIELD_DEFS, setField, UNITS, type FormValues } from "../../domain/part-form";
import { PART_CATEGORIES } from "../../domain/schema";
import { expandLines } from "../../domain/use-for";
import { t, type TextKey } from "../../i18n/t";
import type { PartLists } from "../../services/part-rules";
import { Icon } from "../../ui/Icon";
import { ClassPicker } from "./ClassPicker";

export interface PartFieldProps {
  field: string;
  id: string;
  form: FormValues;
  /** the findings of this field */
  issues: readonly PartIssue[];
  lists: PartLists;
  /** the description as it was in the quote */
  source?: string | null;
  disabled?: boolean;
  /** only where no <label> stands next to the input (table) */
  label?: string;
  onChange: (change: (f: FormValues) => FormValues) => void;
}

export function PartFieldInput({
  field: k,
  id,
  form,
  issues,
  lists,
  disabled,
  label,
  onChange,
}: PartFieldProps): ReactNode {
  const d = PART_FIELD_DEFS[k]!;
  const str = (f: string) => String(form[f] ?? "");
  const set = (f: string, v: string | boolean) => onChange((x) => setField(x, f, v));
  const common = {
    id,
    disabled,
    "aria-invalid": issues.some((i) => i.level === "error") || undefined,
    "aria-describedby": `${id}-msg`,
    "aria-label": label,
  };
  if (d.type === "bool")
    return (
      <input
        type="checkbox"
        {...common}
        checked={form[k] === true}
        onChange={(e) => set(k, e.target.checked)}
      />
    );
  if (d.type === "note")
    return (
      <textarea
        {...common}
        className="input"
        rows={2}
        value={str(k)}
        onChange={(e) => set(k, e.target.value)}
      />
    );
  if (k === "part_category" || k === "material_group") {
    const opts: [string, string][] =
      k === "part_category"
        ? PART_CATEGORIES.map((c) => [c, c])
        : [...lists.materialGroups].map(([c, m]) => [c, `${c} - ${m}`]);
    if (str(k) && !opts.some(([v]) => v === str(k))) opts.unshift([str(k), str(k)]);
    return (
      <select {...common} className="input" value={str(k)} onChange={(e) => set(k, e.target.value)}>
        <option value="">{t("ref.choose")}</option>
        {opts.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    );
  }
  if (k === "class_name")
    return (
      <ClassPicker
        {...common}
        value={str(k)}
        description={str("desc_en")}
        other={() => lists.translator.toEnglish(str("desc_de")).text}
        classes={lists.classTips}
        onPick={(v) => set(k, v)}
      />
    );
  return (
    <input
      {...common}
      className="input"
      type="text"
      list={k === "base_uom" ? "pf-units" : undefined}
      inputMode={d.type === "number" ? "decimal" : undefined}
      autoComplete="off"
      value={str(k)}
      onChange={(e) => set(k, e.target.value)}
    />
  );
}

export function PartFieldHelp({
  field: k,
  form,
  issues,
  lists,
  source,
  disabled,
  editable = true,
  compact = false,
  onChange,
}: PartFieldProps & {
  editable?: boolean;
  /** in the table: only what there is to click */
  compact?: boolean;
}): ReactNode {
  const { rules } = lists;
  const str = (f: string) => String(form[f] ?? "");
  const set = (f: string, v: string | boolean) => onChange((x) => setField(x, f, v));
  const suggestion = () => {
    if (k === "desc_de") return str("desc_en").trim() ? lists.translator.translate(str("desc_en")) : null;
    const de = str("desc_de").trim() || String(source ?? "").trim();
    return de ? lists.translator.toEnglish(de) : null;
  };
  if (k === "desc_en" || k === "desc_de") {
    const pending = k === "desc_de" ? form.de_state === "suggested" : form.desc_en_suggested === true;
    const sug = editable && !str(k).trim() ? suggestion() : null;
    return (
      <>
        {compact ? null : (
          <span className="hint">{t("parts.chars", { count: [...str(k).trim()].length })}</span>
        )}
        {pending && str(k).trim() ? (
          <div className="sug-box pending" data-testid={`${k}-pending`}>
            <span className="chip warning">{t(compact ? "table.suggested" : "parts.sugPending")}</span>
            {editable ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={disabled}
                onClick={() =>
                  onChange((f) => ({
                    ...f,
                    ...(k === "desc_de" ? { de_state: "confirmed" } : { desc_en_suggested: false }),
                  }))
                }
              >
                <Icon name="check" size={14} />
                {t(compact ? "common.ok" : "parts.sugConfirm")}
              </button>
            ) : null}
          </div>
        ) : null}
        {sug?.text ? (
          <div className="sug-box" data-testid={`${k}-suggestion`}>
            <span className="sug-text">
              {t("parts.sugText", {
                text: sug.text,
                source: t(`parts.sugSource.${sug.source}` as TextKey),
              })}
            </span>
            {sug.note ? <span className="hint">{sug.note}</span> : null}
            <button
              type="button"
              className="btn btn-sm"
              disabled={disabled}
              onClick={() =>
                onChange((f) => ({
                  ...f,
                  [k]: sug.text,
                  ...(k === "desc_de" ? { de_state: "suggested" } : { desc_en_suggested: true }),
                }))
              }
            >
              {t("parts.sugUse")}
            </button>
          </div>
        ) : null}
      </>
    );
  }
  if (k === "class_name" && rules.classes) {
    const empty = !str(k).trim();
    const tips = empty
      ? lists.classTips
          .suggest(str("desc_en"), lists.translator.toEnglish(str("desc_de")).text)
          .map((x) => x.class_name)
          // the class field itself has the others
          .slice(0, compact ? 1 : 3)
      : issues.some((i) => i.code === "class")
        ? rules.classes.suggestions(str(k), str("desc_en"))
        : [];
    const label = t(empty ? "parts.classTips" : "parts.didYouMean");
    return tips.length && editable ? (
      <div className="pick-row" role="group" aria-label={label} data-testid="class-tips">
        {compact ? null : <span className="hint">{label}</span>}
        {tips.map((c) => (
          <button key={c} type="button" className="btn btn-sm" disabled={disabled} onClick={() => set(k, c)}>
            {ClassIndex.pickText(c, rules.classes!.keyword(c))}
          </button>
        ))}
      </div>
    ) : null;
  }
  if (k === "use_for") {
    const text = expandLines(str(k), rules.toolLines).join(", ");
    return (
      <>
        {text && !compact ? (
          <span className="hint">
            {t("parts.useForSap", {
              text,
              count: [...text].length,
              max: rules.useForMax || "-",
            })}
          </span>
        ) : null}
        {editable ? (
          <select
            className="input pick-add"
            disabled={disabled}
            aria-label={t("parts.addLine")}
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v)
                set(
                  k,
                  str(k).trim()
                    ? `${str(k)
                        .trim()
                        .replace(/[;,]\s*$/, "")}; ${v}`
                    : v,
                );
            }}
          >
            <option value="">{t("parts.addLine")}</option>
            {lists.lineCodes.map((l) => (
              <option key={l.code} value={l.code}>
                {l.meaning ? `${l.code} - ${l.meaning}` : l.code}
              </option>
            ))}
          </select>
        ) : null}
      </>
    );
  }
  if (k === "manufacturer_no" && rules.suppliers && editable) {
    const no = str(k).trim();
    const bad = issues.some((i) => i.level === "error");
    if (no && !bad) return null;
    const cands = rules.suppliers.find(str("manufacturer_name")).slice(0, 5);
    return cands.length ? (
      <div className="pick-row" role="group" aria-label={t("parts.supplierFits")}>
        {cands.map((c) => (
          <button
            key={c.rec.no}
            type="button"
            className="btn btn-sm"
            disabled={disabled}
            onClick={() => set(k, c.rec.no)}
          >
            {t("parts.supplierPick", { no: c.rec.no, name: c.rec.name, country: c.rec.country })}
          </button>
        ))}
      </div>
    ) : null;
  }
  return null;
}

/** The units the unit input offers; once per page. */
export function PartFieldLists() {
  return (
    <datalist id="pf-units">
      {UNITS.map((u) => (
        <option key={u} value={u} />
      ))}
    </datalist>
  );
}
