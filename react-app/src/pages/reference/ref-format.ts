/** Cell / form helpers for the generic reference table (no JSX, so texts stay out of the markup). */
import type { FieldDef } from "../../domain/schema";

export type Row = Record<string, unknown> & { id: string; version: number };

export function cellText(def: FieldDef | undefined, v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (Array.isArray(v)) return v.join(", ");
  if (def?.type === "number" && typeof v === "number")
    return v.toLocaleString("en", { maximumFractionDigits: 6 });
  return String(v);
}

/** Text in the form -> stored value (number fields parse "1,5" and "1.5"; lists split at , ;). */
export function formToValue(def: FieldDef, raw: string | boolean): unknown {
  if (def.type === "bool") return Boolean(raw);
  const s = String(raw).trim();
  if (def.type === "list") return s ? s.split(/[;,\n]+/).map((x) => x.trim()) : null;
  if (def.type === "number") {
    if (!s) return null;
    const n = Number(s.replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : s; // a non-number stays text, so the schema check names it
  }
  return s === "" ? null : s;
}

export function valueToForm(def: FieldDef, v: unknown): string | boolean {
  if (def.type === "bool") return v === undefined || v === null ? true : Boolean(v);
  if (Array.isArray(v)) return v.join(", ");
  return v === null || v === undefined ? "" : String(v);
}

export function matches(row: Row, fields: readonly string[], q: string) {
  if (!q) return true;
  const needle = q.trim().toLowerCase();
  return fields.some((f) => cellText(undefined, row[f]).toLowerCase().includes(needle));
}

export function compareCells(a: unknown, b: unknown) {
  const ea = a === null || a === undefined || a === "";
  const eb = b === null || b === undefined || b === "";
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return cellText(undefined, a).localeCompare(cellText(undefined, b), "en", {
    numeric: true,
    sensitivity: "base",
  });
}
