/**
 * "Create in SAP" without the robot yet (M8.2, decision 77): the app writes one small text file with everything
 * MM01 needs - already checked and turned into SAP values by the same code as the copy view - and the script
 * create_in_sap.vbs (tools/sap-script) types it into SAP and writes a results file that is dropped back.
 *
 * Both files are plain text, one record per line, fields separated by TAB, so a VBScript can read and write them
 * without any library. Inside a field TAB, line break and backslash are written as \t, \n and \\.
 *
 * Request file:
 *   SAP-PARTS-REQUEST <TAB> 1
 *   script <TAB> yyyy-mm-dd                the oldest create_in_sap.vbs that can run this file (SCRIPT_VERSION):
 *                                            an older copy stops and asks to download the script again
 *   system / logon / created / by          one line each
 *   setting <TAB> key <TAB> value          every value of the SAP profile (views, org levels, duplicate rules ...)
 *   part <TAB> app id <TAB> name           then the lines of that part:
 *     info <TAB> key <TAB> value             desc_en, desc_de, mfr_part_no, manufacturer_no, class_name
 *     field <TAB> screen <TAB> SAP name <TAB> kind <TAB> label <TAB> value
 *                                            kind: text | check (X / empty) | combo; screens as the copy view
 *     desc <TAB> language <TAB> text         Additional data > descriptions
 *     class <TAB> class name
 *     char <TAB> characteristic <TAB> value
 *     po <TAB> EN|DE <TAB> text              purchase order text
 *   end
 *
 * Results file (the script writes it; the same columns as the SP_input file plus the app id):
 *   SAP-PARTS-RESULTS <TAB> 1
 *   App ID <TAB> Description EN (max 40) <TAB> Mfr Part Number <TAB> SAP Material No <TAB> Main record
 *     <TAB> Val. type NEW <TAB> Val. type UNV <TAB> Status <TAB> Message <TAB> Processed at
 *   one line per part
 */
import type { CopyScreen } from "./sap-values";
import type { Cell, Workbook } from "./reference-parsers";

export const REQUEST_MAGIC = "SAP-PARTS-REQUEST";
export const RESULTS_MAGIC = "SAP-PARTS-RESULTS";
export const FORMAT_VERSION = "1";
/**
 * Version of public/sap-script/create_in_sap.vbs (its Const SCRIPT_VERSION, a date). Raise both together when the
 * script changes in a way older copies must not run; the test m8-2 checks they are the same.
 */
export const SCRIPT_VERSION = "2026-12-16";
export const APP_ID_HEADER = "App ID";
export const RESULT_HEADERS = [
  APP_ID_HEADER,
  "Description EN (max 40)",
  "Mfr Part Number",
  "SAP Material No",
  "Main record",
  "Val. type NEW",
  "Val. type UNV",
  "Status",
  "Message",
  "Processed at",
  "Seconds", // time for the part in SAP (shown in SAP Monitor)
] as const;

/** Write a value into one TAB separated field. */
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\t/g, "\\t")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Read one field back. */
export function unesc(v: string): string {
  return v.replace(/\\(\\|t|n)/g, (_, c: string) => (c === "t" ? "\t" : c === "n" ? "\n" : "\\"));
}

const line = (...fields: unknown[]) => fields.map(esc).join("\t");

/** The screens of the copy view that the script fills on the MM01 screens (not the initial screen / org levels). */
const VALUE_SCREENS = new Set([
  "initial",
  "org",
  "basic1",
  "purchasing",
  "foreignTrade",
  "mrp1",
  "mrp2",
  "mrp3",
  "forecast",
  "plant2",
  "wm1",
  "accounting1",
  "costing1",
  "valNew",
  "valUnv",
]);

export interface RequestPart {
  id: string;
  name: string;
  info: Record<string, string>;
  screens: CopyScreen[];
}

export interface RequestInput {
  system: string;
  /** SAP Logon entry, e.g. ERP_CONSOLIDATION_C48_SSO */
  logon: string;
  /** "2026-12-07 09:30" */
  created: string;
  by: string;
  settings: Record<string, string>;
  parts: RequestPart[];
}

/** The request file (text, lines end with CRLF for Windows). */
export function buildRequestFile(r: RequestInput): string {
  const out = [
    line(REQUEST_MAGIC, FORMAT_VERSION),
    line("script", SCRIPT_VERSION),
    line("system", r.system),
    line("logon", r.logon),
    line("created", r.created),
    line("by", r.by),
  ];
  for (const k of Object.keys(r.settings).sort()) out.push(line("setting", k, r.settings[k]));
  for (const p of r.parts) {
    out.push(line("part", p.id, p.name));
    for (const [k, v] of Object.entries(p.info)) out.push(line("info", k, v));
    for (const s of p.screens) {
      if (s.id === "descriptions") {
        for (const f of s.fields) if (f.value) out.push(line("desc", f.label, f.value));
      } else if (s.id === "classification") {
        for (const f of s.fields)
          if (f.key === "class_name") out.push(line("class", f.value));
          else if (f.value) out.push(line("char", f.label, f.value));
      } else if (s.id === "poText") {
        for (const f of s.fields) if (f.value) out.push(line("po", f.key === "po_en" ? "EN" : "DE", f.value));
      } else if (VALUE_SCREENS.has(s.id)) {
        for (const f of s.fields) {
          // "proposed" = leave what SAP proposes; empty text = nothing to type
          if (f.kind === "proposed" || (f.kind !== "check" && !f.value)) continue;
          const kind = s.id === "initial" ? "combo" : f.kind === "check" ? "check" : "text";
          out.push(line("field", s.id, f.tech, kind, f.label, f.value));
        }
      }
    }
    out.push(line("end"));
  }
  return out.join("\r\n") + "\r\n";
}

/** This line in the results file: the log of the script starts here (script 2026-12-15 and newer). */
export const LOG_MAGIC = "SAP-PARTS-LOG";

/** The results and the log of one results file; log "" = written by an older script. */
export function splitResults(text: string): { results: string; log: string } {
  const m = /^SAP-PARTS-LOG\r?$/m.exec(text);
  return m
    ? { results: text.slice(0, m.index), log: text.slice(m.index + m[0].length).trim() }
    : { results: text, log: "" };
}

/** A results file written by create_in_sap.vbs? */
export function isResultsText(text: string): boolean {
  return text.replace(/^\uFEFF/, "").startsWith(RESULTS_MAGIC);
}

/**
 * The results file as a workbook with one sheet "Parts" (the same columns as the SP_input file plus App ID), so the
 * results are read by the same code as the Excel file from the Python tool.
 */
export function resultsTextToWorkbook(text: string): { problem: string; workbook: Workbook } {
  const lines = splitResults(text)
    .results.replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const [magic, version] = (lines[0] ?? "").split("\t");
  if (magic !== RESULTS_MAGIC)
    return { problem: "This is not a results file of create_in_sap.vbs", workbook: {} };
  if (version !== FORMAT_VERSION)
    return {
      problem: `This results file has format ${version ?? "?"} - this app reads format ${FORMAT_VERSION}`,
      workbook: {},
    };
  const rows: Cell[][] = lines.slice(1).map((l) => l.split("\t").map(unesc));
  return { problem: "", workbook: { Parts: rows } };
}
