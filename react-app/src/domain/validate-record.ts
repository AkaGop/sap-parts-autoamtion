/** Schema checks every adapter runs before saving (types, required, length, choices). */
import { SCHEMA, type EntityName, type FieldDef } from "./schema";

export interface FieldIssue {
  field: string;
  message: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function checkField(name: string, def: FieldDef, value: unknown): string | null {
  if (value === null || value === undefined || value === "") {
    return def.required ? `${def.label} is required` : null;
  }
  switch (def.type) {
    case "text":
    case "note":
      if (typeof value !== "string") return `${def.label} must be text`;
      if (def.max && value.length > def.max)
        return `${def.label}: max ${def.max} characters (has ${value.length})`;
      if (def.type === "text" && value.length > 255) return `${def.label}: max 255 characters`;
      return null;
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? null : `${def.label} must be a number`;
    case "bool":
      return typeof value === "boolean" ? null : `${def.label} must be yes or no`;
    case "date":
      return typeof value === "string" && ISO_DATE.test(value)
        ? null
        : `${def.label} must be a date (YYYY-MM-DD)`;
    case "datetime":
      return typeof value === "string" && ISO_DATETIME.test(value)
        ? null
        : `${def.label} must be a date and time`;
    case "choice":
      return typeof value === "string" && def.choices?.includes(value)
        ? null
        : `${def.label} must be one of: ${def.choices?.join(", ")}`;
    case "list":
      return Array.isArray(value) && value.every((v) => typeof v === "string")
        ? null
        : `${def.label} must be a list of texts`;
    case "json":
      return null;
  }
  void name;
}

/** Checks the data fields of a full record. Unknown fields are reported too. */
export function validateRecord(entity: EntityName, data: Record<string, unknown>): FieldIssue[] {
  const fields: Record<string, FieldDef> = SCHEMA[entity].fields;
  const issues: FieldIssue[] = [];
  for (const [name, def] of Object.entries(fields)) {
    const message = checkField(name, def, data[name]);
    if (message) issues.push({ field: name, message });
  }
  const system = new Set(["id", "created_at", "created_by", "modified_at", "modified_by", "version"]);
  for (const name of Object.keys(data))
    if (!(name in fields) && !system.has(name))
      issues.push({ field: name, message: `Unknown field ${name}` });
  return issues;
}
