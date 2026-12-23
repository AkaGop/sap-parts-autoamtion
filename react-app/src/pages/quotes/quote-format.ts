/** Shared display helpers for quotes. */
import { quoteName, type QuoteNameFields } from "../../domain/quote-name";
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

/** How a quote is named to users, never by its id (decision 124). */
export const quoteTitle = (q: QuoteNameFields) => quoteName(q) || t("quotes.unknownSupplier");
