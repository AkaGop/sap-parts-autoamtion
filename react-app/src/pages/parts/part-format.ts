/** Cell texts for the parts list (no JSX: texts stay out of the markup). */
import type { PartStatus } from "../../domain/part-list";
import type { NextStep } from "../../domain/part-progress";
import { t, type TextKey } from "../../i18n/t";
import { readJson, readStored, writeJson, writeStored } from "../../ui/storage";

export const statusLabel = (s: unknown) => t(`status.${String(s)}` as TextKey);

export const STATUS_CHIP: Record<PartStatus, string> = {
  to_fill: "neutral",
  ready_for_check: "info",
  ready_for_sap: "warning",
  in_handover: "info",
  created: "ok",
  cancelled: "blocked",
};

export function partCell(key: string, type: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (key === "price" && typeof v === "number")
    return v.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (type === "number" && typeof v === "number") return v.toLocaleString("en");
  if (type === "datetime") {
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-GB");
  }
  if (type === "bool") return v ? "Y" : "N";
  return String(v);
}

/** How a part is named to users (M7.6, decision 74: the internal id is never shown). */
export function partLabel(p: object, withSap = false): string {
  const r = p as Record<string, unknown>;
  const name = String(r.desc_en ?? "").trim() || String(r.mfr_part_no ?? "").trim() || t("parts.newPartName");
  const sap = String(r.sap_matnr ?? "").trim();
  return withSap && sap ? t("parts.nameWithSap", { name, sap }) : name;
}

/** The next step in plain words. */
export function nextStepText(s: NextStep): string {
  switch (s.key) {
    case "missing":
    case "fix":
      return t(`next.${s.key}`, { count: s.count });
    case "done":
      return s.sap ? t("next.done", { sap: s.sap }) : t("next.doneNoSap");
    default:
      return t(`next.${s.key}`);
  }
}

/** sessionStorage: the order of the parts list (for ← / → and Save and next) and the field to open at. */
export const NAV_KEY = "sap.partsNav";
export const FOCUS_KEY = "sap.focusField";
export interface NavEntry {
  id: string;
  s: string;
}
export function readNav(): NavEntry[] {
  const v = readJson<unknown>(NAV_KEY, [], "session");
  return Array.isArray(v) ? (v as NavEntry[]).filter((e) => e && typeof e.id === "string") : [];
}
export const writeNav = (entries: NavEntry[]) => writeJson(NAV_KEY, entries.slice(0, 5000), "session");
export const openAtField = (field: string | null) => writeStored(FOCUS_KEY, field || null, "session");
export function takeFocusField(): string | null {
  const f = readStored(FOCUS_KEY, "session");
  writeStored(FOCUS_KEY, null, "session");
  return f;
}
