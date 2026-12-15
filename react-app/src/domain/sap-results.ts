/**
 * SAP results back (M5.3, decisions 65 and 76): what the Python Spare_Part_Creator wrote into the exported file
 * (SAP Material No, Main record, Val. type NEW / UNV, Status, Message, Processed at), row by row. A row belongs
 * to the part sent to SAP with the same Description EN and Mfr Part Number - the tool needs both to create the
 * material, so they always come back. No hand-over number: any results file can be dropped. The results file of
 * create_in_sap.vbs (M8.2) has the same columns plus "App ID" and is matched by that id.
 */
import type { Cell, Workbook } from "./reference-parsers";
import { APP_ID_HEADER } from "./sap-request";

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
  /** seconds the script needed for the part; null when the file has no such column (Python tool) */
  seconds: number | null;
  /** why the row is not taken / what to check */
  note: string;
  desc_en: string;
  mfr_part_no: string;
}

export interface ResultPart {
  id: string;
  status: string;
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

const SECONDS_HEADER = "Seconds";

/** "41.5" (or "41,5") -> 41.5; anything else -> null */
function secondsOf(s: string): number | null {
  const n = Number(s.replace(",", "."));
  return s && Number.isFinite(n) && n >= 0 ? n : null;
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

/**
 * `parts`: the parts sent to SAP (In hand-over) and the created ones (so a file read twice says "already done").
 * A row matching two parts still waiting is not taken (enter the number by hand) - the duplicate warning makes
 * that rare.
 */
export function readResults(wb: Workbook, parts: readonly ResultPart[]): ReadResults {
  const sheet = partsSheet(wb);
  if (!sheet) return { problem: "This is not an SP_input file (no sheet Parts)", rows: [] };
  const header = (sheet[0] ?? []).map(text);
  const missing = Object.values(H).filter((h) => !header.includes(h));
  if (missing.length)
    return { problem: `This is not an SP_input file (columns missing: ${missing.join(", ")})`, rows: [] };
  const byKey = new Map<string, ResultPart[]>();
  for (const p of parts) {
    const k = `${norm(p.desc_en)}|${norm(p.mfr_part_no)}`;
    byKey.set(k, [...(byKey.get(k) ?? []), p]);
  }
  const at = (k: keyof typeof H) => header.indexOf(H[k]);
  // results of create_in_sap.vbs carry the part's app id: exact match, no guessing
  const idCol = header.indexOf(APP_ID_HEADER);
  const secCol = header.indexOf(SECONDS_HEADER);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const rows: ResultRow[] = [];
  for (let i = 1; i < sheet.length; i++) {
    const r = sheet[i] ?? [];
    const v = (k: keyof typeof H) => text(r[at(k)]);
    const desc = v("desc_en");
    const mfr = v("mfr");
    const status = v("status").toUpperCase();
    const matnr = v("matnr").replace(/\.0$/, "");
    if (!desc && !mfr && !status && !matnr) continue;
    const id = idCol >= 0 ? text(r[idCol]) : "";
    const exact = id ? byId.get(id) : undefined;
    const found = id ? (exact ? [exact] : []) : (byKey.get(`${norm(desc)}|${norm(mfr)}`) ?? []);
    const waiting = found.filter((p) => p.status === "in_handover");
    const part = waiting.length === 1 ? waiting[0] : waiting.length ? undefined : found[0];
    const base = {
      row: i + 1,
      part_id: part?.id ?? null,
      matnr,
      status,
      steps: { main: v("main"), new: v("new"), unv: v("unv") },
      message: v("message"),
      time: v("time"),
      seconds: secCol >= 0 ? secondsOf(text(r[secCol])) : null,
      desc_en: desc,
      mfr_part_no: mfr,
    };
    if (waiting.length > 1) {
      rows.push({
        ...base,
        outcome: "changed",
        note: `${waiting.length} parts sent to SAP have this description and part number - enter the SAP number by hand`,
      });
      continue;
    }
    if (!part) {
      rows.push({
        ...base,
        outcome: "extra",
        note: id
          ? "This part is not waiting for SAP any more (or was not found)"
          : "No part sent to SAP has this description and part number",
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
