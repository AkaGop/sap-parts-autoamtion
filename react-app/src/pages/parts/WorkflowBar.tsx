/** Status actions of one part (M3.4): submit, approve, send back, cancel, reopen - plus who did what. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RecordOf } from "../../domain/types";
import { ACTIONS, visibleActions, type PartAction } from "../../domain/workflow";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import type { PartLists } from "../../services/part-rules";
import { runAction } from "../../services/workflow-service";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toasts";

const ICON: Record<PartAction, string> = {
  submit: "check",
  approve: "check",
  send_back: "chevron_left",
  cancel: "close",
  reopen: "restore",
};
const when = (iso: unknown) => (iso ? String(iso).slice(0, 10) : "");

export function WorkflowBar({
  part,
  lists,
  dirty,
  errors,
  onChanged,
}: {
  part: RecordOf<"parts">;
  lists: PartLists;
  dirty: boolean;
  errors: number;
  onChanged: (p: RecordOf<"parts">) => void;
}) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const [ask, setAsk] = useState<PartAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const actions = visibleActions(part.status, can);

  async function run(action: PartAction, why?: string): Promise<string | void> {
    setBusy(true);
    try {
      const p = await runAction(ds, part, action, {
        can,
        user: access.email,
        rules: lists.rules,
        reason: why,
      });
      toast("success", t(`wf.done.${action}` as TextKey, { id: p.id }));
      onChanged(p);
    } catch (e) {
      if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
      if (e instanceof ConflictError) return t("parts.conflict");
      throw e;
    } finally {
      setBusy(false);
    }
  }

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

  if (!actions.length && !info.length) return null;
  return (
    <section className="wf-bar" aria-label={t("wf.title")} data-testid="workflow">
      {info.length ? (
        <div className="wf-info">
          {info.map((s) => (
            <span key={s} className="hint">
              {s}
            </span>
          ))}
        </div>
      ) : null}
      {actions.length ? (
        <div className="wf-actions">
          {dirty ? <span className="warn-text">{t("wf.saveFirst")}</span> : null}
          {actions.map((a) => {
            const needsChecks = ACTIONS[a].needsChecks && errors > 0;
            return (
              <button
                key={a}
                type="button"
                className={
                  a === "cancel"
                    ? "btn-danger btn-sm"
                    : a === "submit" || a === "approve"
                      ? "btn-primary btn-sm"
                      : "btn btn-sm"
                }
                disabled={busy || dirty || needsChecks}
                title={needsChecks ? t("wf.fixFirst", { count: errors }) : undefined}
                onClick={() => {
                  if (ACTIONS[a].reason) {
                    setReason("");
                    setAsk(a);
                  } else
                    void run(a).then((msg) => {
                      if (msg) toast("error", msg);
                    });
                }}
              >
                <Icon name={ICON[a]} size={14} />
                {t(`wf.action.${a}` as TextKey)}
              </button>
            );
          })}
          {actions.some((a) => ACTIONS[a].needsChecks) && errors > 0 && !dirty ? (
            <span className="warn-text">{t("wf.fixFirst", { count: errors })}</span>
          ) : null}
        </div>
      ) : null}
      {ask ? (
        <Dialog
          title={t(`wf.ask.${ask}` as TextKey, { id: part.id })}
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
    </section>
  );
}
