/** Modal dialog on the native <dialog> element (ported from ABF Tracker ui/Dialog.tsx): Esc closes, one error line. */
import { errorText } from "./errors";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n/t";
import { Icon } from "./Icon";

interface DialogProps {
  title: string;
  onClose: () => void;
  /** Return an error message to keep the dialog open, or nothing on success. May be async. */
  onSubmit?: () => Promise<string | void> | string | void;
  submitLabel?: string;
  danger?: boolean;
  wide?: boolean;
  children: ReactNode;
}

export function Dialog({ title, onClose, onSubmit, submitLabel, danger, wide, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dlg = ref.current;
    // the element that opened the dialog gets focus back when it closes (React removes the dialog first, so the
    // browser's own focus return does not happen)
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dlg && !dlg.open) dlg.showModal?.();
    return () => {
      dlg?.close?.();
      setTimeout(() => {
        if (opener?.isConnected && !document.querySelector("dialog[open]")) opener.focus();
      }, 0);
    };
  }, []);
  async function submit() {
    if (!onSubmit) return onClose();
    setBusy(true);
    setError(null);
    try {
      const msg = await onSubmit();
      if (msg) setError(msg);
      else onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className={`modal${wide ? " wide" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn-icon" aria-label={t("common.close")} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">
          {children}
          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}
        </div>
        <div className="modal-foot">
          {/* a dialog without an action only informs: one Close button, nothing to cancel */}
          <button type="button" className={onSubmit ? "btn" : "btn-primary"} onClick={onClose}>
            {onSubmit ? t("common.cancel") : t("common.close")}
          </button>
          {onSubmit ? (
            <button type="submit" className={danger ? "btn-danger" : "btn-primary"} disabled={busy}>
              {busy ? t("common.saving") : (submitLabel ?? t("common.saveShort"))}
            </button>
          ) : null}
        </div>
      </form>
    </dialog>
  );
}

/** Label + control + hint, ABF .field markup. */
export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
