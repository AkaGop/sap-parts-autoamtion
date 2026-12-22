/** Delete a quote after asking (quote page, Quotes list, Parts page): its parts not sent to SAP go with it. */
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import { deleteQuote, unfinishedParts, type Quote } from "../../services/quote-service";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import { quoteTitle } from "./quote-format";

/** Returns a function that asks, deletes and says so; true when the quote was deleted. */
export function useDeleteQuote() {
  const { ds, can } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  return async (q: Quote): Promise<boolean> => {
    const name = quoteTitle(q);
    try {
      const count = (await unfinishedParts(ds, q.id)).length;
      const message = count
        ? t("quotes.deleteConfirmParts", { name, count })
        : t("quotes.deleteConfirm", { name });
      if (!(await confirm({ message, action: t("common.delete"), danger: true }))) return false;
      await deleteQuote(ds, q, can);
      toast("success", t("quotes.deleted", { name }));
      return true;
    } catch (e) {
      toast("error", errorText(e));
      return false;
    }
  };
}
