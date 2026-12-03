/** Parts (Phase 3): create, save the form; the workflow follows in M3.4. */
import { EDITABLE_STATUSES, fromForm, toForm, type FormValues } from "../domain/part-form";
import type { Permission } from "../domain/permissions";
import { LOCKED_STATUSES } from "../domain/workflow";
import { SAP_SYSTEMS, SCHEMA } from "../domain/schema";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { getSetting } from "./settings-service";

export interface NewPartInput {
  desc_en: string;
  sap_system: string;
}

/** A new part starts in "To fill", in the plant of the SAP profile. */
export async function createPart(ds: DataService, input: NewPartInput): Promise<RecordOf<"parts">> {
  const desc = input.desc_en.trim().replace(/\s+/g, " ");
  const issues: { field: string; message: string }[] = [];
  if (!desc) issues.push({ field: "desc_en", message: "Enter a short English description" });
  if (desc.length > 40)
    issues.push({ field: "desc_en", message: `At most 40 characters (now ${desc.length})` });
  if (!SAP_SYSTEMS.includes(input.sap_system as never))
    issues.push({ field: "sap_system", message: `SAP system: ${SAP_SYSTEMS.join(" or ")}` });
  if (issues.length) throw new ValidationError("parts", issues);
  const [profile] = (await ds.repo("sapProfiles").all()).sort((a, b) => a.name.localeCompare(b.name));
  return ds.repo("parts").create({
    status: "to_fill",
    plant: profile?.plant ?? "0230",
    sap_profile_id: profile?.id ?? null,
    sap_system: input.sap_system,
    desc_en: desc,
    de_state: "empty",
    part_category: "New part",
    military: false,
    consignment: false,
    create_anyway: false,
  } as never);
}

/** Fields a duplicate does not take over: workflow, SAP results, quote link, attachments' owner. */
const NOT_COPIED = new Set([
  "status",
  "quote_id",
  "quote_line_id",
  // the copy did not come from the quote, and its texts were typed by a person
  "src_desc",
  "src_mfr_part",
  "src_qty",
  "src_ref",
  "desc_en_suggested",
  "remarks",
  "create_anyway",
  "submitted_by",
  "submitted_at",
  "approved_by",
  "approved_at",
  "cancel_reason",
  "cancelled_by",
  "cancelled_at",
  "handover_batch_id",
  "sap_matnr",
  "sap_main",
  "sap_new",
  "sap_unv",
  "sap_message",
  "sap_created_by",
  "sap_created_at",
]);

/** Duplicate part (M7.6): a new part in To fill with the same data (e.g. the same motor for another line). */
export async function duplicatePart(
  ds: DataService,
  part: RecordOf<"parts">,
  can: (p: Permission) => boolean,
  user: string,
  now = new Date(),
): Promise<RecordOf<"parts">> {
  if (!can("parts.create"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "parts.create"' },
    ]);
  const fields = SCHEMA.parts.fields as Record<string, unknown>;
  const data = Object.fromEntries(
    Object.keys(fields)
      .filter((k) => !NOT_COPIED.has(k))
      .map((k) => [k, (part as unknown as Record<string, unknown>)[k] ?? null]),
  );
  const label = part.desc_en || part.mfr_part_no || "a part";
  return ds.repo("parts").create({
    ...data,
    status: "to_fill",
    create_anyway: false,
    remarks: `${now.toISOString().slice(0, 10)} ${user}: copied from "${label}"`,
  } as never);
}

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
    const min = Math.max(1, await getSetting<number>(ds, "workflow.cancelReasonMin"));
    const issues: { field: string; message: string }[] = [];
    if (!LOCKED_STATUSES.has(part.status))
      issues.push({ field: "status", message: "Admin correction is only for created (locked) parts" });
    if (!admin.can("parts.admin_correct"))
      issues.push({ field: "status", message: 'You do not have the right "parts.admin_correct"' });
    if ([...reason].length < min)
      issues.push({ field: "reason", message: `Enter a reason (at least ${min} characters)` });
    if (issues.length) throw new ValidationError("parts", issues);
  } else if (!EDITABLE_STATUSES.has(part.status))
    throw new ValidationError("parts", [
      { field: "status", message: `A part in status '${part.status}' cannot be edited here` },
    ]);
  const { patch, bad } = fromForm(form, toForm(part as never), clean);
  if (bad.length)
    throw new ValidationError(
      "parts",
      bad.map((field) => ({ field, message: "Not a number" })),
    );
  if (!Object.keys(patch).length) return part;
  const saved = await ds.repo("parts").update(part.id, patch as never, part.version);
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
  const rows = await ds.repo("glossary").all({ source: "learned" } as never);
  const old = rows.find((r) => r.en.trim().replace(/\s+/g, " ").toUpperCase() === key);
  if (old) {
    if (old.de === d && (old.sap_matnr ?? "") === matnr) return;
    await ds
      .repo("glossary")
      .update(old.id, { de: d, sap_matnr: matnr || old.sap_matnr } as never, old.version);
  } else
    await ds
      .repo("glossary")
      .create({ en: e, de: d, source: "learned", note: null, sap_matnr: matnr || null } as never);
}
