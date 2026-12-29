/** Reads an .xlsx file into plain rows per sheet (values only, formulas as their cached result). */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { Cell, Workbook } from "../domain/reference-parsers";

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellValue(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    if ("error" in v) return null;
  }
  return String(v);
}

export const MAX_UNPACKED = 400 * 1024 * 1024;

const COMMENTS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments";
const VML = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing";

function resolvePart(base: string[], target: string): string {
  const out = target.startsWith("/") ? [] : [...base];
  for (const seg of target.replace(/^\//, "").split("/")) {
    if (seg === "..") out.pop();
    else if (seg && seg !== ".") out.push(seg);
  }
  return out.join("/");
}

function relative(base: string[], part: string): string {
  const to = part.split("/");
  let i = 0;
  while (i < base.length && i < to.length - 1 && base[i] === to[i]) i++;
  return [...base.slice(i).map(() => ".."), ...to.slice(i)].join("/");
}

/**
 * Drop-down rules (data validations) are not needed to read values. A rule over whole columns
 * ("X6:X1048576", as in AT&S spare part lists) makes exceljs work through a million cells per column: reading never
 * ends (user, 2026-12-22, SPL-DPM). They are taken out before loading.
 */
const VALIDATIONS =
  /<dataValidations\b[\s\S]*?<\/dataValidations>|<x14:dataValidations\b[\s\S]*?<\/x14:dataValidations>/g;

/**
 * openpyxl (the Python tool) writes absolute targets ("/xl/comments/comment1.xml") and its own part names for
 * cell notes, which exceljs cannot follow (it expects xl/commentsN.xml and xl/drawings/vmlDrawingN.vml).
 * Rewrite the links relative and rename those parts before loading. Drop-down rules are taken out (VALIDATIONS).
 * Other files are returned as they are.
 */
export async function normalizeXlsx(data: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return bytes;
  }
  // a small file can unpack to gigabytes and freeze the browser
  const unpacked = Object.values(zip.files).reduce(
    (n, f) => n + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0),
    0,
  );
  if (unpacked > MAX_UNPACKED) throw new Error("The Excel file is too large when it is unpacked.");
  const rels = Object.keys(zip.files).filter((n) => n.endsWith(".rels"));
  const texts = new Map<string, string>();
  for (const name of rels) texts.set(name, await zip.file(name)!.async("string"));
  const rename = new Map<string, string>();
  let n = 900;
  const out = new Map<string, string>();
  for (const [name, xml] of texts) {
    // the part a .rels belongs to lives in the folder above "_rels"
    const base = name
      .replace(/(^|\/)_rels\/[^/]+$/, "$1")
      .split("/")
      .filter(Boolean);
    const fixed = xml.replace(/<Relationship\b[^>]*>/g, (tag) => {
      const type = /Type="([^"]+)"/.exec(tag)?.[1] ?? "";
      const target = /Target="([^"]+)"/.exec(tag)?.[1];
      if (!target || /TargetMode="External"/.test(tag)) return tag;
      let part = resolvePart(base, target);
      if (type === COMMENTS && !/^xl\/comments\d+\.xml$/.test(part)) {
        part = rename.get(part) ?? rename.set(part, `xl/comments${++n}.xml`).get(part)!;
      } else if (type === VML && !/^xl\/drawings\/vmlDrawing\d+\.vml$/.test(part)) {
        part = rename.get(part) ?? rename.set(part, `xl/drawings/vmlDrawing${++n}.vml`).get(part)!;
      } else if (!target.startsWith("/")) return tag;
      return tag.replace(/Target="[^"]+"/, `Target="${relative(base, part)}"`);
    });
    if (fixed !== xml) out.set(name, fixed);
  }
  for (const name of Object.keys(zip.files).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f))) {
    const xml = await zip.file(name)!.async("string");
    const plain = xml.replace(VALIDATIONS, "");
    if (plain !== xml) out.set(name, plain);
  }
  if (!out.size) return bytes;
  for (const [name, xml] of out) zip.file(name, xml);
  for (const [from, to] of rename) {
    const f = zip.file(from);
    if (!f) continue;
    zip.file(to, await f.async("uint8array"));
    zip.remove(from);
  }
  const ct = zip.file("[Content_Types].xml");
  if (ct && rename.size) {
    let xml = await ct.async("string");
    for (const [from, to] of rename) xml = xml.replaceAll(`PartName="/${from}"`, `PartName="/${to}"`);
    zip.file("[Content_Types].xml", xml);
  }
  return zip.generateAsync({ type: "uint8array" });
}

/** exceljs workbook from bytes, also for files saved by openpyxl. */
export async function loadExcel(data: ArrayBuffer | Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await normalizeXlsx(data)) as unknown as ArrayBuffer);
  return wb;
}

function rowsOf(ws: ExcelJS.Worksheet): Cell[][] {
  const rows: Cell[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    rows[n - 1] = (row.values as ExcelJS.CellValue[]).slice(1).map(cellValue);
  });
  return Array.from(rows, (r) => r ?? []);
}

export async function readWorkbook(data: ArrayBuffer | Uint8Array): Promise<Workbook> {
  const wb = await loadExcel(data);
  const out: Workbook = {};
  wb.eachSheet((ws) => (out[ws.name] = rowsOf(ws)));
  return out;
}

export interface MarkedSheet {
  name: string;
  rows: Cell[][];
  /** at least half of the filled cells of the row are struck through */
  struck: boolean[];
}

/** Like readWorkbook, and says which rows people struck through. */
export async function readMarkedSheets(data: ArrayBuffer | Uint8Array): Promise<MarkedSheet[]> {
  const wb = await loadExcel(data);
  return wb.worksheets.map((ws) => {
    const struck: boolean[] = [];
    ws.eachRow((row, n) => {
      let filled = 0;
      let gone = 0;
      row.eachCell((c) => {
        filled++;
        if (c.font?.strike) gone++;
      });
      struck[n - 1] = filled > 0 && gone * 2 >= filled;
    });
    return { name: ws.name, rows: rowsOf(ws), struck: Array.from(struck, Boolean) };
  });
}
