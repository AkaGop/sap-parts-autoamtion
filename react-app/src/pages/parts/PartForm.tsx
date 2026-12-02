/**
 * The part form (M3.2): fields grouped like the SAP views, pickers for unit, material group, class (with its
 * meaning), Use for and supplier, and live checks (port of the Python validate_row) on every key stroke.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { checkPart, ClassIndex, type PartIssue } from "../../domain/part-checks";
import {
  changedFields,
  FORM_GROUPS,
  PART_FIELD_DEFS,
  toForm,
  UNITS,
  type FormValues,
} from "../../domain/part-form";
import { PART_REQUIRED } from "../../domain/part-checks";
import { PART_CATEGORIES } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { expandLines } from "../../domain/use-for";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import type { PartLists } from "../../services/part-rules";
import { savePartForm } from "../../services/parts-service";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { SaveBar } from "../../ui/SaveBar";
import { useToast } from "../../ui/Toasts";

const REQUIRED = new Set<string>(PART_REQUIRED);
const fid = (k: string) => `pf-${k}`;

export function PartForm({
  part,
  lists,
  editable,
  onSaved,
}: {
  part: RecordOf<"parts">;
  lists: PartLists;
  editable: boolean;
  onSaved: (p: RecordOf<"parts">) => void;
}) {
  const { ds } = useApp();
  const toast = useToast();
  const saved = useMemo(() => toForm(part as never), [part]);
  const [form, setForm] = useState<FormValues>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { rules } = lists;
  const check = useMemo(() => checkPart(form, rules), [form, rules]);
  const changed = changedFields(form, saved);
  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const byField = (k: string) => check.issues.filter((i) => i.field === k);
  const errors = check.issues.filter((i) => i.level === "error");
  const warnings = check.issues.filter((i) => i.level === "warning");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const p = await savePartForm(ds, part, form, check.clean);
      setForm(toForm(p as never));
      onSaved(p);
      toast("success", t("parts.saved", { id: p.id }));
    } catch (e) {
      if (e instanceof ValidationError)
        setError(
          e.issues.map((i) => `${PART_FIELD_DEFS[i.field]?.label ?? i.field}: ${i.message}`).join(" "),
        );
      else if (e instanceof ConflictError) setError(t("parts.conflict"));
      else throw e;
    } finally {
      setBusy(false);
    }
  }

  const str = (k: string) => String(form[k] ?? "");
  const control = (k: string): ReactNode => {
    const d = PART_FIELD_DEFS[k]!;
    const issues = byField(k);
    const common = {
      id: fid(k),
      disabled: !editable || busy,
      "aria-invalid": issues.some((i) => i.level === "error") || undefined,
      "aria-describedby": `${fid(k)}-msg`,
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
    const list = k === "base_uom" ? "pf-units" : k === "class_name" ? "pf-classes" : undefined;
    return (
      <input
        {...common}
        className="input"
        type="text"
        list={list}
        inputMode={d.type === "number" ? "decimal" : undefined}
        autoComplete="off"
        value={str(k)}
        onChange={(e) => set(k, e.target.value)}
      />
    );
  };

  const extra = (k: string): ReactNode => {
    if (k === "desc_en" || k === "desc_de")
      return <span className="hint">{t("parts.chars", { count: [...str(k).trim()].length })}</span>;
    if (k === "class_name" && rules.classes) {
      const tips = byField(k).some((i) => i.code === "class")
        ? rules.classes.suggestions(str(k), str("desc_en"))
        : [];
      return tips.length && editable ? (
        <div className="pick-row" role="group" aria-label={t("parts.didYouMean")}>
          {tips.map((c) => (
            <button key={c} type="button" className="btn btn-sm" onClick={() => set(k, c)}>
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
          {text ? (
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
      const bad = byField(k).some((i) => i.level === "error");
      if (no && !bad) return null;
      const cands = rules.suppliers.find(str("manufacturer_name")).slice(0, 5);
      return cands.length ? (
        <div className="pick-row" role="group" aria-label={t("parts.supplierFits")}>
          {cands.map((c) => (
            <button key={c.rec.no} type="button" className="btn btn-sm" onClick={() => set(k, c.rec.no)}>
              {t("parts.supplierPick", { no: c.rec.no, name: c.rec.name, country: c.rec.country })}
            </button>
          ))}
        </div>
      ) : null;
    }
    return null;
  };

  const messages = (k: string) => {
    const issues = byField(k);
    const notes = check.notes.filter((n) => n.field === k);
    const sap = check.clean[k];
    return (
      <div id={`${fid(k)}-msg`} className="pf-msgs">
        {issues.map((i, n) => (
          <span key={n} className={i.level === "error" ? "error" : "warn-text"}>
            {i.message}
          </span>
        ))}
        {notes.map((n, i) => (
          <span key={i} className="hint">
            {n.text}
          </span>
        ))}
        {sap && !issues.some((i) => i.level === "error") ? (
          <span className="hint">{t("parts.sapGets", { value: sap })}</span>
        ) : null}
      </div>
    );
  };

  return (
    <form
      className="part-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <ChecksPanel errors={errors} warnings={warnings} />
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {FORM_GROUPS.map((g) => (
        <Panel key={g.id} title={t(`parts.group.${g.id}` as TextKey)} icon={g.icon}>
          <div className="pf-grid">
            {g.fields.map((k) => {
              const d = PART_FIELD_DEFS[k]!;
              const label =
                REQUIRED.has(k) || (k === "use_for" && rules.useForRequired) ? `${d.label} *` : d.label;
              const issues = byField(k);
              const cls = issues.some((i) => i.level === "error")
                ? " invalid"
                : issues.length
                  ? " warned"
                  : "";
              return (
                <div
                  key={k}
                  className={`pf-field${cls}${d.type === "note" ? " wide" : ""}${changed.includes(k) ? " changed" : ""}`}
                  data-field={k}
                >
                  {d.type === "bool" ? (
                    <label className="check">
                      {control(k)}
                      {label}
                    </label>
                  ) : (
                    <>
                      <label htmlFor={fid(k)}>{label}</label>
                      {control(k)}
                    </>
                  )}
                  {extra(k)}
                  {messages(k)}
                </div>
              );
            })}
          </div>
        </Panel>
      ))}
      <datalist id="pf-units">
        {UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      <datalist id="pf-classes">
        {[...(rules.classes?.entries ?? [])].map(([c, kw]) => (
          <option key={c} value={c} label={kw} />
        ))}
      </datalist>
      {editable ? (
        <SaveBar count={changed.length} busy={busy} canSave={!busy} onDiscard={() => setForm(saved)} />
      ) : null}
    </form>
  );
}

function ChecksPanel({ errors, warnings }: { errors: PartIssue[]; warnings: PartIssue[] }) {
  const go = (field: string) => document.getElementById(fid(field))?.focus();
  const all = [...errors, ...warnings];
  return (
    <section
      className={`checks-bar${errors.length ? " has-errors" : warnings.length ? " has-warnings" : " ok"}`}
      aria-label={t("parts.checks")}
      data-testid="part-checks"
    >
      <Icon name={errors.length ? "alert" : "check"} size={16} />
      <strong>
        {errors.length || warnings.length
          ? t("parts.checksCount", { errors: errors.length, warnings: warnings.length })
          : t("parts.checksOk")}
      </strong>
      {all.length ? (
        <ul>
          {all.map((i, n) => (
            <li key={n}>
              <button type="button" className="link-btn" onClick={() => go(i.field)}>
                {i.code === "required"
                  ? i.message
                  : t("parts.issue", {
                      label: PART_FIELD_DEFS[i.field]?.label ?? i.field,
                      message: i.message,
                    })}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
