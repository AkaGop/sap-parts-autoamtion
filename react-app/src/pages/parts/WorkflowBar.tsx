/**
 * Status of one part (M3.4, M7.6): `WorkflowInfo` shows who did what (top of the form); `WorkflowActions` sits in
 * the sticky bar - Submit / Approve / Send back / Reopen, the reason why Submit is not possible yet (click: first
 * missing field), and a More menu with Cancel part and Duplicate part (decision 74).
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RecordOf } from "../../domain/types";
import { ACTIONS, visibleActions, type PartAction } from "../../domain/workflow";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import type { PartLists } from "../../services/part-rules";
import { duplicatePart } from "../../services/parts-service";
import { runAction } from "../../services/workflow-service";
import { hrefFor } from "../../shell/routes";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import type { FormActionsState } from "./PartForm";
import { partLabel } from "./part-format";

const ICON: Record<PartAction, string> = {
  submit: "check",
  approve: "check",
  send_back: "chevron_left",
  cancel: "close",
  reopen: "restore",
};
const when = (iso: unknown) => (iso ? String(iso).slice(0, 10) : "");

export function WorkflowInfo({ part }: { part: RecordOf<"parts"> }) {
  const info: string[] = [];
  if (part.submitted_by) info.push(t("wf.submitted", { by: part.submitted_by, at: when(part.submitted_at) }));
  if (part.approved_by) info.push(t("wf.approved", { by: part.approved_by, at: when(part.approved_at) }));
  if (part.status === "cancelled" && part.cancel_reason)
    info.push(
      t("wf.cancelled", {
        by: part.cancelled_by ?? "",
        at: when(part.cancelled_at),
        reason: part.cancel_reason,
      }),
    );
  // e.g. "NEW was already in SAP, not changed" from the results file of the SAP script (decision 87)
  if (part.status === "created" && part.sap_message) info.push(t("sap.note", { message: part.sap_message }));
  if (!info.length) return null;
  return (
    <section className="wf-bar" aria-label={t("wf.title")} data-testid="workflow">
      <div className="wf-info">
        {info.map((s) => (
          <span key={s} className="hint">
            {s}
          </span>
        ))}
      </div>
    </section>
  );
}

export function WorkflowActions({
  part,
  lists,
  form,
  onChanged,
}: {
  part: RecordOf<"parts">;
  lists: PartLists;
  form: FormActionsState;
  onChanged: (p: RecordOf<"parts">) => void;
}) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const [ask, setAsk] = useState<PartAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const actions = visibleActions(part.status, can);
  const main = actions.filter((a) => a !== "cancel");
  const canDuplicate = can("parts.create");
  const name = partLabel(part);
  const blocked = form.missing.length + form.mistakes.length;

  async function run(action: PartAction, why?: string, target = part): Promise<string | void> {
    setBusy(true);
    try {
      const p = await runAction(ds, target, action, {
        can,
        user: access.email,
        rules: lists.rules,
        reason: why,
      });
      toast("success", t(`wf.done.${action}` as TextKey, { name }));
      onChanged(p);
    } catch (e) {
      if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
      if (e instanceof ConflictError) return t("parts.conflict");
      throw e;
    } finally {
      setBusy(false);
    }
  }

  async function duplicate() {
    setBusy(true);
    try {
      const copy = await duplicatePart(ds, part, can, access.email);
      toast("success", t("parts.duplicated"));
      window.location.hash = hrefFor("parts", copy.id);
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  // Cancel / Send back / Reopen ask for a reason; with unsaved changes they wait (saving would reset the form
  // and close the dialog, and the edits must not be lost silently)
  const needsReason = (a: PartAction) => !!ACTIONS[a].reason;
  const start = (a: PartAction) => {
    if (needsReason(a)) {
      setReason("");
      setAsk(a);
      return;
    }
    void (async () => {
      // unsaved changes are saved first, so Submit takes what is on the screen (and the new version)
      const target = form.dirty ? await form.save() : part;
      if (!target) return; // the form shows why the save failed
      try {
        const msg = await run(a, undefined, target);
        if (msg) toast("error", msg);
      } catch (e) {
        toast("error", errorText(e));
      }
    })();
  };

  return (
    <>
      {main.some((a) => ACTIONS[a].needsChecks) && blocked ? (
        <button
          type="button"
          className="link-btn warn-text"
          onClick={() => form.focus(form.missing[0] ?? form.mistakes[0]!.field)}
        >
          {form.missing.length
            ? t("wf.missingGo", { count: form.missing.length })
            : t("wf.fixGo", { count: form.mistakes.length })}
        </button>
      ) : null}
      {main.map((a) => (
        <button
          key={a}
          type="button"
          className={a === "submit" || a === "approve" ? "btn-primary btn-sm" : "btn btn-sm"}
          disabled={
            busy || form.busy || (ACTIONS[a].needsChecks && blocked > 0) || (needsReason(a) && form.dirty)
          }
          title={needsReason(a) && form.dirty ? t("wf.saveFirst") : undefined}
          onClick={() => start(a)}
        >
          <Icon name={ICON[a]} size={14} />
          {t(`wf.action.${a}` as TextKey)}
        </button>
      ))}
      {actions.includes("cancel") || canDuplicate ? (
        <Popover
          className="more-menu"
          buttonClass="btn btn-sm"
          label={t("parts.more")}
          button={
            <>
              {t("parts.more")}
              <Icon name="chevron_down" size={12} />
            </>
          }
        >
          <div className="more-list">
            {canDuplicate ? (
              <button
                type="button"
                className="btn btn-sm"
                data-close
                disabled={busy || form.dirty}
                title={form.dirty ? t("wf.saveFirst") : undefined}
                onClick={() => void duplicate()}
              >
                <Icon name="copy" size={14} />
                {t("parts.duplicate")}
              </button>
            ) : null}
            {actions.includes("cancel") ? (
              <button
                type="button"
                className="btn-danger btn-sm"
                data-close
                disabled={busy || form.dirty}
                title={form.dirty ? t("wf.saveFirst") : undefined}
                onClick={() => start("cancel")}
              >
                <Icon name="close" size={14} />
                {t("wf.action.cancel")}
              </button>
            ) : null}
          </div>
        </Popover>
      ) : null}
      {ask ? (
        <Dialog
          title={t(`wf.ask.${ask}` as TextKey, { name })}
          submitLabel={t(`wf.action.${ask}` as TextKey)}
          danger={ask === "cancel"}
          onClose={() => setAsk(null)}
          onSubmit={() => run(ask, reason)}
        >
          <Field label={t("wf.reason")} hint={t(`wf.reasonHint.${ask}` as TextKey)} htmlFor="wf-reason">
            <textarea
              id="wf-reason"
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
