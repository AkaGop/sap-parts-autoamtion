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
  // class suggestions (decision 98): the best one stands in the cell, the others in its note
  const suggester = new ClassSuggester(classes, allParts);
  const translator = new Translator(glossary);
  const tips = new Map<string, ClassTip[]>();
  for (const p of todo)
    if (!p.class_name)
      tips.set(p.id, suggester.suggest(p.desc_en ?? "", translator.toEnglish(p.desc_de ?? "").text));
  const tipOf = (p: Part) => {
    const best = tips.get(p.id)?.find((x) => x.sure);
    return best ? tipText(best) : "";
  };
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAP Parts Automation";
  wb.title = "To fill";
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet(TO_FILL_SHEET, { views: [{ state: "frozen", ySplit: 1, xSplit: 0 }] });
  // only the columns with something to fill (decision 86)
  const cols = columnsFor(
    todo as never,
    todo.some((p) => tipOf(p)),
  );
  const at = new Map(cols.map((c, i) => [c.key, i + 1]));
  const L = (k: string) => colName(at.get(k)!);
  const required = new Set(requiredKeys(useForRequired).filter((k) => at.has(k)));
  const last = todo.length + 1;

  // header
  const head = ws.getRow(1);
  head.height = 48;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.head + (required.has(c.key) ? " *" : "");
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLOR[c.kind]! } };
    cell.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
    if (c.tip) cell.note = c.tip;
    const column = ws.getColumn(i + 1);
    column.width = c.width;
    if (c.kind === "hidden") column.hidden = true;
  });

  // rows
  todo.forEach((p, n) => {
    const r = n + 2;
    const tip = tipOf(p);
    const values = fillRow(p as never, tip);
    cols.forEach((c, i) => {
      const cell = ws.getCell(r, i + 1);
      cell.value = values[c.key] ?? null;
      cell.border = {
        top: { style: "thin" },
        bottom: { style: "thin" },
        left: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = { vertical: "top", wrapText: ["remarks", "missing"].includes(c.key) };
      // only what is still to fill can be typed; filled cells are grey and locked (sheet protection, no password)
      const open = openFor(p as never, c, tip);
      cell.protection = { locked: !open };
      if (!open && c.kind !== "tool" && c.kind !== "hidden")
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
      if (["manufacturer_no", "material_group", "mfr_part_no"].includes(c.key)) cell.numFmt = "@";
      if (c.key === "class_name" && !p.class_name) {
        const others = (tips.get(p.id) ?? []).map(tipText).filter((x) => x !== tip);
        if (others.length) cell.note = `${tip ? "Other" : "Possible"} classes:\n${others.join("\n")}`;
      }
    });
    // "Still missing": the names of the required cells that are empty, updated by Excel while typing
    const parts = [...required].map((k) => `IF(${L(k)}${r}="","${fieldShort(k)}; ","")`);
    let count = [...required].map((k) => `(${L(k)}${r}="")`).join("+");
    // a suggested text also needs its Y, or a change of the text
    for (const [field, ok] of Object.entries(OK_COLUMNS)) {
      if (!at.has(ok) || !isSuggestion(p as never, field)) continue;
      const open = `AND(TRIM(${L(ok)}${r})="",${L(field)}${r}="${String((p as never)[field]).replace(/"/g, '""')}")`;
      parts.push(`IF(${open},"${fieldShort(ok)}; ","")`);
      count += `+IF(${open},1,0)`;
      ws.addConditionalFormatting({
        ref: `${L(ok)}${r}`,
        rules: [
          {
            type: "expression",
            priority: 1,
            formulae: [open],
            style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: YELLOW } } },
          },
        ],
      });
    }
    // the suggested class needs its Y, or another class; until then both cells are yellow
    if (tip) {
      const open = `AND(TRIM(${L("class_ok")}${r})="",${L("class_name")}${r}=${L("class_tip")}${r})`;
      parts.push(`IF(${open},"${fieldShort("class_ok")}; ","")`);
      count += `+IF(${open},1,0)`;
      for (const k of ["class_name", "class_ok"])
        ws.addConditionalFormatting({
          ref: `${L(k)}${r}`,
          rules: [
            {
              type: "expression",
              priority: 1,
              formulae: [open],
              style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: YELLOW } } },
            },
          ],
        });
    }
    ws.getCell(`${L("missing")}${r}`).value = {
      formula: `IF(${count}=0,"complete",${parts.join("&")})`,
    } as ExcelJS.CellFormulaValue;
  });

  // empty required cells are yellow (Excel turns them white when filled)
  for (const k of required)
    ws.addConditionalFormatting({
      ref: `${L(k)}2:${L(k)}${last}`,
      rules: [
        {
          type: "expression",
          priority: 1,
          formulae: [`LEN(TRIM(${L(k)}2))=0`],
          style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: YELLOW } } },
        },
      ],
    });

  // dropdown sheets
  const listSheet = (name: string, header: string[], rows: (string | null)[][]) => {
    const s = wb.addWorksheet(name);
    s.addRow(header).font = { bold: true };
    for (const r of rows) s.addRow(r);
    header.forEach((_, i) => (s.getColumn(i + 1).width = i ? 40 : 44));
    return rows.length;
  };
  const nClasses = listSheet(
    "Classes",
    ["Pick list", "Class", "Keyword"],
    [...refs.classes]
      .sort((a, b) => a[1].toUpperCase().localeCompare(b[1].toUpperCase()))
      .map(([code, kw]) => [`${kw}  |  ${code}`, code, kw]),
  );
  const nGroups = listSheet(
    "Material groups",
    ["Pick list", "Material group", "Meaning"],
    refs.materialGroups.map(([c, m]) => [`${c} - ${m}`, c, m]),
  );
  const nLines = listSheet(
    "Use for list",
    ["Use for (line or name)", "Meaning"],
    [...refs.useFor].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );
  const active = suppliers.filter((s) => s.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  const nSup = listSheet(
    "Suppliers",
    ["Pick list", "Supplier number", "Name", "Country", "City"],
    active.map((s) => [`${s.supplier_no} - ${s.name}`, s.supplier_no, s.name, s.country ?? "", s.city ?? ""]),
  );

  type Rule = [string, ExcelJS.DataValidation];
  const rules: Rule[] = [];
  const list = (key: string, formula: string, prompt?: string) => {
    if (!at.has(key)) return;
    rules.push([
      `${L(key)}2:${L(key)}${last}`,
      {
        type: "list",
        allowBlank: true,
        formulae: [formula],
        showErrorMessage: false,
        ...(prompt ? { showInputMessage: true, promptTitle: fieldShort(key), prompt } : {}),
      },
    ]);
  };
  list("part_category", `"${PART_CATEGORIES.join(",")}"`);
  list("de_ok", '"Y"');
  list("en_ok", '"Y"');
  list("class_ok", '"Y"');
  if (nClasses) list("class_name", `Classes!$A$2:$A$${nClasses + 1}`);
  if (nGroups) list("material_group", `'Material groups'!$A$2:$A$${nGroups + 1}`);
  if (nLines)
    list(
      "use_for",
      `'Use for list'!$A$2:$A$${nLines + 1}`,
      "Pick a line or type several: DSM; ECP; FET - or one name - or N/A if nothing fits.",
    );
  if (nSup) list("manufacturer_no", `Suppliers!$A$2:$A$${nSup + 1}`);
  for (const k of ["desc_en", "desc_de"].filter((x) => at.has(x)))
    rules.push([
      `${L(k)}2:${L(k)}${last}`,
      {
        type: "textLength",
        operator: "lessThanOrEqual",
        allowBlank: true,
        formulae: [40],
        showErrorMessage: true,
        errorTitle: "Too long",
        error: "SAP allows at most 40 characters",
      },
    ]);
  (
    ws as unknown as { dataValidations: { model: Record<string, ExcelJS.DataValidation> } }
  ).dataValidations.model = Object.fromEntries(rules);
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
    const m = mergeRow(part as never, r);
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
      const form = { ...toForm(part as never), ...fill };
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
            { remarks: saved.remarks ? `${saved.remarks}\n${r.remark}` : r.remark } as never,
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
