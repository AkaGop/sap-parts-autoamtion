/**
 * What a person reads when something fails, in one place (M12.1): what happened and what to do, never the raw text of
 * SharePoint or the browser. The technical detail goes to the error log (Settings > Error log).
 */
import { t } from "../i18n/t";
import {
  ConflictError,
  DamagedRecordError,
  ListMissingError,
  NotFoundError,
  ValidationError,
} from "../repositories/errors";
import { SharePointError } from "../repositories/sharepoint/sharepoint-error";

let keep: (e: unknown, message: string) => void = () => {};
const kept = new WeakSet<object>();

/** Where errors are kept (AppRoot sets it to the error log). */
export const keepErrorsWith = (sink: typeof keep) => (keep = sink);

/** Keeps an error once, also when its text is shown again. What a rule refused is no error. */
export function noteError(e: unknown, message = messageOf(e)) {
  if (e instanceof ValidationError || e instanceof ConflictError) return;
  if (typeof e === "object" && e) {
    if (kept.has(e)) return;
    kept.add(e);
  }
  keep(e, message);
}

/** A fault in the program, not a message written for people. */
const isFault = (e: Error) => /^(TypeError|ReferenceError|RangeError|SyntaxError|DOMException)$/.test(e.name);

function messageOf(e: unknown): string {
  if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
  if (e instanceof ConflictError) return t("common.conflict");
  if (e instanceof NotFoundError) return t("error.notFound");
  if (e instanceof DamagedRecordError) return t("error.damaged", { list: e.list });
  if (e instanceof ListMissingError) return t("error.listMissing", { list: e.list });
  if (e instanceof SharePointError) {
    if (e.transient) return t("error.busy");
    if (e.status === 401 || e.status === 403) return t("error.noAccess");
    return t("error.sharePoint");
  }
  if (!(e instanceof Error)) return String(e);
  return isFault(e) ? t("error.fault") : e.message;
}

/** The text to show for a thrown value; the error is kept in the error log. */
export function errorText(e: unknown): string {
  const message = messageOf(e);
  noteError(e, message);
  return message;
}
