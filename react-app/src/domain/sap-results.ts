/**
 * SAP results back (M5.3, decision 65): what the Python Spare_Part_Creator wrote into the hand-over file
 * (SAP Material No, Main record, Val. type NEW / UNV, Status, Message, Processed at), row by row. Row n of the
 * Parts sheet is part n-1 of the batch; a row whose description or part number was changed is not taken.
 */
import type { Cell, Workbook } from "./reference-parsers";

export type ResultOutcome = "created" | "failed" | "duplicate" | "open" | "changed" | "extra";

export interface ResultRow {
  row: number;
  part_id: string | null;
  outcome: ResultOutcome;
  matnr: string;
  /** Python status as written (OK, PARTIAL, ERROR, DUPLICATE, DRYRUN or empty) */
  status: string;
  steps: { main: string; new: string; unv: string };
  message: string;
  time: string;
  /** why the row is not taken / what to check */
  note: string;
  desc_en: string;
}

export interface ResultPart {
  id: string;
  desc_en?: string | null;
  mfr_part_no?: string | null;
}

const H = {
  desc_en: "Description EN (max 40)",
  mfr: "Mfr Part Number",
  matnr: "SAP Material No",
  main: "Main record",
  new: "Val. type NEW",
  unv: "Val. type UNV",
  status: "Status",
  message: "Message",
  time: "Processed at",
} as const;

/** SAP material numbers are digits (the HTB3 numbers have 7). */
export function checkMatnr(v: string): string {
  const s = v.trim();
  if (!s) return "Enter the SAP material number";
  if (!/^\d{5,18}$/.test(s)) return `"${s}" is not an SAP material number (5-18 digits)`;
  return "";
}

const text = (c: Cell | undefined) => (c === null || c === undefined ? "" : String(c).trim());
const norm = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

/** "2026-12-03 09:15" (local time of the SAP PC, as Python writes it) -> ISO; "" when not a date and time. */
export function processedAt(s: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s.trim());
  if (!m) return "";
  const d = new Date(`${m[1]}T${m[2]}:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

function partsSheet(wb: Workbook): Cell[][] | null {
  const name = Object.keys(wb).find((n) => ["parts", "part", "teile"].includes(n.trim().toLowerCase()));
  return name ? wb[name]! : null;
}

export interface ReadResults {
  /** the file cannot be used at all ("" = it can) */
  problem: string;
  rows: ResultRow[];
}

export function readResults(
  wb: Workbook,
  batch: { id: string; part_ids: string[] },
  parts: ReadonlyMap<string, ResultPart>,
  subject?: string | null,
): ReadResults {
  const sheet = partsSheet(wb);
  if (!sheet) return { problem: "This is not an SP_input file (no sheet Parts)", rows: [] };
  const header = (sheet[0] ?? []).map(text);
  const missing = Object.values(H).filter((h) => !header.includes(h));
  if (missing.length)
    return { problem: `This is not an SP_input file (columns missing: ${missing.join(", ")})`, rows: [] };
  if (subject && subject !== batch.id)
    return {
      problem: `This file belongs to hand-over ${subject}, not ${batch.id} - open that hand-over to import it`,
      rows: [],
    };
  const at = (k: keyof typeof H) => header.indexOf(H[k]);
  const rows: ResultRow[] = [];
  for (let i = 1; i < sheet.length; i++) {
    const r = sheet[i] ?? [];
    const v = (k: keyof typeof H) => text(r[at(k)]);
    const desc = v("desc_en");
    const mfr = v("mfr");
    const status = v("status").toUpperCase();
    const matnr = v("matnr").replace(/\.0$/, "");
    if (!desc && !mfr && !status && !matnr) continue;
    const partId = batch.part_ids[i - 1] ?? null;
    const base = {
      row: i + 1,
      part_id: partId,
      matnr,
      status,
      steps: { main: v("main"), new: v("new"), unv: v("unv") },
      message: v("message"),
      time: v("time"),
      desc_en: desc,
    };
    if (!partId) {
      rows.push({ ...base, outcome: "extra", note: "Row added in the file - not part of the hand-over" });
      continue;
    }
    const p = parts.get(partId);
    if (!p || norm(p.desc_en) !== norm(desc) || norm(p.mfr_part_no) !== norm(mfr)) {
      rows.push({
        ...base,
        outcome: "changed",
        note: p
          ? `Row changed in the file (part ${partId}: "${p.desc_en ?? ""}" / ${p.mfr_part_no ?? ""}) - enter the result by hand`
          : `Part ${partId} not found`,
      });
      continue;
    }
    let outcome: ResultOutcome;
    let note = "";
    if (matnr && checkMatnr(matnr)) {
      outcome = "changed";
      note = checkMatnr(matnr);
    } else if (matnr && (status === "OK" || status === "PARTIAL" || status === "")) {
      outcome = "created";
      if (status === "PARTIAL") note = "Created with a problem - see the message";
      else if (!status) note = "SAP number without a status - taken as created";
    } else if (status === "DUPLICATE") {
      outcome = "duplicate";
      note = "Already in SAP - not created";
    } else if (status === "ERROR" || status === "PARTIAL") {
      outcome = "failed";
    } else {
      outcome = "open";
      note = status === "DRYRUN" ? "Dry run only - not created" : "Not processed yet";
    }
    rows.push({ ...base, outcome, note });
  }
  return { problem: "", rows };
}

export function resultSummary(rows: readonly { outcome: ResultOutcome }[]): string {
  const n = (o: ResultOutcome) => rows.filter((r) => r.outcome === o).length;
  const bits = [`${n("created")} created`];
  if (n("failed")) bits.push(`${n("failed")} failed`);
  if (n("duplicate")) bits.push(`${n("duplicate")} already in SAP`);
  if (n("open")) bits.push(`${n("open")} open`);
  if (n("changed")) bits.push(`${n("changed")} changed (not taken)`);
  return bits.join(", ");
}
