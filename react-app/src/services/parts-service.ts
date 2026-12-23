/** Save the part form and learn confirmed EN/DE pairs. New parts come from a quote (quote-service.ts). */
import { EDITABLE_STATUSES, fromForm, toForm, type FormValues } from "../domain/part-form";
import type { Permission } from "../domain/permissions";
import { ADMIN_REASON_MIN } from "../domain/fixed-values";
import { LOCKED_STATUSES } from "../domain/workflow";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

/**
 * Save the part form (M3.2). Only changed fields are written (one audit entry); the cleaned SAP values from
 * the live check (class code, expanded Use for, ...) are saved instead of the typed text. Live-check errors
 * do not block saving a draft - they block submit (workflow-service). Created parts: admin correction only.
 */
export async function savePartForm(
  ds: DataService,
  part: RecordOf<"parts">,
  form: FormValues,
  clean: Record<string, string> = {},
  admin?: { reason: string; can: (p: Permission) => boolean },
): Promise<RecordOf<"parts">> {
  const reason = (admin?.reason ?? "").trim().replace(/\s+/g, " ");
  if (admin) {
    // admin correction of a created (locked) part: right + reason, logged (decision 56)
    const issues: { field: string; message: string }[] = [];
    if (!LOCKED_STATUSES.has(part.status))
      issues.push({ field: "status", message: "Admin correction is only for created (locked) parts" });
    if (!admin.can("parts.admin_correct"))
      issues.push({ field: "status", message: 'You do not have the right "parts.admin_correct"' });
    if ([...reason].length < ADMIN_REASON_MIN)
      issues.push({ field: "reason", message: `Enter a reason (at least ${ADMIN_REASON_MIN} characters)` });
    if (issues.length) throw new ValidationError("parts", issues);
  } else if (!EDITABLE_STATUSES.has(part.status))
    throw new ValidationError("parts", [
      { field: "status", message: `A part in status '${part.status}' cannot be edited here` },
    ]);
  else requireRight(ds, "parts.edit", "parts", "status");
  const { patch, bad } = fromForm(form, toForm(part), clean);
  if (bad.length)
    throw new ValidationError(
      "parts",
      bad.map((field) => ({ field, message: "Not a number" })),
    );
  // the reorder point follows the MOQ; a part SAP has already keeps what SAP has (decision 123)
  if (!admin && "moq" in patch) patch.reorder_point = patch.moq;
  if (!Object.keys(patch).length) return part;
  const saved = await ds.repo("parts").update(part.id, patch, part.version);
  if (admin)
    await ds.log({
      entity: "parts",
      record_id: part.id,
      action: "update",
      summary: `Admin correction of a created part (${reason}): ${Object.keys(patch).join(", ")}`,
      changes: { reason: [null, reason] },
    });
  return saved;
}

/**
 * Remember a confirmed pair in the glossary (source "learned"), like the Python tool after a part was created in
 * SAP: the same English text then gets this German text 1:1. Called when the part gets its SAP number (M5);
 * an existing learned row for the same English text is updated.
 */
export async function learnPair(ds: DataService, en: string, de: string, matnr = ""): Promise<void> {
  const e = en.trim().replace(/\s+/g, " ");
  const d = de.trim();
  if (!e || !d) return;
  const key = e.toUpperCase();
  const rows = await ds.repo("glossary").all({ source: "learned" });
  const old = rows.find((r) => r.en.trim().replace(/\s+/g, " ").toUpperCase() === key);
  if (old) {
    if (old.de === d && (old.sap_matnr ?? "") === matnr) return;
    await ds.repo("glossary").update(old.id, { de: d, sap_matnr: matnr || old.sap_matnr }, old.version);
  } else
    await ds
      .repo("glossary")
      .create({ en: e, de: d, source: "learned", note: null, sap_matnr: matnr || null });
}
