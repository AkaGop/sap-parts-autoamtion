/**
 * Bulk edit (M3.5): set one field on many selected parts. Each part is cleaned and saved on its own (version
 * check, one audit entry each, same cleaning as the form); parts that cannot be edited are skipped with the
 * reason. One summary entry in the audit log (decision 57).
 */
import { checkPart, type PartRules } from "../domain/part-checks";
import { fromForm, PART_FIELD_DEFS, toForm } from "../domain/part-form";
import type { Permission } from "../domain/permissions";
import { EDITABLE_STATUSES } from "../domain/workflow";
import { ConflictError, ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { savePartForm } from "./parts-service";

/** Fields that make sense to set on many parts at once. */
export const BULK_FIELDS = [
  "material_group",
  "base_uom",
  "part_category",
  "class_name",
  "use_for",
  "manufacturer_name",
  "manufacturer_no",
  "country_origin",
  "comm_code",
  "military",
  "consignment",
  "reorder_point",
  "planned_deliv_time",
  "moq",
  "price",
  "mrp_controller",
  "purchasing_group",
] as const;
export type BulkField = (typeof BULK_FIELDS)[number];

export interface BulkResult {
  changed: string[];
  unchanged: string[];
  skipped: { id: string; reason: string }[];
}

export async function bulkEditParts(
  ds: DataService,
  ids: string[],
  field: BulkField,
  value: string | boolean,
  input: { can: (p: Permission) => boolean; rules: PartRules },
): Promise<BulkResult> {
  if (!input.can("parts.bulk_edit"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "parts.bulk_edit"' },
    ]);
  if (!BULK_FIELDS.includes(field))
    throw new ValidationError("parts", [{ field, message: "This field cannot be set for many parts" }]);
  if (!ids.length) throw new ValidationError("parts", [{ field: "status", message: "Select parts first" }]);
  // a value that cannot be saved (text in a number field) stops before anything is changed
  const probe = fromForm({ [field]: value } as never, { [field]: "\u0000" } as never);
  if (probe.bad.length)
    throw new ValidationError("parts", [
      { field, message: `${PART_FIELD_DEFS[field]!.label}: not a number` },
    ]);

  const res: BulkResult = { changed: [], unchanged: [], skipped: [] };
  for (const id of ids) {
    const part = await ds.repo("parts").get(id);
    if (!part) {
      res.skipped.push({ id, reason: "not found" });
      continue;
    }
    if (!EDITABLE_STATUSES.has(part.status)) {
      res.skipped.push({ id, reason: `status ${part.status}` });
      continue;
    }
    const form = { ...toForm(part as never), [field]: value };
    const clean = checkPart(form, input.rules).clean;
    try {
      const saved = await savePartForm(ds, part, form, field in clean ? { [field]: clean[field]! } : {});
      (saved.version === part.version ? res.unchanged : res.changed).push(id);
    } catch (e) {
      if (e instanceof ConflictError || e instanceof ValidationError)
        res.skipped.push({ id, reason: e.message });
      else throw e;
    }
  }
  if (res.changed.length)
    await ds.log({
      entity: "parts",
      record_id: "*",
      action: "update",
      summary: `Bulk edit: ${PART_FIELD_DEFS[field]!.label} = ${String(value)} on ${res.changed.length} part(s)`,
      changes: { [field]: [null, value], parts: [null, res.changed.join(", ")] },
    });
  return res;
}
