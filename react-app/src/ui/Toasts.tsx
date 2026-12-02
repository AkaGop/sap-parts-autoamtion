/** Toast messages with ABF markup (.toasts / .toast), as a React context. */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n/t";
import { Icon } from "./Icon";

export type ToastKind = "success" | "error" | "warning" | "info";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}
type ToastFn = (kind: ToastKind, message: string) => void;

const Ctx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(Ctx);

const ICON: Record<ToastKind, string> = { success: "check", error: "alert", warning: "alert", info: "info" };
const TIMEOUT = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const toast = useCallback<ToastFn>(
    (kind, message) => {
      const id = next.current++;
      setItems((xs) => [...xs.slice(-3), { id, kind, message }]);
      if (kind !== "error") setTimeout(() => dismiss(id), TIMEOUT);
    },
    [dismiss],
  );
  const value = useMemo(() => toast, [toast]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((x) => (
          <div key={x.id} className={`toast ${x.kind}`} role={x.kind === "error" ? "alert" : undefined}>
            <Icon name={ICON[x.kind]} size={18} />
            <div className="toast-text">
              <div>{x.message}</div>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label={t("common.dismiss")}
              onClick={() => dismiss(x.id)}
            >
              <Icon name="close" size={14} />
            </button>
            {x.kind !== "error" ? (
              <div className="toast-progress" style={{ animationDuration: `${TIMEOUT}ms` }} />
            ) : null}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
