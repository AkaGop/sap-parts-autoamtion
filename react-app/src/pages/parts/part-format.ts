/** Cell texts for the parts list (no JSX: texts stay out of the markup). */
import type { PartStatus } from "../../domain/part-list";
import { t, type TextKey } from "../../i18n/t";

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
