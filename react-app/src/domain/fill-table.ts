/**
 * The fill table (M9.14, decision 102): which fields of a part are still open, and the columns of the table.
 * The rules are the same as on the part page and in the Excel (part-checks.ts).
 */
import { suggestionIssues, type PartCheck, type PartRules } from "./part-checks";
import type { FormValues } from "./part-form";
import { checkPartFields } from "./reorder-point";
import { FIELD_COLUMNS } from "./to-fill";

/** The check of one part, with the suggested texts nobody has confirmed yet. */
export function checkForm(form: FormValues, rules: PartRules): PartCheck {
  const check = checkPartFields(form, rules);
  return { ...check, issues: [...suggestionIssues(form), ...check.issues] };
}

/** Fields with something to do. `before`: a field stays open once it was open, so a cell does not vanish while typing. */
export function openFields(check: PartCheck, before: ReadonlySet<string> = new Set()): ReadonlySet<string> {
  const errors = check.issues.filter((i) => i.level === "error").map((i) => i.field);
  return errors.every((f) => before.has(f)) ? before : new Set([...before, ...errors]);
}

/** The table's columns, in the order of the Excel: only the fields open in one of the parts, or all of them. */
export function fillFields(rows: readonly { open: ReadonlySet<string> }[], all: boolean): string[] {
  const order = FIELD_COLUMNS.map((c) => c.field!);
  const open = new Set(rows.flatMap((r) => [...r.open]));
  return [...order.filter((f) => all || open.has(f)), ...[...open].filter((f) => !order.includes(f))];
}

/** Values that are often the same for all parts of a quote; descriptions, part numbers and prices are not. */
export const SAME_FOR_ALL: ReadonlySet<string> = new Set([
  "base_uom",
  "manufacturer_no",
  "material_group",
  "class_name",
  "use_for",
  "moq",
  "part_category",
  "planned_deliv_time",
  "country_origin",
]);
