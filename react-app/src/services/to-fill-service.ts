/**
 * To-fill Excel (M9.1, decision 84): the .xlsx for the ticked To fill parts, and the filled file back into the
 * parts. The rules are in domain/to-fill.ts; this file reads/writes the workbook and saves/submits the parts.
 */
import ExcelJS from "exceljs";
import { ClassSuggester, tipText, type ClassTip } from "../domain/class-suggest";
import { checkPart } from "../domain/part-checks";
import { partProgress } from "../domain/part-progress";
import { toForm } from "../domain/part-form";
import type { Permission } from "../domain/permissions";
import { PART_CATEGORIES, SCHEMA, type FieldDef } from "../domain/schema";
import {
  columnsFor,
  FILL_COLUMNS,
  fillRow,
  openFor,
  isSuggestion,
  mergeRow,
  OK_COLUMNS,
  readFillFile,
  remarkLine,
  requiredKeys,
  TO_FILL_SHEET,
  toFillFileName,
  type Conflict,
  type FillColumn,
  type FilledRow,
} from "../domain/to-fill";
import { Translator } from "../domain/translator";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { readWorkbook } from "./excel-read";
import type { PartLists } from "./part-rules";
import { savePartForm } from "./parts-service";
import { getSetting } from "./settings-service";
import { sheetReferences } from "./sap-export-service";
import { submitMany } from "./workflow-service";

type Part = RecordOf<"parts">;
const FIELDS = SCHEMA.parts.fields as Record<string, FieldDef>;
export const fieldLabel = (f: string) => FIELDS[f]?.label ?? f;

const COLOR: Record<string, string> = {
  tool: "FF1F4E78",
  known: "FF7F7F7F",
  fill: "FFC55A11",
  opt: "FF548235",
  hidden: "FFA6A6A6",
};
const GREY = "FFF2F2F2";
const YELLOW = "FFFFF2CC";

function colName(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** The sheet "To fill" while it is built. */
interface FillSheet {
  ws: ExcelJS.Worksheet;
  cols: FillColumn[];
  /** the Excel letter of a column; undefined when the file does not have it */
  letter: (key: string) => string | undefined;
  /** the required columns this file has */
  required: string[];
  /** the last row with a part */
  last: number;
}

/** Class suggestions (decision 98) for the parts without a class. */
function classTipsOf(
  todo: readonly Part[],
  suggester: ClassSuggester,
  translator: Translator,
): Map<string, ClassTip[]> {
  const tips = new Map<string, ClassTip[]>();
  for (const p of todo)
    if (!p.class_name)
      tips.set(p.id, suggester.suggest(p.desc_en ?? "", translator.toEnglish(p.desc_de ?? "").text));
  return tips;
}
/** The class that stands in the cell: only when the app is sure enough. */
const bestTip = (tips: readonly ClassTip[] = []) => {
  const best = tips.find((x) => x.sure);
  return best ? tipText(best) : "";
};

/** Yellow while the condition is true. */
function yellowWhen(ws: ExcelJS.Worksheet, ref: string, condition: string) {
  const fill: ExcelJS.Fill = { type: "pattern", pattern: "solid", bgColor: { argb: YELLOW } } as ExcelJS.Fill;
  ws.addConditionalFormatting({
    ref,
    rules: [{ type: "expression", priority: 1, formulae: [condition], style: { fill } }],
  });
}

function addHeader({ ws, cols, required }: FillSheet) {
  const head = ws.getRow(1);
  head.height = 48;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.head + (required.includes(c.key) ? " *" : "");
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLOR[c.kind]! } };
    cell.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
    if (c.tip) cell.note = c.tip;
    const column = ws.getColumn(i + 1);
    column.width = c.width;
    if (c.kind === "hidden") column.hidden = true;
  });
}

/** The values of one part. Only what is still to fill can be typed; the rest is grey and locked. */
function addPartRow({ ws, cols }: FillSheet, r: number, p: Part, tips: readonly ClassTip[] = []) {
  const tip = bestTip(tips);
  const values = fillRow(p, tip);
  const thin = { style: "thin" } as const;
  cols.forEach((c, i) => {
    const cell = ws.getCell(r, i + 1);
    cell.value = values[c.key] ?? null;
    cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    cell.alignment = { vertical: "top", wrapText: ["remarks", "missing"].includes(c.key) };
    const open = openFor(p, c, tip);
    cell.protection = { locked: !open };
    if (!open && c.kind !== "tool" && c.kind !== "hidden")
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
    if (["manufacturer_no", "material_group", "mfr_part_no"].includes(c.key)) cell.numFmt = "@";
    if (c.key === "class_name" && !p.class_name) {
      const others = tips.map(tipText).filter((x) => x !== tip);
      if (others.length) cell.note = `${tip ? "Other" : "Possible"} classes:\n${others.join("\n")}`;
    }
  });
}

/** "Still missing": the names of the cells that are still open, updated by Excel while typing. */
function addMissing({ ws, letter, required }: FillSheet, r: number, p: Part, tip: string) {
  const at = (k: string) => `${letter(k)}${r}`;
  const names = required.map((k) => `IF(${at(k)}="","${fieldShort(k)}; ","")`);
  let count = required.map((k) => `(${at(k)}="")`).join("+");
  const addOpen = (condition: string, okColumn: string) => {
    names.push(`IF(${condition},"${fieldShort(okColumn)}; ","")`);
    count += `+IF(${condition},1,0)`;
  };
  // a suggested text also needs its Y, or a change of the text
  for (const [field, ok] of Object.entries(OK_COLUMNS)) {
    if (!letter(ok) || !isSuggestion(p, field)) continue;
    const text = String(p[field as keyof Part]).replace(/"/g, '""');
    const open = `AND(TRIM(${at(ok)})="",${at(field)}="${text}")`;
    addOpen(open, ok);
    yellowWhen(ws, at(ok), open);
  }
  // the suggested class needs its Y, or another class; until then both cells are yellow
  if (tip) {
    const open = `AND(TRIM(${at("class_ok")})="",${at("class_name")}=${at("class_tip")})`;
    addOpen(open, "class_ok");
    for (const k of ["class_name", "class_ok"]) yellowWhen(ws, at(k), open);
  }
  ws.getCell(at("missing")).value = {
    formula: `IF(${count}=0,"complete",${names.join("&")})`,
  } as ExcelJS.CellFormulaValue;
}

/** The sheets the dropdowns read from; per column the range, only when the list has rows. */
function addListSheets(
  wb: ExcelJS.Workbook,
  refs: Awaited<ReturnType<typeof sheetReferences>>,
  suppliers: readonly RecordOf<"suppliers">[],
): Record<string, string> {
  const ranges: Record<string, string> = {};
  const add = (column: string, name: string, header: string[], rows: (string | null)[][]) => {
    const s = wb.addWorksheet(name);
    s.addRow(header).font = { bold: true };
    for (const r of rows) s.addRow(r);
    header.forEach((_, i) => (s.getColumn(i + 1).width = i ? 40 : 44));
    const quoted = name.includes(" ") ? `'${name}'` : name;
    if (rows.length) ranges[column] = `${quoted}!$A$2:$A$${rows.length + 1}`;
  };
  add(
    "class_name",
    "Classes",
    ["Pick list", "Class", "Keyword"],
    [...refs.classes]
      .sort((a, b) => a[1].toUpperCase().localeCompare(b[1].toUpperCase()))
      .map(([code, kw]) => [`${kw}  |  ${code}`, code, kw]),
  );
  add(
    "material_group",
    "Material groups",
    ["Pick list", "Material group", "Meaning"],
    refs.materialGroups.map(([c, m]) => [`${c} - ${m}`, c, m]),
  );
  add(
    "use_for",
    "Use for list",
    ["Use for (line or name)", "Meaning"],
    [...refs.useFor].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );
  const active = suppliers.filter((s) => s.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  add(
    "manufacturer_no",
    "Suppliers",
    ["Pick list", "Supplier number", "Name", "Country", "City"],
    active.map((s) => [`${s.supplier_no} - ${s.name}`, s.supplier_no, s.name, s.country ?? "", s.city ?? ""]),
  );
  return ranges;
}

/** Dropdowns and the 40-character limit of the descriptions. */
function addInputRules({ ws, letter, last }: FillSheet, ranges: Record<string, string>) {
  const rules: Record<string, ExcelJS.DataValidation> = {};
  const list = (key: string, formula: string | undefined, prompt?: string) => {
    if (!letter(key) || !formula) return;
    rules[`${letter(key)}2:${letter(key)}${last}`] = {
      type: "list",
      allowBlank: true,
      formulae: [formula],
      showErrorMessage: false,
      ...(prompt ? { showInputMessage: true, promptTitle: fieldShort(key), prompt } : {}),
    };
  };
  list("part_category", `"${PART_CATEGORIES.join(",")}"`);
  for (const ok of ["de_ok", "en_ok", "class_ok"]) list(ok, '"Y"');
  list("class_name", ranges.class_name);
  list("material_group", ranges.material_group);
  list(
    "use_for",
    ranges.use_for,
    "Pick a line or type several: DSM; ECP; FET - or one name - or N/A if nothing fits.",
  );
  list("manufacturer_no", ranges.manufacturer_no);
  for (const k of ["desc_en", "desc_de"].filter(letter))
    rules[`${letter(k)}2:${letter(k)}${last}`] = {
      type: "textLength",
      operator: "lessThanOrEqual",
      allowBlank: true,
      formulae: [40],
      showErrorMessage: true,
      errorTitle: "Too long",
      error: "SAP allows at most 40 characters",
    };
  (ws as unknown as { dataValidations: { model: typeof rules } }).dataValidations.model = rules;
}

/** The workbook for the given To fill parts: sheet "To fill" plus the dropdown lists. */
export async function buildToFillWorkbook(
  ds: DataService,
  parts: readonly Part[],
  useForRequired?: boolean,
  now = new Date(),
): Promise<{ bytes: Uint8Array; file: string }> {
  useForRequired ??= (await getSetting<boolean>(ds, "checks.useForRequired")) !== false;
  const todo = parts.filter((p) => p.status === "to_fill");
  if (!todo.length)
    throw new ValidationError("parts", [{ field: "status", message: "No part is waiting to be filled" }]);
  const [refs, suppliers, quotes, classes, allParts, glossary] = await Promise.all([
    sheetReferences(ds),
    ds.repo("suppliers").all(),
    ds.repo("quotes").all(),
    ds.repo("classes").all(),
    ds.repo("parts").all(),
    ds.repo("glossary").all(),
  ]);
  // the best class stands in the cell, the others in its note
  const tips = classTipsOf(todo, new ClassSuggester(classes, allParts), new Translator(glossary));
  const tipOf = (p: Part) => bestTip(tips.get(p.id));

  const wb = new ExcelJS.Workbook();
  wb.creator = "SAP Parts Automation";
  wb.title = "To fill";
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet(TO_FILL_SHEET, { views: [{ state: "frozen", ySplit: 1, xSplit: 0 }] });
  // only the columns with something to fill (decision 86)
  const cols = columnsFor(
    todo,
    todo.some((p) => tipOf(p)),
  );
  const letters = new Map(cols.map((c, i) => [c.key, colName(i + 1)]));
  const moqRequired = (await getSetting<boolean>(ds, "checks.moqRequired")) !== false;
  const required = requiredKeys(useForRequired, moqRequired).filter((k) => letters.has(k));
  const sheet: FillSheet = { ws, cols, required, letter: (k) => letters.get(k), last: todo.length + 1 };

  addHeader(sheet);
  todo.forEach((p, n) => {
    addPartRow(sheet, n + 2, p, tips.get(p.id));
    addMissing(sheet, n + 2, p, tipOf(p));
  });
  // empty required cells are yellow (Excel turns them white when filled)
  for (const k of required) {
    const col = sheet.letter(k)!;
    yellowWhen(ws, `${col}2:${col}${sheet.last}`, `LEN(TRIM(${col}2))=0`);
  }
  addInputRules(sheet, addListSheets(wb, refs, suppliers));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  // filled cells cannot be changed by mistake; no password, so Review > Unprotect Sheet opens it if needed
  await ws.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    formatRows: true,
    autoFilter: true,
    sort: true,
  });
  return {
    bytes: new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer),
    file: toFillFileName(now, todo, quotes),
  };
}

/** Download the To-fill Excel of these parts in the browser; returns the file name. */
export async function downloadToFill(ds: DataService, parts: readonly Part[]): Promise<string> {
  const { bytes, file } = await buildToFillWorkbook(ds, parts);
  const { downloadBlob } = await import("../ui/download");
  downloadBlob(
    new Blob([bytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    file,
  );
  return file;
}

/** Short column name for "Still missing" and the preview. */
export function fieldShort(key: string): string {
  const c = FILL_COLUMNS.find((x) => x.key === key);
  return (c?.head ?? key).replace(/\s*\(.*$/, "");
}

// ------------------------------------------------------------------------------------------------ upload

export type RowOutcome = "submit" | "missing" | "check" | "skipped";

export interface PreviewRow {
  row: number;
  id: string;
  part: Part | null;
  filled: FilledRow;
  fill: Record<string, string>;
  conflicts: Conflict[];
  confirmDe: boolean;
  confirmEn: boolean;
  remark: string;
  /** with the app values kept on every conflict */
  outcome: RowOutcome;
  /** required fields still empty after taking the Excel values */
  missing: string[];
  /** missing fields (labels) or the check messages, or why the row is skipped */
  detail: string[];
}

export interface ToFillPreview {
  file: string;
  rows: PreviewRow[];
}

/** Read a filled To-fill file and work out per row what would change. Nothing is saved yet. */
export async function previewToFill(
  ds: DataService,
  data: ArrayBuffer | Uint8Array,
  file: string,
  lists: PartLists,
  user: string,
  now = new Date(),
): Promise<ToFillPreview> {
  let read;
  try {
    read = readFillFile(await readWorkbook(data));
  } catch {
    throw new ValidationError("parts", [{ field: "file", message: `${file} is not an Excel file (.xlsx)` }]);
  }
  if (read.problem)
    throw new ValidationError("parts", [{ field: "file", message: `${file}: ${read.problem}` }]);
  const parts = new Map((await ds.repo("parts").all()).map((p) => [p.id, p]));
  const day = now.toISOString().slice(0, 10);
  const seen = new Set<string>();
  const rows = read.rows.map((r): PreviewRow => {
    const part = parts.get(r.id) ?? null;
    const base = {
      row: r.row,
      id: r.id,
      part,
      filled: r,
      fill: {},
      conflicts: [],
      confirmDe: false,
      confirmEn: false,
      remark: "",
      missing: [],
    };
    if (seen.has(r.id))
      return { ...base, outcome: "skipped", detail: ["The same App ID is in an earlier row of the file"] };
    seen.add(r.id);
    if (!part)
      return { ...base, outcome: "skipped", detail: ["Part not found (deleted, or the App ID was changed)"] };
    if (part.status !== "to_fill")
      return { ...base, outcome: "skipped", detail: ["Already filled before - nothing is changed"] };
    const m = mergeRow(part, r);
    const remark = remarkLine(r, user, day, file);
    return { ...base, ...m, remark, ...judge(part, m, lists) };
  });
  return { file, rows };
}

/** What the part would look like with `fill` and the confirmed texts - submit, missing or check. */
function judge(
  part: Part,
  { fill, confirmDe, confirmEn }: Pick<PreviewRow, "fill" | "confirmDe" | "confirmEn">,
  lists: PartLists,
): { outcome: RowOutcome; missing: string[]; detail: string[] } {
  const merged = { ...(part as unknown as Record<string, unknown>), ...fill };
  if (confirmDe) merged.de_state = "confirmed";
  if (confirmEn) merged.desc_en_suggested = false;
  const check = checkPart(merged, lists.rules);
  const after = { ...merged, ...check.clean };
  const pr = partProgress(after, lists.rules);
  if (pr.missing.length)
    return { outcome: "missing", missing: pr.missing, detail: pr.missing.map(fieldLabel) };
  if (pr.errors.length) return { outcome: "check", missing: [], detail: pr.errors.map((e) => e.message) };
  return { outcome: "submit", missing: [], detail: [] };
}

export interface ApplyInput {
  can: (p: Permission) => boolean;
  user: string;
  lists: PartLists;
}

export interface ToFillApplied {
  submitted: Part[];
  saved: Part[];
  kept: { part: Part; reason: string }[];
  skipped: PreviewRow[];
}

/**
 * Save the preview. `useExcel`: "<row>:<field>" of the conflicts where the user picked the Excel value.
 * Each part is saved on its own (one failure does not stop the others); complete parts are submitted.
 */
export async function applyToFill(
  ds: DataService,
  preview: ToFillPreview,
  useExcel: ReadonlySet<string>,
  input: ApplyInput,
): Promise<ToFillApplied> {
  if (!input.can("parts.edit"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "parts.edit"' },
    ]);
  const out: ToFillApplied = { submitted: [], saved: [], kept: [], skipped: [] };
  for (const r of preview.rows) {
    if (r.outcome === "skipped" || !r.part) {
      out.skipped.push(r);
      continue;
    }
    try {
      // read again: someone may have changed the part since the preview
      const part = await ds.repo("parts").get(r.part.id);
      if (!part || part.status !== "to_fill") {
        out.kept.push({ part: r.part, reason: "changed or moved on since the file was read" });
        continue;
      }
      const fill: Record<string, string> = { ...r.fill };
      for (const c of r.conflicts) if (useExcel.has(`${r.row}:${c.field}`)) fill[c.field] = c.excel;
      const form = { ...toForm(part), ...fill };
      // a text typed in the file (or the Excel value picked) counts as checked, like Python
      if (r.confirmDe || useExcel.has(`${r.row}:desc_de`)) form.de_state = "confirmed";
      if (r.confirmEn || useExcel.has(`${r.row}:desc_en`)) form.desc_en_suggested = false;
      const check = checkPart(form, input.lists.rules);
      let saved = await savePartForm(ds, part, form, check.clean);
      if (r.remark)
        saved = await ds
          .repo("parts")
          .update(
            saved.id,
            { remarks: saved.remarks ? `${saved.remarks}\n${r.remark}` : r.remark },
            saved.version,
          );
      const res = await submitMany(ds, [saved], {
        can: input.can,
        user: input.user,
        rules: input.lists.rules,
      });
      if (res.submitted.length) out.submitted.push(...res.submitted);
      else {
        out.saved.push(saved);
        out.kept.push(...res.kept);
      }
    } catch (e) {
      out.kept.push({ part: r.part, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
