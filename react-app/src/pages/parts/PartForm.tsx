/**
 * The part form (M3.2): fields grouped like the SAP views, pickers for unit, material group, class (with its
 * meaning), Use for and supplier, and live checks (port of the Python validate_row) on every key stroke.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { checkPart, ClassIndex, suggestionIssues, type PartIssue } from "../../domain/part-checks";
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
import { errorText } from "../../ui/useLoad";
import { expandLines } from "../../domain/use-for";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import type { PartLists } from "../../services/part-rules";
import { partDuplicates } from "../../services/duplicate-service";
import { savePartForm } from "../../services/parts-service";
import { hrefFor } from "../../shell/routes";
import type { DupResult } from "../../domain/duplicates";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { partLabel, takeFocusField } from "./part-format";

const REQUIRED = new Set<string>(PART_REQUIRED);
const fid = (k: string) => `pf-${k}`;

export function PartForm({
  part,
  lists,
  editable,
  admin = false,
  onSaved,
  toolbar,
  actions,
}: {
  part: RecordOf<"parts">;
  lists: PartLists;
  editable: boolean;
  /** admin correction of a created part: saving asks for a reason (M3.4) */
  admin?: boolean;
  onSaved: (p: RecordOf<"parts">) => void;
  toolbar?: (state: { dirty: boolean; errors: number }) => ReactNode;
  /** buttons in the sticky bar next to Save (M7.6): workflow, Save and next, More */
  actions?: (state: FormActionsState) => ReactNode;
}) {
  const { ds, can } = useApp();
  const formId = `part-form-${part.id}`;
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");
  const toast = useToast();
  const saved = useMemo(() => toForm(part as never), [part]);
  const [form, setForm] = useState<FormValues>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { rules } = lists;
  const check = useMemo(() => {
    const c = checkPart(form, rules);
    // a cancelled part is history: no checks to fix
    if (part.status === "cancelled") return { ...c, issues: [] };
    return { ...c, issues: [...suggestionIssues(form), ...c.issues] };
  }, [form, rules, part.status]);
  const dupSrc = lists.duplicates;
  const [mfrNo, supNo, descEn] = [form.mfr_part_no, form.manufacturer_no, form.desc_en].map(String);
  const dups = useMemo(
    () =>
      part.status === "cancelled"
        ? null
        : partDuplicates(dupSrc, part.id, { mfr_part_no: mfrNo, manufacturer_no: supNo, desc_en: descEn }),
    [dupSrc, part.id, part.status, mfrNo, supNo, descEn],
  );
  const changed = changedFields(form, saved);
  const set = (k: string, v: string | boolean) =>
    setForm((f) => {
      const next = { ...f, [k]: v };
      // typed by a person = confirmed (Python: an edited suggestion counts as checked)
      if (k === "desc_de") next.de_state = String(v).trim() ? "confirmed" : "empty";
      if (k === "desc_en") next.desc_en_suggested = false;
      return next;
    });
  const suggestion = (k: "desc_en" | "desc_de") => {
    if (k === "desc_de") return str("desc_en").trim() ? lists.translator.translate(str("desc_en")) : null;
    const de = str("desc_de").trim() || String(part.src_desc ?? "").trim();
    return de ? lists.translator.toEnglish(de) : null;
  };

  const byField = (k: string) => check.issues.filter((i) => i.field === k);
  const errors = check.issues.filter((i) => i.level === "error");
  const warnings = check.issues.filter((i) => i.level === "warning");
  // M7.6: an empty required field is "missing" (amber), not a mistake (red)
  const missing = errors.filter((i) => i.code === "required").map((i) => i.field);
  const mistakes = errors.filter((i) => i.code !== "required");
  // opened from the list at a field ("3 fields missing")
  useEffect(() => {
    const f = takeFocusField();
    if (!f) return;
    const el = document.getElementById(fid(f));
    el?.scrollIntoView({ block: "center" });
    el?.focus();
  }, []);

  let ok = true;
  let lastSaved: RecordOf<"parts"> | null = null;
  async function save(adminReason?: string): Promise<string | void> {
    ok = true;
    if (admin && adminReason === undefined) {
      setReason("");
      setAskReason(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const p = await savePartForm(
        ds,
        part,
        form,
        check.clean,
        admin ? { reason: adminReason ?? "", can } : undefined,
      );
      setForm(toForm(p as never));
      lastSaved = p;
      onSaved(p);
      toast("success", t("parts.saved", { name: partLabel(p) }));
    } catch (e) {
      ok = false;
      if (e instanceof ValidationError && admin && e.issues.some((i) => i.field === "reason"))
        return e.issues.map((i) => i.message).join(" ");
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
    if (k === "desc_en" || k === "desc_de") {
      const pending = k === "desc_de" ? form.de_state === "suggested" : form.desc_en_suggested === true;
      const sug = editable && !str(k).trim() ? suggestion(k) : null;
      return (
        <>
          <span className="hint">{t("parts.chars", { count: [...str(k).trim()].length })}</span>
          {pending && str(k).trim() ? (
            <div className="sug-box pending" data-testid={`${k}-pending`}>
              <span className="chip warning">{t("parts.sugPending")}</span>
              {editable ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      ...(k === "desc_de" ? { de_state: "confirmed" } : { desc_en_suggested: false }),
                    }))
                  }
                >
                  <Icon name="check" size={14} />
                  {t("parts.sugConfirm")}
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
                onClick={() =>
                  setForm((f) => ({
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
          <span
            key={n}
            className={i.code === "required" ? "missing-text" : i.level === "error" ? "error" : "warn-text"}
          >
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
    <>
      {toolbar?.({ dirty: changed.length > 0, errors: errors.length })}
      <form
        id={formId}
        className="part-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {admin ? (
          <p className="notice notice-row">
            <Icon name="lock" size={14} />
            {t("wf.adminNotice")}
          </p>
        ) : null}
        {part.status !== "cancelled" ? (
          <ProgressPanel missing={missing} mistakes={mistakes} warnings={warnings} />
        ) : null}
        {dups && dups.hits.length ? <DuplicatesPanel result={dups} partNames={dupSrc.partNames} /> : null}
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
                const cls = issues.some((i) => i.level === "error" && i.code !== "required")
                  ? " invalid"
                  : issues.some((i) => i.code === "required")
                    ? " missing"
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
      </form>
      {editable || actions ? (
        <div
          className={`form-actions-sticky${changed.length ? " dirty" : ""}`}
          role="region"
          aria-label={t("parts.actions")}
          data-testid="part-actions"
        >
          {changed.length ? (
            <>
              <span>{t("common.unsaved", { count: changed.length })}</span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setForm(saved)}>
                {t("common.discard")}
              </button>
            </>
          ) : null}
          <span className="spacer" />
          {editable ? (
            <button type="submit" form={formId} className="btn btn-sm" disabled={busy || !changed.length}>
              <Icon name="save" size={14} />
              {busy ? t("common.saving") : t("common.save")}
            </button>
          ) : null}
          {actions?.({
            dirty: changed.length > 0,
            busy,
            missing,
            mistakes,
            focus: (f) => {
              const el = document.getElementById(fid(f));
              el?.scrollIntoView({ block: "center" });
              el?.focus();
            },
            save: async () => {
              if (!changed.length) return part;
              // an admin correction needs its reason first: Save opens that dialog, actions wait
              if (admin) return null;
              lastSaved = null;
              try {
                await save();
              } catch (e) {
                setError(errorText(e));
                return null;
              }
              return ok ? lastSaved : null;
            },
          })}
        </div>
      ) : null}
      {askReason ? (
        <Dialog
          title={t("wf.adminTitle", { name: partLabel(part) })}
          submitLabel={t("common.save")}
          onClose={() => setAskReason(false)}
          onSubmit={() => save(reason)}
        >
          <Field label={t("wf.reason")} hint={t("wf.reasonHint.admin")} htmlFor="admin-reason">
            <textarea
              id="admin-reason"
              autoFocus
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </Dialog>
      ) : null}
    </>
  );
}

/** What the sticky bar needs from the form (M7.6). */
export interface FormActionsState {
  dirty: boolean;
  busy: boolean;
  /** required fields still empty */
  missing: string[];
  /** real mistakes (red) */
  mistakes: PartIssue[];
  focus: (field: string) => void;
  /** saves if something changed; the part as saved now (new version), null when the save failed */
  save: () => Promise<RecordOf<"parts"> | null>;
}

/** M7.6: "8 of 12 required fields filled" + a bar; only real mistakes listed in red, warnings below. */
function ProgressPanel({
  missing,
  mistakes,
  warnings,
}: {
  missing: string[];
  mistakes: PartIssue[];
  warnings: PartIssue[];
}) {
  const go = (field: string) => document.getElementById(fid(field))?.focus();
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

function DuplicatesPanel({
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
