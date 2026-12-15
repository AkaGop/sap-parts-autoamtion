/** Shared display helpers for quotes. */
import type { Level } from "../../domain/quotes/validate";
import { t } from "../../i18n/t";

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

/** "Hirata · 4711": how a quote is named to users. */
export const quoteTitle = (q: {
  supplier_name?: string | null;
  quote_no?: string | null;
  file_name?: string | null;
}) =>
  [q.supplier_name, q.quote_no].filter(Boolean).join(" \u00b7 ") ||
  q.file_name ||
  t("quotes.unknownSupplier");
