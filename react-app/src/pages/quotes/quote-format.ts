/** Shared display helpers for quotes. */
import type { Level } from "../../domain/quotes/validate";

export const CHECK_CHIP: Record<string, string> = {
  OK: "ok",
  NOTE: "neutral",
  CHECK: "warning",
  ERROR: "critical",
  IN_SAP: "blocked",
};
export const LEVEL_CHIP: Record<Level, string> = { error: "critical", check: "warning", note: "neutral" };

export const money = (v: number | null | undefined, cur?: string | null) =>
  v === null || v === undefined
    ? ""
    : `${v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}${cur ? ` ${cur}` : ""}`;
export const qtyText = (v: number | null | undefined) =>
  v === null || v === undefined ? "" : v.toLocaleString("en-GB", { maximumFractionDigits: 3 });
