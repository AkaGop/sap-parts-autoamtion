/** The part form: fields grouped like the SAP material views, form values <-> record values (M3.2). */
import { SCHEMA, type FieldDef } from "./schema";
import { toFloat } from "./part-checks";

export type FormValues = Record<string, string | boolean>;

/** Groups in the order of the SAP material master views the tool fills. */
export const FORM_GROUPS = [
  {
    id: "basic",
    icon: "grid",
    fields: ["desc_en", "desc_de", "base_uom", "material_group", "part_category"],
  },
  { id: "classification", icon: "split", fields: ["class_name", "use_for"] },
  {
    id: "purchasing",
    icon: "lots",
    fields: [
      "manufacturer_name",
      "manufacturer_no",
      "mfr_part_no",
      "price",
      "moq",
      "planned_deliv_time",
      "purchasing_group",
      "po_text_en",
      "po_text_de",
    ],
  },
  { id: "trade", icon: "move", fields: ["country_origin", "comm_code", "military"] },
  { id: "mrp", icon: "gauge", fields: ["reorder_point", "mrp_controller", "consignment"] },
] as const;

/** Saved with the form but not shown as inputs: the suggestion state of the two descriptions (M3.3). */
export const STATE_FIELDS = ["de_state", "desc_en_suggested"] as const;
export const FORM_FIELDS: string[] = [...FORM_GROUPS.flatMap((g) => [...g.fields]), ...STATE_FIELDS];
export const PART_FIELD_DEFS = SCHEMA.parts.fields as Record<string, FieldDef>;

/** Common SAP units of measure for the unit picker; any other 1-3 letter unit can be typed. */
export const UNITS = ["PCS", "SET", "PAA", "M", "MM", "KG", "G", "L", "ML", "ROL", "BOX", "PAK", "KAR"];

/** Edit statuses: see workflow.ts. */
export { EDITABLE_STATUSES } from "./workflow";

const numText = (n: unknown) => (typeof n === "number" ? String(n).replace(".", ",") : "");

export function toForm(part: Record<string, unknown>): FormValues {
  const out: FormValues = {};
  for (const k of FORM_FIELDS) {
    const d = PART_FIELD_DEFS[k]!;
    const v = part[k];
    if (d.type === "bool") out[k] = v === true;
    else if (d.type === "number") out[k] = numText(v);
    else out[k] = v === null || v === undefined ? "" : String(v);
  }
  return out;
}

/** One field changed by a person: a text typed over a suggestion counts as checked (Python does the same). */
export function setField(form: FormValues, field: string, value: string | boolean): FormValues {
  const next = { ...form, [field]: value };
  if (field === "desc_de") next.de_state = String(value).trim() ? "confirmed" : "empty";
  if (field === "desc_en") next.desc_en_suggested = false;
  return next;
}

/** Field names whose form value differs from the saved record. */
export function changedFields(a: FormValues, b: FormValues): string[] {
  return FORM_FIELDS.filter((k) => a[k] !== b[k]);
}

/**
 * Record values for the changed form fields. Numbers are read like the Python tool (1,5 / 1.234,56); a value
 * that is not a number is returned in `bad` and not saved. `clean` (from checkPart) wins over the typed text.
 */
export function fromForm(
  form: FormValues,
  saved: FormValues,
  clean: Record<string, string> = {},
): { patch: Record<string, unknown>; bad: string[] } {
  const patch: Record<string, unknown> = {};
  const bad: string[] = [];
  for (const k of FORM_FIELDS) {
    const raw = clean[k] ?? form[k];
    if (raw === saved[k] && !(k in clean)) continue;
    const d = PART_FIELD_DEFS[k]!;
    if (d.type === "bool") patch[k] = raw === true;
    else if (d.type === "number") {
      try {
        const n = toFloat(raw);
        if (n !== null && !Number.isFinite(n)) throw new Error("not finite");
        patch[k] = n;
      } catch {
        bad.push(k);
      }
    } else {
      let s = String(raw).replace(/\u00a0/g, " ");
      s = d.type === "note" ? s.trim() : s.trim().replace(/\s+/g, " ");
      if (k === "base_uom" || k === "country_origin") s = s.toUpperCase();
      patch[k] = s || null;
    }
  }
  return { patch, bad };
}
