/**
 * "Use for" (tool lines) - port of the Python tool's ToolLines / expand_lines (Spare_Part_Creator.py).
 * 'dsm; Manual Basket Loader, ecp' -> ['DSM', 'ECP', 'ELP', 'ENY']: groups expanded, n/a -> N/A, duplicates
 * removed, sorted A-Z so the same set always gives the same SAP text.
 *
 * One deliberate difference (decision 44): a group whose name contains a separator, e.g. "Buffer (DFX,UBY)",
 * is recognised as the group. Python splits it at the comma first and returns "(DFX", "BUFFER", "UBY)".
 */

export const USE_FOR_NA = "N/A";

export interface ToolLineRow {
  code: string;
  meaning?: string | null;
  kind: string;
  members?: string[] | null;
  active?: boolean;
}

export interface ToolLines {
  /** code (upper case) -> meaning */
  lines: Map<string, string>;
  /** normalised alias -> group */
  groups: Map<string, { name: string; codes: string[] }>;
}

/** Python norm(): trim, lower case, no trailing colon, single spaces, nbsp -> space. */
export function norm(s: unknown): string {
  const t = (s === null || s === undefined ? "" : String(s))
    .replace(/\u00a0/g, " ")
    .trim()
    .toLowerCase();
  return t.replace(/:+$/, "").trim().replace(/\s+/g, " ");
}

const isNa = (item: string) => item.toUpperCase().replace(/[\s./]/g, "") === "NA";

/** Build the lookup from the tool line list. Inactive rows are left out; groups only with known codes. */
export function buildToolLines(rows: ToolLineRow[]): ToolLines {
  const lines = new Map<string, string>();
  const groups = new Map<string, { name: string; codes: string[] }>();
  const active = rows.filter((r) => r.active !== false);
  for (const r of active)
    if (r.kind !== "group") {
      const code = r.code.trim().toUpperCase().replace(/\s+/g, " ");
      if (code && !lines.has(code)) lines.set(code, r.meaning ?? "");
    }
  const groupRows = active
    .filter((r) => r.kind === "group" && (r.members?.length ?? 0) >= 2)
    .sort((a, b) => a.code.localeCompare(b.code));
  for (const g of groupRows) {
    const codes = (g.members ?? []).map((c) => c.trim().toUpperCase());
    if (!codes.every((c) => lines.has(c))) continue; // Python: groups only with known codes
    for (const alias of new Set([g.code, g.code.split("/")[0] ?? ""])) {
      const al = norm(alias);
      if (al.length >= 4 && !groups.has(al)) groups.set(al, { name: g.code, codes });
    }
  }
  if (lines.size && !lines.has(USE_FOR_NA)) lines.set(USE_FOR_NA, "nothing fits (typed on purpose)");
  return { lines, groups };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Expand a typed "Use for" text into the sorted list of codes / names. */
export function expandLines(text: string, allowed?: ToolLines | null): string[] {
  const groups = allowed?.groups ?? new Map<string, { name: string; codes: string[] }>();
  const keys = allowed ? [...allowed.lines.keys()] : [];
  const multi = keys.filter((k) => k.includes(" ")).sort((a, b) => b.split(" ").length - a.split(" ").length);

  // Decision 44: protect group names that contain a separator before splitting.
  let src = text ?? "";
  const tokens = new Map<string, string[]>();
  for (const g of new Set([...groups.values()].filter((x) => /[;,\n]/.test(x.name)))) {
    const pattern = escapeRe(g.name)
      .replace(/\s+/g, "\\s+")
      .replace(/\s*([;,])\s*/g, "\\s*$1\\s*");
    const re = new RegExp(pattern, "gi");
    if (re.test(src)) {
      const tok = `\u0000G${tokens.size}\u0000`;
      tokens.set(tok, g.codes);
      src = src.replace(re, tok);
    }
  }

  const out: string[] = [];
  for (const raw of src.split(/[;,\n]+/)) {
    const seg = raw.trim();
    if (!seg) continue;
    let parts: string[];
    const g = tokens.get(seg) ?? groups.get(norm(seg))?.codes;
    if (g) parts = [...g];
    else if (isNa(seg)) parts = [USE_FOR_NA];
    else if (allowed && allowed.lines.has(seg.toUpperCase())) parts = [seg.toUpperCase()];
    else {
      const words = seg.toUpperCase().split(/\s+/);
      parts = [];
      for (let i = 0; i < words.length;) {
        const hit = multi.find((m) => {
          const mw = m.split(" ");
          return mw.every((w, j) => words[i + j] === w);
        });
        if (hit) {
          parts.push(hit);
          i += hit.split(" ").length;
          continue;
        }
        const w = words[i]!;
        if (isNa(w)) parts.push(USE_FOR_NA);
        else parts.push(...w.split("/").filter(Boolean));
        i++;
      }
    }
    for (const p of parts) {
      const v = p.trim().toUpperCase();
      if (v && !out.includes(v)) out.push(v);
    }
  }
  // Python sorted(): code point order.
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** "DSM, ECP, FET" - the text that goes into SAP "Use for (de)/(en)". */
export const useForText = (text: string, allowed?: ToolLines | null) => expandLines(text, allowed).join(", ");

/** Entries not in the allowed list (for the check "unknown line"). N/A must stand alone. */
export function useForProblems(codes: string[], allowed: ToolLines | null): string[] {
  const out: string[] = [];
  if (allowed) {
    const unknown = codes.filter((c) => !allowed.lines.has(c));
    if (unknown.length) out.push(`Not in the tool line list: ${unknown.join(", ")}`);
  }
  if (codes.includes(USE_FOR_NA) && codes.length > 1) out.push("N/A must be the only entry");
  return out;
}
