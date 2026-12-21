/**
 * The part form (M3.2): fields grouped like the SAP views, pickers for unit, material group, class (with its
 * meaning), Use for and supplier, and live checks (port of the Python validate_row) on every key stroke.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { PART_REQUIRED, type PartIssue } from "../../domain/part-checks";
import { checkForm } from "../../domain/fill-table";
import { changedFields, FORM_GROUPS, PART_FIELD_DEFS, toForm, type FormValues } from "../../domain/part-form";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import type { PartLists } from "../../services/part-rules";
import { partDuplicates } from "../../services/duplicate-service";
import { savePartForm } from "../../services/parts-service";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import { partLabel, takeFocusField } from "./part-format";
import { PartFieldHelp, PartFieldInput, PartFieldLists, type PartFieldProps } from "./PartFieldInput";
import { DuplicatesPanel, fieldId, ProgressPanel } from "./PartFormPanels";

const REQUIRED = new Set<string>(PART_REQUIRED);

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
    const c = checkForm(form, rules);
    // a cancelled part is history: no checks to fix
    return part.status === "cancelled" ? { ...c, issues: [] } : c;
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
    const el = document.getElementById(fieldId(f));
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

  /** what the input of a field and its helpers need */
  const fieldProps = (k: string): PartFieldProps => ({
    field: k,
    id: fieldId(k),
    form,
    issues: byField(k),
    lists,
    source: part.src_desc,
    disabled: !editable || busy,
    onChange: setForm,
  });
  const messages = (k: string) => {
    const issues = byField(k);
    const notes = check.notes.filter((n) => n.field === k);
    const sap = check.clean[k];
    return (
      <div id={`${fieldId(k)}-msg`} className="pf-msgs">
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
                        <PartFieldInput {...fieldProps(k)} />
                        {label}
                      </label>
                    ) : (
                      <>
                        <label htmlFor={fieldId(k)}>{label}</label>
                        <PartFieldInput {...fieldProps(k)} />
                      </>
                    )}
                    <PartFieldHelp {...fieldProps(k)} editable={editable} />
                    {messages(k)}
                  </div>
                );
              })}
            </div>
          </Panel>
        ))}
        <PartFieldLists lists={lists} />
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
              const el = document.getElementById(fieldId(f));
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
