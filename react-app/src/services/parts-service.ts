/** Parts (Phase 3): create, save the form; the workflow follows in M3.4. */
import { EDITABLE_STATUSES, fromForm, toForm, type FormValues } from "../domain/part-form";
import { SAP_SYSTEMS } from "../domain/schema";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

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

/**
 * Save the part form (M3.2). Only changed fields are written (one audit entry); the cleaned SAP values from
 * the live check (class code, expanded Use for, ...) are saved instead of the typed text. Live-check errors
 * do not block saving a draft - they block "Ready for check" (M3.4). A part in hand-over or later is locked.
 */
export async function savePartForm(
  ds: DataService,
  part: RecordOf<"parts">,
  form: FormValues,
  clean: Record<string, string> = {},
): Promise<RecordOf<"parts">> {
  if (!EDITABLE_STATUSES.has(part.status))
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
  return ds.repo("parts").update(part.id, patch as never, part.version);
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
