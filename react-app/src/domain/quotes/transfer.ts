/**
 * Quote lines -> prefilled parts (M4.5): port of Python quote_transfer.export_to_fill (decision 62). The ticked
 * lines become parts in To fill with everything the quote gives; class, material group, Use for, reorder point
 * stay for a person (the class is only a hint, as in Python).
 */
import { norm } from "../duplicates";
import { nameTokens, type SupplierIndex } from "../supplier-match";
import type { Translator } from "../translator";
import { pyRound } from "./normalise";

export const UNIT_MAP: Record<string, string> = {
  PC: "PCS",
  PCS: "PCS",
  PCE: "PCS",
  ST: "PCS",
  STK: "PCS",
  EA: "PCS",
  M: "M",
};
/** first guess for suppliers not in the supplier aliases (Python SUPPLIER_DEFAULTS) */
export const SUPPLIER_DEFAULTS: [string, string, string][] = [
  ["SCHMID", "DE", "SCHMID"],
  ["HIRATA", "JP", "Hirata"],
  ["STEPAN", "", "Stepan"],
];
const GERMAN = "description is German";
export const MAX_DESC = 40;

export interface TransferQuote {
  id: string;
  file_name: string;
  supplier_name: string | null;
  quote_no: string | null;
  /** ISO date */
  quote_date: string | null;
  currency: string | null;
}
export interface TransferLine {
  id: string;
  pos: string | null;
  supplier_part_no: string | null;
  mfr_part_no: string | null;
  description: string | null;
  qty: number | null;
  unit: string | null;
  unit_price: number | null;
  price_per: number | null;
  discount_pct: number | null;
  moq: number | null;
  lead_time_days: number | null;
  ats_matnr: string | null;
  notes: string[] | null;
  country: string | null;
  hs_code: string | null;
  part_id: string | null;
}
export interface AliasRow {
  quote_name: string;
  supplier_no: string | null;
  country: string | null;
  manufacturer_name: string | null;
}

// ---------------------------------------------------------------- class hints (Python quote_extractor.ClassHints)
const HINT_STOP = new Set([
  "FOR",
  "AND",
  "WITH",
  "THE",
  "AT&S",
  "PARTS",
  "OTHER",
  "ACCESSORIES",
  "ELECTR",
  "PARTS)",
]);
export function hintWords(s: string): Set<string> {
  const ws = new Set(
    (s.toUpperCase().match(/[A-Z]{3,}/g) ?? []).map((w) => (w.length > 4 ? w.replace(/S+$/, "") : w)),
  );
  return new Set([...ws].filter((w) => !HINT_STOP.has(w)));
}
export class ClassHints {
  readonly entries: [string, string, Set<string>][];
  readonly byCode = new Map<string, string>();
  constructor(rows: readonly { class_name: string; keyword: string }[]) {
    this.entries = rows
      .filter((r) => r.class_name && r.keyword)
      .map((r) => [r.class_name.trim(), r.keyword.toUpperCase(), hintWords(r.keyword.toUpperCase())]);
    for (const r of rows) if (r.class_name) this.byCode.set(r.class_name.trim(), r.keyword);
  }
  /** -> [best class, "class (keyword) / ..." top 3] */
  suggest(description: string): [string, string] {
    const d = hintWords(description);
    if (!d.size) return ["", ""];
    const best: [number, number, string, string][] = [];
    for (const [c, k, ws] of this.entries) {
      const n = [...d].filter((w) => ws.has(w)).length;
      if (n) best.push([n / ws.size, n, c, k]);
    }
    if (!best.length) return ["", ""];
    const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
    best.sort((a, b) => cmp(b[0], a[0]) || cmp(b[1], a[1]) || cmp(b[2], a[2]) || cmp(b[3], a[3]));
    return [
      best[0]![2],
      best
        .slice(0, 3)
        .map(([, , c, k]) => `${c} (${k})`)
        .join(" / "),
    ];
  }
  /** "KEYWORD  |  ECL_B_..." like the Python class dropdown, or the hint itself */
  pickText(code: string): string {
    const kw = this.byCode.get(code);
    return kw !== undefined ? `${kw}  |  ${code}` : code;
  }
}
const codeOf = (text: string) => /ECL_B_\w+/i.exec(text)?.[0].toUpperCase() ?? "";

// ---------------------------------------------------------------- helpers
export const fmtPrice = (v: number) => (v >= 1 ? pyRound(v, 2) : pyRound(v, 4));
const s = (v: string | null | undefined) => (v ?? "").trim();
const isoToDmy = (iso: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : s(iso);
};

/** Shortens to 40 characters at a word end (the full text stays in "Supplier description"). */
export function shorten(text: string, max = MAX_DESC): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max + 1).join("");
  const i = cut.lastIndexOf(" ");
  return (i >= max / 2 ? cut.slice(0, i) : chars.slice(0, max).join("")).replace(/[\s,;/-]+$/, "");
}

export function aliasFor(name: string, aliases: readonly AliasRow[]): AliasRow | null {
  const exact = aliases.find((a) => a.quote_name.trim().toLowerCase() === name.trim().toLowerCase());
  if (exact) return exact;
  const toks = nameTokens(name);
  return (
    aliases.find((a) => {
      const at = nameTokens(a.quote_name);
      return toks.length > 0 && at.length > 0 && at.every((w) => toks.includes(w));
    }) ?? null
  );
}

export interface TransferRefs {
  rates: ReadonlyMap<string, number>;
  aliases: readonly AliasRow[];
  suppliers: SupplierIndex | null;
  translator: Translator | null;
  classes: ClassHints | null;
  /** normalised manufacturer part number -> part id of the parts already there */
  knownParts: ReadonlyMap<string, string>;
}

export interface PartDraft {
  desc_en: string;
  desc_en_suggested: boolean;
  desc_de: string;
  de_state: "empty" | "suggested";
  base_uom: string;
  price: number | null;
  moq: number | null;
  manufacturer_no: string;
  manufacturer_name: string;
  planned_deliv_time: number | null;
  country_origin: string;
  comm_code: string;
  mfr_part_no: string;
  src_desc: string;
  src_mfr_part: string;
  src_qty: number | null;
  src_ref: string;
  quote_id: string;
  quote_line_id: string;
}
export interface TransferResult {
  line_id: string;
  pos: string;
  /** why the line was not taken over ("" = taken) */
  skip: string;
  part: PartDraft | null;
  class_hint: string;
  class_other: string;
  /** the Python "Remarks" column of the To-fill file */
  notes: string[];
}

function supplierInfo(
  supplier: string,
  refs: TransferRefs,
): { no: string; country: string; name: string; note: string } {
  const a = aliasFor(supplier, refs.aliases);
  const full = supplier.split("(")[0]!.trim();
  const def = SUPPLIER_DEFAULTS.find(([k]) => supplier.toUpperCase().includes(k));
  const info = {
    no: s(a?.supplier_no),
    country: a ? s(a.country) : (def?.[1] ?? ""),
    name: a ? s(a.manufacturer_name) : (def?.[2] ?? full),
    note: "",
  };
  if (refs.suppliers && !info.no) {
    const inner = supplier.includes("(")
      ? supplier.slice(supplier.indexOf("(") + 1, supplier.lastIndexOf(")"))
      : "";
    const { match, candidates } = refs.suppliers.best([supplier, full, inner, info.name].filter(Boolean));
    if (match) {
      info.no = match.no;
      info.note = `supplier no. from the master list: ${match.name} (${match.country})`;
    } else if (candidates.length)
      info.note =
        "choose the supplier no.: " +
        candidates
          .slice(0, 4)
          .map((c) => `${c.rec.no} ${c.rec.name} (${c.rec.country})`)
          .join(" / ");
    else info.note = `'${full}' is not in the supplier master list - enter the SAP supplier no.`;
  }
  return info;
}

/** Python export_to_fill for the ticked lines of one quote; a part number twice in the batch is taken once. */
export function transferLines(
  quote: TransferQuote,
  lines: readonly TransferLine[],
  refs: TransferRefs,
): TransferResult[] {
  const supplier = s(quote.supplier_name);
  const sup = supplierInfo(supplier, refs);
  const cur = (s(quote.currency) || "EUR").toUpperCase();
  const rate = cur === "EUR" ? 1 : (refs.rates.get(cur) ?? null);
  const quoteRef = `${s(quote.quote_no)} / ${isoToDmy(quote.quote_date)}`.replace(/^[ /]+|[ /]+$/g, "");
  const batch = new Map<string, string>();
  return lines.map((ln): TransferResult => {
    const pos = s(ln.pos);
    const base = { line_id: ln.id, pos, part: null, class_hint: "", class_other: "", notes: [] };
    const supPart = s(ln.supplier_part_no);
    const mfrPart = s(ln.mfr_part_no);
    const partNo = supPart || mfrPart;
    if (ln.part_id) return { ...base, skip: `already part ${ln.part_id}` };
    if (s(ln.ats_matnr)) return { ...base, skip: `not taken - already in SAP as ${s(ln.ats_matnr)}` };
    const known = partNo ? refs.knownParts.get(norm(partNo)) : undefined;
    if (known) return { ...base, skip: `already part ${known}` };
    const twice = partNo ? batch.get(norm(partNo)) : undefined;
    if (twice) return { ...base, skip: `same part number as pos. ${twice} - taken once` };
    if (partNo) batch.set(norm(partNo), pos || ln.id);

    const desc = s(ln.description);
    const lineNotes = ln.notes ?? [];
    const germanOnly = lineNotes.includes(GERMAN);
    const price = ln.unit_price;
    const per = ln.price_per || 1;
    const disc = ln.discount_pct || 0;
    const eur = price !== null && rate ? fmtPrice((price / per) * (1 - disc / 100) * rate) : null;
    const rawUnit = s(ln.unit).toUpperCase();
    const unit = UNIT_MAP[rawUnit] ?? (rawUnit || "PCS");
    const check = [...lineNotes];
    if (price !== null && rate === null) check.push(`no exchange rate for ${cur} (use --rate ${cur}=...)`);
    const notes = check.length ? [check.join(" | ")] : [];
    if (eur === null && price !== null) notes.push(`no exchange rate for ${cur} - enter the EUR price`);
    if (sup.note) notes.push(sup.note);

    let hint = "";
    let alts = "";
    if (refs.classes) {
      const [cls, top] = refs.classes.suggest(
        germanOnly || lineNotes.some((n) => n.includes("German")) ? "" : desc,
      );
      hint = cls ? refs.classes.pickText(cls) : "";
      const hc = codeOf(hint);
      alts = top
        .split(" / ")
        .filter((a) => a && !(hc && a.includes(hc)))
        .join(" / ");
    }
    let deSug = "";
    if (refs.translator && desc && !germanOnly) {
      const t = refs.translator.translate(desc);
      if (t.text && !t.unknown.length && t.source !== "glossary+partial") deSug = t.text;
      else if (t.text)
        notes.push("German text needed - not in the glossary: " + (t.unknown.join(", ") || "?"));
    }
    // app additions (decision 62): English suggestion for German-only texts, 40-character limit, SAP unit length
    let en = germanOnly ? "" : desc;
    let enSuggested = false;
    if (germanOnly && refs.translator) {
      const t = refs.translator.toEnglish(desc);
      if (t.text && !t.unknown.length) {
        en = t.text;
        enSuggested = true;
      }
    }
    const de = germanOnly ? desc : deSug;
    const enShort = shorten(en);
    const deShort = shorten(de);
    if (enShort !== en) {
      notes.push(
        `English description shortened from ${[...en].length} to ${[...enShort].length} characters - check it`,
      );
      enSuggested = true;
    }
    if (deShort !== de)
      notes.push(
        `German description shortened from ${[...de].length} to ${[...deShort].length} characters - check it`,
      );
    const uom = [...unit].length <= 3 ? unit : "";
    if (!uom) notes.push(`unit "${unit}" has more than 3 letters - choose the SAP unit`);

    return {
      ...base,
      skip: "",
      class_hint: hint,
      class_other: alts,
      notes,
      part: {
        desc_en: enShort,
        desc_en_suggested: enSuggested,
        desc_de: deShort,
        de_state: deShort ? "suggested" : "empty",
        base_uom: uom,
        price: eur,
        moq: ln.moq,
        manufacturer_no: sup.no,
        manufacturer_name: sup.name,
        planned_deliv_time: ln.lead_time_days,
        country_origin: (s(ln.country) || sup.country).toUpperCase(),
        comm_code: s(ln.hs_code),
        mfr_part_no: partNo,
        src_desc: desc,
        src_mfr_part: mfrPart,
        src_qty: ln.qty,
        src_ref: [quote.file_name, quoteRef, pos ? `pos. ${pos}` : ""].filter(Boolean).join(" · "),
        quote_id: quote.id,
        quote_line_id: ln.id,
      },
    };
  });
}
