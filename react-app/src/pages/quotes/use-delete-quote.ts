/**
 * Delete a quote after asking (quote page, Quotes list, Parts page): every part not created in SAP goes with it.
 * With parts created in SAP the quote stays, archived (decision 111).
 */
import { useApp } from "../../app/AppContext";
import { LOCKED_STATUSES } from "../../domain/workflow";
import { t } from "../../i18n/t";
import { deleteQuote, isArchived, type Quote } from "../../services/quote-service";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import { quoteTitle } from "./quote-format";

/** Returns a function that asks, deletes and says so; true when something changed. */
export function useDeleteQuote() {
  const { ds, can, access } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  return async (q: Quote): Promise<boolean> => {
    const name = quoteTitle(q);
    try {
      const parts = await ds.repo("parts").all({ quote_id: q.id });
      const kept = parts.filter((p) => LOCKED_STATUSES.has(p.status)).length;
      const count = parts.length - kept;
      if (kept && !count && isArchived(q)) {
        toast("info", t("quotes.deleteNothing", { name }));
        return false;
      }
      const message = kept
        ? t("quotes.deleteConfirmKept", { name, count, kept })
        : count
          ? t("quotes.deleteConfirmParts", { name, count })
          : t("quotes.deleteConfirm", { name });
      if (!(await confirm({ message, action: t("common.delete"), danger: true }))) return false;
      const r = await deleteQuote(ds, q, { can, user: access.email || "local", now: new Date() });
      toast(
        "success",
        r.kept
          ? t("quotes.deletedKept", { name, count: r.parts, kept: r.kept })
          : t("quotes.deleted", { name }),
      );
      return true;
    } catch (e) {
      toast("error", errorText(e));
      return false;
    }
  };
}
