/**
 * Duplicate check (M3.6, decision 58) = Python `DuplicateChecker.check`, with SAP's F4 search help replaced by a
 * search over the app's own materials (master list + other parts). Same steps, rules, order and messages:
 *   1  manufacturer part number: exact, then with separators allowed between letter / digit runs
 *   1a not found and 8+ letters / digits: a separator allowed between every character, same letters + digits only
 *   1b not found and 4+: part number inside a longer one (6005ZZ -> 6005ZZ-C3) = similar (always a warning)
 *   1c 5+: part number written in an old description ('SPRING BUY12-55')
 *   2  description: search with the first N words (3+ letters each), then same (normalized) / similar (max. 5)
 * Modes per check: STOP / WARN / OFF (the app's settings offer WARN / OFF; STOP is kept for parity).
 */
export type DupMode = "STOP" | "WARN" | "OFF";

export interface Material {
  /** shown in the message: SAP number of a master-list row, or the part id */
  matnr: string;
  partNo: string;
  supplier: string;
  desc: string;
}
export interface DupModes {
  partNo: DupMode;
  description: DupMode;
  similarDescription: DupMode;
  /** words for the description search (Python: 2) */
  words?: number;
}
export interface DupInput {
  mfr_part_no?: string | null;
  manufacturer_no?: string | null;
  desc_en?: string | null;
}
export interface DupHit {
  matnr: string;
  mode: "STOP" | "WARN";
  text: string;
}
export interface DupResult {
  stop: string[];
  warn: string[];
  hits: DupHit[];
  /** similar descriptions not listed (over 5) */
  more: number;
}

const cp = (s: string, n: number) => [...s].slice(0, n).join("");
const lstrip0 = (s: string) => s.replace(/^0+/, "");

/**
 * Japanese, Chinese and Korean characters count like letters (decision 96): they name the version of a part, so
 * C-185-B and C-185-B\u9ed2\u53d7\u677f are two parts. The same ranges are in create_in_sap.vbs (Alnum, Chunks).
 */
const NOT_ALNUM = /[^0-9A-Z\u3005-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF66-\uFF9F]/g;
const CHUNK = /[0-9]+|[A-Za-z]+|[\u3005-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF66-\uFF9F]+/g;
export const alnum = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(NOT_ALNUM, "");
export const chunks = (part: string | null | undefined) => (part ?? "").match(CHUNK) ?? [];

export function partPatterns(part: string | null | undefined): string[] {
  const p = (part ?? "").trim();
  const ch = chunks(p);
  const pats = [p];
  if (ch.length > 1) pats.push(ch.join("*"));
  return [...new Set(pats.filter(Boolean))];
}

export function descPattern(desc: string | null | undefined, words = 2): string | null {
  const w = ((desc ?? "").match(/[0-9A-Za-zÄÖÜäöüß]{3,}/g) ?? []).slice(0, words);
  return w.length >= Math.max(1, words) ? `*${w.join("*")}*` : null;
}

/** Python `norm`: trimmed, lower case, one space, no ':' at the end. */
export const norm = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/\u00a0/g, " ")
    .trim()
    .toLowerCase()
    .replace(/:+$/, "")
    .trim()
    .replace(/\s+/g, " ");

const rxCache = new Map<string, RegExp>();
/** F4 search help: '*' = any characters, whole field, no case. */
export function f4Match(pattern: string, value: string): boolean {
  if (!value) return false;
  let rx = rxCache.get(pattern);
  if (!rx) {
    const body = [...pattern].map((c) =>
      c === "*" ? "[\\s\\S]*" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    );
    rx = new RegExp(`^(?:${body.join("")})$`, "iu");
    if (rxCache.size > 500) rxCache.clear();
    rxCache.set(pattern, rx);
  }
  return rx.test(value);
}

interface Hit {
  matnr: string;
  cells: string[];
  text: string;
}
function search(materials: readonly Material[], byPartNo: boolean, value: string): Hit[] {
  const hits: Hit[] = [];
  for (const m of materials)
    if (f4Match(value, byPartNo ? m.partNo : m.desc)) {
      const cells = byPartNo ? [m.matnr, m.partNo, m.supplier, m.desc] : [m.matnr, m.desc];
      hits.push({ matnr: m.matnr, cells, text: cells.join(" | ") });
    }
  return hits;
}

export function checkDuplicates(r: DupInput, materials: readonly Material[], modes: DupModes): DupResult {
  const res: DupResult = { stop: [], warn: [], hits: [], more: 0 };
  const supplier = lstrip0((r.manufacturer_no ?? "").trim());
  const seen = new Set<string>();
  const add = (mode: DupMode, text: string, matnr: string) => {
    if (seen.has(matnr)) return;
    seen.add(matnr);
    const m = mode === "STOP" ? "STOP" : "WARN";
    (m === "STOP" ? res.stop : res.warn).push(text);
    res.hits.push({ matnr, mode: m, text });
  };
  const part = (r.mfr_part_no ?? "").trim();
  const key = alnum(part);

  if (modes.partNo !== "OFF" && part) {
    let found = false;
    for (const pat of partPatterns(part)) {
      const hits = search(materials, true, pat);
      for (const h of hits) {
        const same = pat === part || h.cells.some((c) => alnum(c) === key) || h.cells.length === 1;
        const sameSup = !!supplier && h.cells.some((c) => lstrip0(c) === supplier);
        if (same)
          add(modes.partNo, `${h.matnr} (same Mfr Part Number${sameSup ? " + same supplier" : ""})`, h.matnr);
        else add("WARN", `${h.matnr} similar Mfr Part Number: ${cp(h.text, 80)}`, h.matnr);
      }
      if (hits.length) {
        found = true;
        break;
      }
    }
    if (!found && key.length >= 8)
      for (const h of search(materials, true, [...key].join("*")))
        if (h.cells.length === 1 || h.cells.some((c) => alnum(c) === key)) {
          add(
            modes.partNo,
            `${h.matnr} (same Mfr Part Number, written differently: ${cp(h.text, 60)})`,
            h.matnr,
          );
          found = true;
        }
    if (!found && key.length >= 4)
      for (const h of search(materials, true, `*${chunks(part).join("*")}*`))
        add("WARN", `${h.matnr} similar Mfr Part Number: ${cp(h.text, 80)}`, h.matnr);
    if (key.length >= 5)
      for (const h of search(materials, false, `*${chunks(part).join("*")}*`)) {
        const words = h.cells.filter((c) => c !== h.matnr).flatMap((c) => c.split(/[\s,;/()]+/));
        if (h.cells.length === 1 || words.some((w) => alnum(w) === key))
          add(
            modes.partNo,
            `${h.matnr} (part number ${part} in its description: ${cp(h.text, 60)})`,
            h.matnr,
          );
        else add("WARN", `${h.matnr} similar part number in description: ${cp(h.text, 60)}`, h.matnr);
      }
  }

  const desc = r.desc_en ?? "";
  if ((modes.description !== "OFF" || modes.similarDescription !== "OFF") && desc) {
    const pat = descPattern(desc, modes.words ?? 2) ?? desc;
    let similar = 0;
    for (const h of search(materials, false, pat)) {
      const text = h.cells.find((c) => c !== h.matnr && /[A-Za-z]/.test(c)) ?? "";
      if (h.cells.length === 1 && modes.description !== "OFF") {
        add(
          modes.description,
          `${h.matnr} (the only material matching '${pat}' - check it in MM03)`,
          h.matnr,
        );
        continue;
      }
      if (h.cells.some((c) => norm(c) === norm(desc))) {
        if (modes.description !== "OFF") add(modes.description, `${h.matnr} (same description)`, h.matnr);
      } else if (modes.similarDescription !== "OFF" && !seen.has(h.matnr)) {
        similar++;
        if (similar <= 5) add(modes.similarDescription, `${h.matnr} similar: ${text}`, h.matnr);
      }
    }
    if (similar > 5) {
      res.more = similar - 5;
      res.warn.push(`... and ${similar - 5} more with a similar description`);
    }
  }
  return res;
}

/**
 * Quick flag for the parts list: same part number (letters + digits) or same description (normalized) as
 * another material. Index-based, so it stays fast for thousands of parts (the full check runs in the form).
 */
export function duplicateFlags(
  items: readonly (Material & { id: string })[],
  materials: readonly Material[],
  modes: Pick<DupModes, "partNo" | "description">,
): Map<string, string[]> {
  const byKey = new Map<string, string[]>();
  const byDesc = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => {
    if (k) m.set(k, [...(m.get(k) ?? []), v]);
  };
  for (const m of materials) {
    if (modes.partNo !== "OFF") push(byKey, alnum(m.partNo), m.matnr);
    if (modes.description !== "OFF") push(byDesc, norm(m.desc), m.matnr);
  }
  const out = new Map<string, string[]>();
  for (const it of items) {
    const other = new Set(
      [...(byKey.get(alnum(it.partNo)) ?? []), ...(byDesc.get(norm(it.desc)) ?? [])].filter(
        (x) => x !== it.matnr,
      ),
    );
    if (other.size) out.set(it.id, [...other]);
  }
  return out;
}
