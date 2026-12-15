/** How parts and their status are named, and the way through the parts of a quote. */
import type { PartStatus } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { readJson, readStored, writeJson, writeStored } from "../../ui/storage";

export const statusLabel = (s: unknown) => t(`status.${String(s)}` as TextKey);

export const STATUS_CHIP: Record<PartStatus, string> = {
  to_fill: "neutral",
  ready_for_sap: "warning",
  in_handover: "info",
  created: "ok",
  cancelled: "blocked",
};

/** How a part is named to users (M7.6, decision 74: the internal id is never shown). */
export function partLabel(p: object, withSap = false): string {
  const r = p as Record<string, unknown>;
  const name = String(r.desc_en ?? "").trim() || String(r.mfr_part_no ?? "").trim() || t("parts.newPartName");
  const sap = String(r.sap_matnr ?? "").trim();
  return withSap && sap ? t("parts.nameWithSap", { name, sap }) : name;
}

/** sessionStorage: the order of the parts of a quote (for ← / → and Save and next) and the field to open at. */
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
