/**
 * Quotes (M4.4): read an uploaded file (supplier PDF or AT&S spare part list), validate it and keep the quote, its
 * lines and the file. Local mode keeps the file (base64) in the browser database; SharePoint keeps it in
 * the list SAP_Files (decision 71). Decision 61.
 */
import { checkDuplicates, norm } from "../domain/duplicates";
import { tidyCase } from "../domain/text-case";
import type { Permission } from "../domain/permissions";
import { extractFromPages } from "../domain/quotes/extract";
import { readGeneric } from "../domain/quotes/generic";
import { readHeader, type QuoteHeader } from "../domain/quotes/header";
import type { QuoteDoc, QuoteLine } from "../domain/quotes/model";
import { fullText, type PageText, type Word } from "../domain/quotes/pdf-words";
import { isSpareList, parseSpareList, SPL_SHEET } from "../domain/quotes/spare-list";
import {
  aliasFor,
  transferLines,
  UNIT_MAP,
  type AliasRow,
  type TransferLine,
  type TransferQuote,
  type TransferResult,
} from "../domain/quotes/transfer";
import { quoteName } from "../domain/quote-name";
import { withReorderPoint } from "../domain/reorder-point";
import { isSapSystem, SAP_SYSTEMS } from "../domain/schema";
import { Translator, type GlossaryRow } from "../domain/translator";
import { lineCheck, validateQuote, type QuoteIssue, type Validated } from "../domain/quotes/validate";
import { nameTokens, SupplierIndex } from "../domain/supplier-match";
import type { NewRecord, RecordOf } from "../domain/types";
import { LOCKED_STATUSES } from "../domain/workflow";
import { ValidationError } from "../repositories/errors";
import { cleanFileName } from "./attachment-service";
import { fromBase64, toBase64 } from "./base64";
import type { DataService } from "./data-service";
import { extOf } from "./file-name";
import { loadDuplicateSource } from "./duplicate-service";
import type { Workbook } from "../domain/reference-parsers";
import { readWorkbook } from "./excel-read";
import { readPdf, TooManyPages, type PdfJsLike } from "./pdf-reader";
import { removeParts } from "./work-data-service";
import { MAX_REMARK } from "./remarks-service";

export type Quote = RecordOf<"quotes">;
export type QuoteLineRec = RecordOf<"quoteLines">;
export const MAX_QUOTE_BYTES = 15 * 1024 * 1024;
export const QUOTE_ACCEPT = ".pdf,.xlsx";
const MIME = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Where a line is in the PDF (points, top-left origin like pdfplumber). */
export interface SourceArea {
  page: number;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  page_width: number;
  page_height: number;
}
export interface ReadQuote {
  doc: QuoteDoc;
  head: QuoteHeader;
  areas: (SourceArea | null)[];
}
export interface ReadFile {
  name: string;
  kind: "pdf" | "spare_part_list";
  mime: string;
  bytes: Uint8Array;
  quotes: ReadQuote[];
}

const fail = (message: string): never => {
  throw new ValidationError("quotes", [{ field: "file_name", message }]);
};

const clean = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");

/**
 * Finds each line's row in the PDF: the first word (after the previous line's row) that holds the line's part
 * number, else its first description word; the area is that row (words within 3 pt of the same top).
 */
export function locateLines(lines: readonly QuoteLine[], pages: readonly PageText[]): (SourceArea | null)[] {
  let page = 0;
  let after = -1;
  return lines.map((ln) => {
    const keys = [ln.supplier_part_no, ln.manufacturer_part_no, ln.description.split(/\s+/)[0] ?? ""]
      .map(clean)
      .filter((k) => k.length >= 3);
    for (const key of keys) {
      for (let p = page; p < pages.length; p++) {
        const pg = pages[p]!;
        const hit =
          pg.words.find(
            (w) => (p > page || w.top > after) && clean(w.text).length >= 3 && clean(w.text).includes(key),
          ) ??
          pg.words.find(
            (w) => (p > page || w.top > after) && key.includes(clean(w.text)) && clean(w.text).length >= 5,
          );
        if (!hit) continue;
        const row: Word[] = pg.words.filter((w) => Math.abs(w.top - hit.top) <= 3);
        page = p;
        after = hit.top + 1;
        return {
          page: pg.page,
          x0: Math.min(...row.map((w) => w.x0)),
          x1: Math.max(...row.map((w) => w.x1)),
          top: Math.min(...row.map((w) => w.top)),
          bottom: Math.max(...row.map((w) => w.bottom)),
          page_width: pg.width,
          page_height: pg.height,
        };
      }
    }
    return null;
  });
}

/**
 * After the (Python-ported) readers: descriptions in tidy case and units as SAP writes them (PC, ST, EA -> PCS).
 * Decision 73. The readers themselves stay 1:1 with Python.
 */
export function tidyDoc<D extends { lines: { description: string; unit: string; notes?: string[] }[] }>(
  doc: D,
): D {
  return {
    ...doc,
    lines: doc.lines.map((ln) => {
      const u = (ln.unit ?? "").trim().toUpperCase();
      // German nouns keep their capital and adjectives stay small: German texts are left as written
      const german = ln.notes?.includes("description is German");
      return {
        ...ln,
        description: german ? ln.description : tidyCase(ln.description),
        unit: u ? (UNIT_MAP[u] ?? u) : ln.unit,
      };
    }),
  };
}

/**
 * AT&S spare part lists have the MOQ in the column SSQ (user, 2026-12-22, decision 113). Where the MOQ cell is
 * empty, the SSQ of the row is taken. The reader itself stays as the Python tool's.
 */
export function ssqAsMoq(wb: Workbook): Workbook {
  const rows = wb[SPL_SHEET];
  if (!rows?.length) return wb;
  const head = (rows[0] ?? []).map((c) =>
    String(c ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase(),
  );
  const ssq = head.indexOf("ssq");
  if (ssq < 0) return wb;
  let moq = head.indexOf("moq");
  const first = [...(rows[0] ?? [])];
  if (moq < 0) {
    // no MOQ column: one is added at the end
    moq = first.length;
    first[moq] = "MOQ";
  }
  const empty = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
  const out = rows.map((r, i) => {
    if (i === 0) return first;
    if (!r || !empty(r[moq]) || empty(r[ssq])) return r;
    const copy = [...r];
    copy[moq] = r[ssq]!;
    return copy;
  });
  return { ...wb, [SPL_SHEET]: out };
}

/** Reads the file into quotes (a PDF is one quote, a spare part list one per supplier). Nothing is saved. */
export async function readQuoteFile(
  file: { name: string; bytes: Uint8Array },
  deps: { pdfjs: PdfJsLike; today: Date },
): Promise<ReadFile> {
  const name = cleanFileName(file.name);
  const ext = extOf(name);
  if (ext !== "pdf" && ext !== "xlsx")
    fail("Only PDF quotes (.pdf) and AT&S spare part lists (.xlsx) can be read.");
  if (!file.bytes.length) fail("The file is empty.");
  if (file.bytes.length > MAX_QUOTE_BYTES)
    fail(`The file is ${(file.bytes.length / 1048576).toFixed(1)} MB - max. 15 MB.`);
  if (ext === "pdf") {
    let pages: PageText[];
    try {
      pages = await readPdf(deps.pdfjs, file.bytes.slice());
    } catch (e) {
      if (e instanceof TooManyPages) return fail(e.message);
      return fail("The PDF cannot be opened (damaged or password protected).");
    }
    const doc = extractFromPages(name, pages, { today: deps.today, generic: readGeneric });
    return {
      name,
      kind: "pdf",
      mime: MIME.pdf,
      bytes: file.bytes,
      // find the lines in the PDF with the supplier's own text, then tidy
      quotes: [
        { doc: tidyDoc(doc), head: readHeader(doc, fullText(pages)), areas: locateLines(doc.lines, pages) },
      ],
    };
  }
  let wb;
  try {
    wb = await readWorkbook(file.bytes.slice());
  } catch {
    return fail("The Excel file cannot be opened.");
  }
  if (!isSpareList(wb)) fail('This Excel file is not an AT&S spare part list (no sheet "Spare Parts List").');
  const docs = parseSpareList(name, ssqAsMoq(wb), deps.today);
  if (!docs.length) fail("The spare part list has no lines.");
  return {
    name,
    kind: "spare_part_list",
    mime: MIME.xlsx,
    bytes: file.bytes,
    quotes: docs.map((doc) => ({
      doc: tidyDoc(doc),
      head: readHeader(doc, ""),
      areas: doc.lines.map(() => null),
    })),
  };
}

export interface QuoteRefs {
  rates: Map<string, number>;
  aliases: RecordOf<"supplierAliases">[];
  suppliers: SupplierIndex | null;
  quotes: Quote[];
  duplicate: (ln: QuoteLine) => string;
}

export async function loadQuoteRefs(ds: DataService): Promise<QuoteRefs> {
  const [rates, aliases, suppliers, quotes, dup] = await Promise.all([
    ds.repo("exchangeRates").all(),
    ds.repo("supplierAliases").all(),
    ds.repo("suppliers").all(),
    ds.repo("quotes").all(),
    loadDuplicateSource(ds),
  ]);
  const modes = { ...dup.modes, description: "OFF", similarDescription: "OFF" } as const;
  return {
    rates: new Map(rates.map((r) => [r.currency.toUpperCase(), r.rate_to_eur])),
    aliases,
    suppliers: suppliers.length ? new SupplierIndex(suppliers) : null,
    quotes,
    duplicate: (ln) => {
      const part = ln.manufacturer_part_no || ln.supplier_part_no;
      if (!part) return "";
      const r = checkDuplicates({ mfr_part_no: part }, dup.materials, modes);
      return r.hits.length
        ? `Part number ${part} is already known: ${r.hits.map((h) => h.matnr).join(", ")}.`
        : "";
    },
  };
}

/** SAP supplier number for the name in the quote: supplier aliases first, then the supplier list (score 80+). */
export function supplierNoFor(name: string, refs: Pick<QuoteRefs, "aliases" | "suppliers">): string {
  if (!nameTokens(name).length) return "";
  const a = aliasFor(name, refs.aliases as AliasRow[]);
  if (a?.supplier_no) return a.supplier_no;
  const best = refs.suppliers?.best([name]);
  const top = best?.candidates[0];
  return top && top.score >= 80 && best?.match ? best.match.no : "";
}

export function validateRead(q: ReadQuote, refs: QuoteRefs, today: Date): Validated {
  return validateQuote(q.doc, q.head, {
    today,
    rates: refs.rates,
    quotes: refs.quotes,
    duplicate: refs.duplicate,
  });
}

function guard(can: (p: Permission) => boolean) {
  if (!can("quotes.upload"))
    throw new ValidationError("quotes", [
      { field: "file_name", message: 'You do not have the right "quotes.upload"' },
    ]);
}

/** Saves the lines of a quote, only those `from` on. */
async function saveLines(ds: DataService, quoteId: string, q: ReadQuote, v: Validated, from = 0) {
  const { doc, areas } = q;
  const rows = doc.lines.map((ln, i) => ({
    quote_id: quoteId,
    pos: ln.item,
    supplier_part_no: ln.supplier_part_no,
    mfr_part_no: ln.manufacturer_part_no,
    description: ln.description,
    long_text: ln.long_text || null,
    qty: ln.qty,
    unit: ln.unit,
    unit_price: ln.unit_price,
    price_per: ln.price_per,
    line_value: ln.line_value,
    currency: doc.currency.slice(0, 3) || null,
    discount_pct: ln.discount_pct ?? (doc.discount_pct || null),
    net_price_eur: v.lines[i]!.net_price_eur,
    moq: ln.moq,
    lead_time_days: ln.delivery_days ?? doc.delivery_days,
    ats_matnr: ln.customer_material_no || null,
    check: v.lines[i]!.check,
    notes: ln.notes,
    source_area: areas[i] ?? null,
    part_id: null,
    issues: v.lines[i]!.issues,
    category: ln.category || null,
    country: ln.country || null,
    hs_code: ln.hs_code || null,
  }));
  if (rows.length > from) await ds.repo("quoteLines").bulkCreate(rows.slice(from));
}

/** Saves the read file: one quote record per quote (with the file) and its lines with their checks. */
export async function saveQuotes(
  ds: DataService,
  read: ReadFile,
  can: (p: Permission) => boolean,
  today: Date,
): Promise<Quote[]> {
  guard(can);
  const refs = await loadQuoteRefs(ds);
  const content = toBase64(read.bytes);
  const out: Quote[] = [];
  for (const q of read.quotes) {
    const { doc, head } = q;
    const v = validateRead(q, refs, today);
    const quote = await ds.repo("quotes").create({
      file_name: read.name,
      kind: read.kind,
      layout: doc.layout,
      supplier_name: doc.supplier,
      supplier_no: supplierNoFor(doc.supplier, refs) || null,
      quote_no: doc.doc_no,
      quote_date: head.quote_date || null,
      valid_until: head.valid_until || null,
      currency: doc.currency.slice(0, 3) || null,
      net_total: doc.items_total,
      final_amount: doc.final_amount,
      min_order_amount: head.min_order_amount,
      payment_terms: head.payment_terms || null,
      incoterms: head.incoterms || null,
      line_count: doc.lines.length,
      check_count: v.lines.filter((l) => l.check === "CHECK" || l.check === "ERROR").length,
      notes: doc.notes,
      validity_text: head.validity_text || null,
      vat_rate: head.vat_rate,
      vat_amount: head.vat_amount,
      inquiry_ref: head.inquiry_ref || null,
      issues: v.issues,
      mime: read.mime,
      size: read.bytes.length,
      content,
    });
    await saveLines(ds, quote.id, q, v);
    refs.quotes.push(quote);
    out.push(quote);
  }
  return out;
}

/** Saving stopped on the way the first time: the lines that are missing are saved now (they are written in order). */
async function completeLines(ds: DataService, quotes: readonly Quote[], read: ReadFile, today: Date) {
  for (const [i, quote] of quotes.entries()) {
    const have = await ds.repo("quoteLines").count({ quote_id: quote.id });
    const q = read.quotes[i]!;
    if (have >= q.doc.lines.length) continue;
    const refs = await loadQuoteRefs(ds);
    refs.quotes = refs.quotes.filter((x) => x.id !== quote.id);
    await saveLines(ds, quote.id, q, validateRead(q, refs, today), have);
  }
}

/**
 * The same file dropped again (M9.8): the quotes kept from the first time are used, nothing is saved twice. With
 * copies from before, the one whose lines were made into parts is taken. A new file is saved.
 */
export async function takeQuotes(
  ds: DataService,
  read: ReadFile,
  can: (p: Permission) => boolean,
  today: Date,
): Promise<{ quotes: Quote[]; again: boolean }> {
  guard(can);
  const content = toBase64(read.bytes);
  // SharePoint keeps the content in its own list: there the name and size tell that it is the same file
  const same = (await ds.repo("quotes").all()).filter((q) =>
    q.content ? q.content === content : q.file_name === read.name && q.size === read.bytes.length,
  );
  if (same.length) {
    const used = new Map<string, number>();
    for (const l of await ds.repo("quoteLines").all())
      if (l.part_id) used.set(l.quote_id, (used.get(l.quote_id) ?? 0) + 1);
    const found = read.quotes.map(
      ({ doc }) =>
        same
          .filter(
            (q) => (q.quote_no ?? "") === (doc.doc_no ?? "") && (q.supplier_name ?? "") === doc.supplier,
          )
          .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.id.localeCompare(b.id))[0],
    );
    if (found.length && found.every(Boolean)) {
      await completeLines(ds, found as Quote[], read, today);
      return { quotes: found as Quote[], again: true };
    }
  }
  return { quotes: await saveQuotes(ds, read, can, today), again: false };
}

/** The part each line already has: made from it, or with the same part number (not cancelled). */
export async function partsOfLines(
  ds: DataService,
  lines: readonly QuoteLineRec[],
): Promise<Map<string, RecordOf<"parts">>> {
  const parts = (await ds.repo("parts").all()).filter((p) => p.status !== "cancelled");
  const byId = new Map(parts.map((p) => [p.id, p]));
  const byNo = new Map(parts.filter((p) => p.mfr_part_no).map((p) => [norm(p.mfr_part_no!), p]));
  const out = new Map<string, RecordOf<"parts">>();
  for (const l of lines) {
    const no = (l.supplier_part_no || l.mfr_part_no || "").trim();
    const part = (l.part_id ? byId.get(l.part_id) : undefined) ?? (no ? byNo.get(norm(no)) : undefined);
    if (part) out.set(l.id, part);
  }
  return out;
}

/** Quotes, newest first, without the file content. */
export async function listQuotes(ds: DataService): Promise<Quote[]> {
  const rows = await ds.repo("quotes").all();
  return rows
    .map((r) => ({ ...r, content: null }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id.localeCompare(a.id));
}

/** Per quote: how many of its parts are created already, how many lines are to check, and its parts' numbers and descriptions for the search. */
export async function quoteLineIndex(
  ds: DataService,
): Promise<Map<string, { created: number; toCheck: number; text: string }>> {
  const out = new Map<string, { created: number; toCheck: number; text: string }>();
  for (const l of (await ds.repo("quoteLines").all()).map(currentLine)) {
    const e = out.get(l.quote_id) ?? { created: 0, toCheck: 0, text: "" };
    if (l.part_id) e.created++;
    if (l.check === "CHECK" || l.check === "ERROR") e.toCheck++;
    e.text += ` ${l.mfr_part_no ?? ""} ${l.supplier_part_no ?? ""} ${l.description ?? ""}`.toLowerCase();
    out.set(l.quote_id, e);
  }
  return out;
}

/** Search text matches: every word of the query appears (any order, any case). */
export function matchesSearch(text: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = text.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Lines saved before decision 96 still hold the finding about Japanese characters: left out. */
function currentLine(l: QuoteLineRec): QuoteLineRec {
  const all = issuesOf(l.issues);
  const issues = all.filter((i) => i.code !== "japanese");
  const notes = (l.notes as string[] | null)?.filter((x) => !x.startsWith("model number contains Japanese"));
  return issues.length === all.length
    ? l
    : { ...l, issues, notes: notes ?? null, check: lineCheck(issues, !!l.ats_matnr) };
}

export async function quoteLines(ds: DataService, quoteId: string): Promise<QuoteLineRec[]> {
  const rows = await ds.repo("quoteLines").all({ quote_id: quoteId });
  const n = (p: string | null) => (p && /^\d+$/.test(p) ? Number(p) : Number.MAX_SAFE_INTEGER);
  return rows.map(currentLine).sort((a, b) => n(a.pos) - n(b.pos) || a.id.localeCompare(b.id));
}

export async function quoteFile(
  ds: DataService,
  id: string,
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const q = await ds.repo("quotes").get(id);
  if (!q?.content) throw new Error("File not found");
  return { name: q.file_name, mime: q.mime ?? "application/octet-stream", bytes: fromBase64(q.content) };
}

/**
 * Parts of a quote that are deleted with it: every part that is not created in SAP (user, 2026-12-22, decision
 * 110). Created parts stay: SAP has them, the master list names them.
 */
export async function partsToDelete(ds: DataService, quoteId: string) {
  return (await ds.repo("parts").all({ quote_id: quoteId })).filter((p) => !LOCKED_STATUSES.has(p.status));
}

/**
 * Deletes every part made from the quote that is not created in SAP, with attachments and their place in SAP runs.
 * Without created parts the lines and the quote go too. With created parts the quote and its lines stay, archived,
 * so those parts keep their PDF (user, 2026-12-22). Parts first: a stop on the way can be repeated.
 */
export async function deleteQuote(
  ds: DataService,
  quote: Quote,
  input: ArchiveInput,
): Promise<{ parts: number; kept: number }> {
  guard(input.can);
  const parts = await partsToDelete(ds, quote.id);
  if (parts.length && !input.can("parts.cancel"))
    throw new ValidationError("parts", [
      { field: "status", message: 'Deleting its parts needs the right "parts.cancel"' },
    ]);
  await removeParts(ds, parts);
  const left = new Set((await ds.repo("parts").all({ quote_id: quote.id })).map((p) => p.id));
  const kept = left.size;
  for (const l of await ds.repo("quoteLines").all({ quote_id: quote.id }))
    if (!kept) await ds.repo("quoteLines").remove(l.id, l.version);
    else if (l.part_id && !left.has(l.part_id))
      await ds.repo("quoteLines").update(l.id, { part_id: null }, l.version);
  if (!kept) await ds.repo("quotes").remove(quote.id, quote.version);
  else await archiveQuote(ds, quote, input);
  return { parts: parts.length, kept };
}

/** Archived (M9.8, decision 93): done with it, out of the way; its PDF, lines and parts stay. */
export const isArchived = (q: Pick<Quote, "archived_at">) => !!q.archived_at;

export interface ArchiveInput {
  can: (p: Permission) => boolean;
  user: string;
  now?: Date;
}

async function setArchived(
  ds: DataService,
  quote: Quote,
  input: ArchiveInput,
  patch: { archived_at: string | null; archived_by: string | null },
): Promise<Quote> {
  guard(input.can);
  const cur = await ds.repo("quotes").get(quote.id);
  if (!cur) return fail("This quote was deleted in the meantime.");
  if (isArchived(cur) === !!patch.archived_at) return cur;
  return ds.repo("quotes").update(cur.id, patch, cur.version);
}

export const archiveQuote = (ds: DataService, quote: Quote, input: ArchiveInput) =>
  setArchived(ds, quote, input, {
    archived_at: (input.now ?? new Date()).toISOString(),
    archived_by: input.user,
  });

export const restoreQuote = (ds: DataService, quote: Quote, input: ArchiveInput) =>
  setArchived(ds, quote, input, { archived_at: null, archived_by: null });

export const issuesOf = (v: unknown): QuoteIssue[] => (Array.isArray(v) ? (v as QuoteIssue[]) : []);

// ---------------------------------------------------------------- M4.5 lines -> parts
export interface CreatedFromQuote {
  created: { line_id: string; pos: string; part: RecordOf<"parts"> }[];
  skipped: { line_id: string; pos: string; reason: string }[];
}

/** The remark lines a new part gets: where it comes from, the notes (Python "Remarks"). */
export function transferRemarks(quote: Quote, r: TransferResult, user: string, day: string): string {
  const head = [`From quote ${quoteName(quote)}`, r.pos ? `pos. ${r.pos}` : ""].filter(Boolean).join(", ");
  const texts = [head];
  texts.push(...r.notes);
  return texts
    .map(
      (t) =>
        `${day} ${user}: ${t
          .replace(/[\r\n]+/g, " ")
          .trim()
          .slice(0, MAX_REMARK)}`,
    )
    .join("\n");
}

/** A part as it would be created from a line; nothing is saved yet. */
export interface PartDraft {
  line: QuoteLineRec;
  pos: string;
  data: NewRecord<"parts">;
}
export interface PartInput {
  sapSystem: string;
  user: string;
  can: (p: Permission) => boolean;
  now?: Date;
}

/** The parts in To fill for the ticked lines (decision 62), and why a line gives none. */
export async function draftParts(
  ds: DataService,
  quoteId: string,
  lineIds: readonly string[],
  input: PartInput,
): Promise<{ drafts: PartDraft[]; skipped: CreatedFromQuote["skipped"] }> {
  if (!input.can("parts.create"))
    throw new ValidationError("parts", [
      { field: "quote_id", message: 'You do not have the right "parts.create"' },
    ]);
  if (!isSapSystem(input.sapSystem))
    throw new ValidationError("parts", [
      { field: "sap_system", message: `SAP system: ${SAP_SYSTEMS.join(" or ")}` },
    ]);
  if (!lineIds.length)
    throw new ValidationError("parts", [{ field: "quote_id", message: "Tick the lines first" }]);
  const quote = await ds.repo("quotes").get(quoteId);
  if (!quote)
    throw new ValidationError("parts", [{ field: "quote_id", message: "The quote is not there any more" }]);
  const want = new Set(lineIds);
  const lines = (await quoteLines(ds, quoteId)).filter((l) => want.has(l.id));
  const [rates, aliases, suppliers, glossary, parts, profiles] = await Promise.all([
    ds.repo("exchangeRates").all(),
    ds.repo("supplierAliases").all(),
    ds.repo("suppliers").all(),
    ds.repo("glossary").all(),
    ds.repo("parts").all(),
    ds.repo("sapProfiles").all(),
  ]);
  const knownParts = new Map<string, string>();
  for (const p of parts)
    if (p.status !== "cancelled" && p.mfr_part_no) knownParts.set(norm(p.mfr_part_no), p.id);
  const results = transferLines(quote as TransferQuote, lines as TransferLine[], {
    rates: new Map(rates.map((r) => [r.currency.toUpperCase(), r.rate_to_eur])),
    aliases: aliases as AliasRow[],
    suppliers: suppliers.length ? new SupplierIndex(suppliers) : null,
    translator: glossary.length ? new Translator(glossary as unknown as GlossaryRow[]) : null,
    knownParts,
  });
  const [profile] = profiles.sort((a, b) => a.name.localeCompare(b.name));
  const day = (input.now ?? new Date()).toISOString().slice(0, 10);
  const drafts: PartDraft[] = [];
  const skipped: CreatedFromQuote["skipped"] = [];
  for (const r of results) {
    if (!r.part) {
      const reason = r.skip.replace(/^already part \S+$/, "a part for it exists already");
      skipped.push({ line_id: r.line_id, pos: r.pos, reason });
      continue;
    }
    drafts.push({
      line: lines.find((l) => l.id === r.line_id)!,
      pos: r.pos,
      data: {
        status: "to_fill",
        plant: profile?.plant ?? "0230",
        sap_profile_id: profile?.id ?? null,
        sap_system: input.sapSystem,
        part_category: "New part",
        military: false,
        consignment: false,
        create_anyway: false,
        ...Object.fromEntries(Object.entries(r.part).map(([k, v]) => [k, v === "" ? null : v])),
        // tidy English input gives "unterer Rahmen": a description starts with a capital
        desc_de: r.part.desc_de ? r.part.desc_de.charAt(0).toUpperCase() + r.part.desc_de.slice(1) : null,
        de_state: r.part.de_state,
        desc_en_suggested: r.part.desc_en_suggested,
        remarks: transferRemarks(quote, r, input.user, day),
      },
    });
  }
  return { drafts, skipped };
}

/** Saves a drafted part and links its line to it. */
export async function createDraft(
  ds: DataService,
  draft: PartDraft,
  data = draft.data,
): Promise<RecordOf<"parts">> {
  const part = await ds.repo("parts").create(withReorderPoint(data));
  await ds.repo("quoteLines").update(draft.line.id, { part_id: part.id }, draft.line.version);
  return part;
}

/** Creates a part in To fill for each ticked line (decision 62) and links the line to it. */
export async function createPartsFromQuote(
  ds: DataService,
  quoteId: string,
  lineIds: readonly string[],
  input: PartInput,
): Promise<CreatedFromQuote> {
  const { drafts, skipped } = await draftParts(ds, quoteId, lineIds, input);
  const created: CreatedFromQuote["created"] = [];
  for (const d of drafts) created.push({ line_id: d.line.id, pos: d.pos, part: await createDraft(ds, d) });
  return { created, skipped };
}
