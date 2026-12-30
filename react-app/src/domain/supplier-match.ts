/**
 * Supplier search - port of the Python tool's SupplierMaster.find / best and _name_tokens
 * (Spare_Part_Creator.py). Used for the supplier field and for quote reading.
 *
 * Score: 100 = same words (legal forms like GMBH, LTD ignored); 80 - extra words = every typed word found
 * (a word of 4+ letters may be the start of a word); 50 = first word is the search term. +5 same country.
 * One difference (decision 46): equal scores are ordered by name, then number (Python: file order).
 */

export const LEGAL = new Set(
  (
    "GMBH GES MBH M B H AG KG CO LTD LIMITED CORPORATION CORP INC SRL SPA BV SA SAS OY AB KK PTE LLC PLC " +
    "GESMBH GESELLSCHAFT AND UND THE GROUP GEBR CO. KGAA SE NV S A R L OHG EU"
  ).split(" "),
);

export function nameTokens(name: string | null | undefined): string[] {
  const t = (name ?? "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9ÄÖÜ]+/g, " ");
  return t.split(" ").filter((w) => w && !LEGAL.has(w));
}

import { UNREADABLE_SUPPLIER } from "./reference-parsers";

export interface SupplierRow {
  supplier_no: string;
  name: string;
  search_term?: string | null;
  country?: string | null;
  city?: string | null;
  active?: boolean | null;
}

export interface SupplierRec {
  no: string;
  name: string;
  country: string;
  city: string;
  row: SupplierRow;
  tok: string[];
  st: string;
}

export interface Candidate {
  rec: SupplierRec;
  score: number;
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const allWords = (toks: string[], q: string[]) =>
  q.every((w) => toks.some((t) => t === w || (w.length >= 4 && t.startsWith(w))));

export class SupplierIndex {
  readonly recs: SupplierRec[] = [];
  readonly byNo = new Map<string, SupplierRec>();

  constructor(rows: readonly SupplierRow[]) {
    for (const r of rows) {
      const no = String(r.supplier_no ?? "").trim();
      if (!/^\d{4,10}$/.test(no)) continue; // Python: rows without a valid number are left out
      // Unreadable names and deactivated suppliers exist (get), but the name search never offers them.
      const searchable = r.name !== UNREADABLE_SUPPLIER && r.active !== false;
      const st = searchable ? nameTokens(r.search_term) : [];
      const rec: SupplierRec = {
        no,
        name: (r.name ?? "").trim(),
        country: (r.country ?? "").trim().toUpperCase(),
        city: (r.city ?? "").trim(),
        row: r,
        tok: searchable ? nameTokens(r.name) : [],
        st: st[0] ?? "",
      };
      this.recs.push(rec);
      this.byNo.set(no, rec);
    }
  }

  get(no: string): SupplierRec | undefined {
    return this.byNo.get(String(no ?? "").trim());
  }

  static label(rec: SupplierRec): string {
    return `${rec.no} | ${rec.name} | ${rec.country} ${rec.city}`.trim();
  }

  /** Candidates for a supplier name, best first. */
  find(name: string, country = ""): Candidate[] {
    const q = nameTokens(name);
    if (!q.length) return [];
    const out: Candidate[] = [];
    const cty = country.trim().toUpperCase();
    for (const rec of this.recs) {
      const toks = rec.tok;
      if (!toks.length) continue;
      let sc: number;
      if (sameList(toks, q)) sc = 100;
      else if (allWords(toks, q)) sc = 80 - (toks.length - q.length);
      else if (rec.st && rec.st === q[0] && q[0]!.length >= 4) sc = 50;
      else continue;
      if (cty && rec.country === cty) sc += 5;
      out.push({ rec, score: sc });
    }
    return out.sort(
      (a, b) =>
        b.score - a.score || a.rec.name.localeCompare(b.rec.name, "en") || a.rec.no.localeCompare(b.rec.no),
    );
  }

  /**
   * The one clear match (or null) and all candidates for one or more names. Taken only when no other
   * supplier fits nearly as well (OMRON AT and OMRON JP -> no automatic choice).
   */
  best(names: string[], country = ""): { match: SupplierRec | null; candidates: Candidate[] } {
    const cands: SupplierRec[] = [];
    const scores = new Map<string, number>();
    for (const n of names) {
      const q = nameTokens(n);
      for (const c of this.find(n, country)) {
        const sc = sameList(c.rec.tok, q) ? 100 : allWords(c.rec.tok, q) ? 80 : 50;
        if (!scores.has(c.rec.no)) cands.push(c.rec);
        scores.set(c.rec.no, Math.max(scores.get(c.rec.no) ?? 0, sc));
      }
    }
    if (!cands.length) return { match: null, candidates: [] };
    const list = cands.map((rec) => ({ rec, score: scores.get(rec.no)! })).sort((a, b) => b.score - a.score); // stable: keeps find() order within a score
    const top = list[0]!;
    const rivals = list.slice(1).filter((c) => c.score >= 80);
    const match = list.length === 1 || (top.score === 100 && !rivals.length) ? top.rec : null;
    return { match, candidates: list };
  }
}

/** '467470 | HIRATA CORPORATION | JP' or '467470' -> '467470'. */
export function supplierNumberIn(text: string | null | undefined): string {
  const s = String(text ?? "");
  const m = /^\s*(\d{4,10})\b/.exec(s);
  return m ? m[1]! : s.trim();
}
