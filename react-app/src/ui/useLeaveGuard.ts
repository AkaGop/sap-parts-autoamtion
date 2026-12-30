/** Asks before typed values are lost: by a link to another page of the app, or by closing the tab. */
import { useEffect } from "react";
import { t } from "../i18n/t";
import { useConfirm } from "./Confirm";

export function useLeaveGuard(dirty: boolean) {
  const confirm = useConfirm();
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (!link || link.target || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      void confirm({ message: t("table.leave"), action: t("table.leaveYes"), danger: true }).then((yes) => {
        if (yes) window.location.hash = link.hash;
      });
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, confirm]);
}
