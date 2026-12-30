/**
 * "Are you sure?" in the app's own dialog instead of window.confirm: the browser's pop-ups can be blocked when the
 * app runs inside Power Apps (an iframe), and they cannot be styled or read out like the rest of the app.
 * Usage: `const confirm = useConfirm(); if (!(await confirm({ message, action, danger: true }))) return;`
 */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n/t";
import { Dialog } from "./Dialog";

export interface ConfirmOptions {
  message: string;
  /** button text, e.g. "Delete" (default: OK) */
  action?: string;
  /** red button for actions that remove or overwrite data */
  danger?: boolean;
  title?: string;
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<ConfirmFn>(() => Promise.resolve(false));
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const answer = useRef<(yes: boolean) => void>(() => {});
  const confirm = useCallback<ConfirmFn>(
    (o) =>
      new Promise<boolean>((resolve) => {
        answer.current = resolve;
        setOpen(o);
      }),
    [],
  );
  const done = (yes: boolean) => {
    setOpen(null);
    answer.current(yes);
    answer.current = () => {}; // answered once (the dialog also calls onClose after the action)
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      {open ? (
        <Dialog
          title={open.title ?? t("common.confirmTitle")}
          submitLabel={open.action ?? t("common.ok")}
          danger={open.danger}
          onClose={() => done(false)}
          onSubmit={() => done(true)}
        >
          <p data-testid="confirm-message">{open.message}</p>
        </Dialog>
      ) : null}
    </Ctx.Provider>
  );
}
