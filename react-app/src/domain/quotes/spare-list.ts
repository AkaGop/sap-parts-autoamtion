/**
 * AT&S spare part list (Excel template F.HTB_ICS.MT-05E) -> one quote per supplier + currency (M4.3)
 * = Python `parse_spare_part_list`; lines that already have an AT&S SAP number are marked (parity).
 */
import type { Cell, Workbook } from "../reference-parsers";
import { checkDoc } from "./check";
import { newDoc, newLine, type QuoteDoc } from "./model";
import { deliveryToDays, num } from "./normalise";

export const SPL_SHEET = "Spare Parts List";
export const LAYOUT_SPL = "AT&S spare part list (Excel)";
const CURRENCY_SIGNS: Record<string, string> = {
  "¥": "JPY",
  "€": "EUR",
  $: "USD",
  "£": "GBP",
  JPY: "JPY",
  EUR: "EUR",
  USD: "USD",
  CNY: "CNY",
  RMB: "CNY",
  CHF: "CHF",
  TWD: "TWD",
  KRW: "KRW",
};
const TEXT_FIXES: [string, string][] = [
  ["・", " / "],
  ["（", "("],
  ["）", ")"],
  ["－", "-"],
  ["：", ":"],
  ["，", ","],
  ["　", " "],
  ["\u00a0", " "],
  ["φ", "PH"],
  ["Φ", "PH"],
  ["×", "x"],
  ["～", "-"],
  ["℃", "C"],
];
// eslint-disable-next-line no-control-regex -- the line breaks Python splitlines knows
const SPLIT_LINES = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/; // Python str.splitlines

export const isSpareList = (wb: Workbook) => SPL_SHEET in wb;

/** Python str() of a cell value. */
const pyStr = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));
export function cleanText(v: Cell | undefined): string {
  let s = pyStr(v);
  for (const [a, b] of TEXT_FIXES) s = s.split(a).join(b);
  return s.replace(/[ \t]+/g, " ").trim();
}
const isNumber = (v: Cell | undefined): v is number => typeof v === "number";

export function parseSpareList(file: string, wb: Workbook, today: Date): QuoteDoc[] {
  const rows = wb[SPL_SHEET] ?? [];
  const head = (rows[0] ?? []).map((c) =>
    pyStr(c ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase(),
  );
  const col = (names: string[], exact = false) => {
    for (const n of names)
      for (let i = 0; i < head.length; i++) if (exact ? head[i] === n : head[i]!.includes(n)) return i;
    return null;
  };
  const c: Record<string, number | null> = {
    sap: col(["sap material"]),
    desc: col(["spare part description", "description"]),
    sup: col(["spare part supplier", "supplier"]),
    sup_part: col(["supplier spare part"]),
    mfr: col(["manufacturer"], true),
    mfr_part: col(["manufacturer spare part"]),
    country: col(["country of origin"]),
    unit: col(["unit"], true),
    price: col(["price"], true),
    cur: col(["currency"]),
    lead: col(["lead time"]),
    moq: col(["moq"], true),
    no: col(["#"], true),
  };
  let docNo = "";
  let docDate = "";
  for (const r of (wb.Revision ?? []).slice(0, 40))
    for (const v of r) {
      const m = /Document Number:\s*(\S+)/.exec(pyStr(v));
      if (m) docNo = m[1]!;
      // dates come from the Excel reader as YYYY-MM-DD
      if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const ymd = v.replace(/-/g, "");
        if (ymd > docDate) docDate = ymd;
      }
    }
  const dateText = docDate ? `${docDate.slice(6, 8)}.${docDate.slice(4, 6)}.${docDate.slice(0, 4)}` : "";
  const g = (r: Cell[], k: string): Cell | undefined => {
    const i = c[k];
    return i !== null && i !== undefined && i < r.length ? r[i] : null;
  };
  const data = rows
    .slice(1)
    .filter(
      (r) =>
        r &&
        r.slice(0, 8).some((v) => v !== null && v !== undefined && v !== "") &&
        (g(r, "sup_part") || g(r, "desc")),
    );
  const descs = new Map<string, number>();
  for (const r of data)
    if (!g(r, "sap")) {
      const d = cleanText(g(r, "desc")).toLowerCase();
      descs.set(d, (descs.get(d) ?? 0) + 1);
    }
  const docs = new Map<string, QuoteDoc>();
  for (const r of data) {
    const supplier = cleanText(g(r, "sup")) || "?";
    const curRaw = cleanText(g(r, "cur"));
    const cur = CURRENCY_SIGNS[curRaw.toUpperCase()] ?? CURRENCY_SIGNS[curRaw] ?? curRaw.toUpperCase();
    const key = JSON.stringify([supplier, cur]);
    if (!docs.has(key))
      docs.set(
        key,
        newDoc(file, { supplier, layout: LAYOUT_SPL, doc_no: docNo, doc_date: dateText, currency: cur }),
      );
    const doc = docs.get(key)!;
    const ln = newLine({ item: cleanText(g(r, "no")) });
    const partLines = pyStr(g(r, "sup_part") ?? "")
      .trim()
      .split(SPLIT_LINES)
      .map((p) => p.trim())
      .filter(Boolean);
    ln.supplier_part_no = cleanText(partLines[0] ?? "");
    const mp = g(r, "mfr_part");
    ln.manufacturer_part_no = cleanText(mp ? (pyStr(mp).split(SPLIT_LINES)[0] ?? "") : "");
    const desc = cleanText(g(r, "desc"));
    ln.description = desc;
    const mfr = cleanText(g(r, "mfr"));
    ln.long_text = [
      mfr ? `Manufacturer: ${mfr}` : "",
      g(r, "country") ? `Country: ${cleanText(g(r, "country"))}` : "",
    ]
      .filter(Boolean)
      .join(" / ");
    ln.unit = cleanText(g(r, "unit")).toUpperCase();
    const price = g(r, "price");
    ln.unit_price = isNumber(price) ? price : num(price, "en");
    const moq = g(r, "moq");
    ln.moq = isNumber(moq) ? moq : num(moq, "en");
    const lead = g(r, "lead");
    ln.delivery_days = isNumber(lead) ? Math.trunc(lead) : deliveryToDays(pyStr(lead ?? ""));
    const sap = cleanText(g(r, "sap"));
    if (/^\d{6,8}$/.test(sap)) ln.customer_material_no = sap;
    if (partLines.length > 1)
      ln.notes.push(
        `several part numbers in one cell (kit?) - check: ${[...partLines.join(" / ")].slice(0, 120).join("")}`,
      );
    if (/[^\x20-\x7E]/.test(ln.supplier_part_no + desc))
      ln.notes.push("special characters - check part number / description");
    const used = descs.get(desc.toLowerCase()) ?? 0;
    if (!ln.customer_material_no && used > 1 && ln.supplier_part_no) {
      const proposal = `${desc} ${ln.supplier_part_no}`;
      if ([...proposal].length <= 40) {
        ln.description = proposal;
        ln.notes.push(
          `description made unique ('${desc}' is used ${used}x - SAP would stop identical descriptions)`,
        );
      } else ln.notes.push(`'${desc}' is used ${used}x - make the description unique`);
    }
    doc.lines.push(ln);
  }
  const out = [...docs.values()];
  for (const d of out) {
    const nSap = d.lines.filter((l) => l.customer_material_no).length;
    d.notes.push(
      `${d.lines.length} parts, ${nSap} already with SAP number, ${d.lines.length - nSap} without` +
        (docNo ? ` - document ${docNo}` : ""),
    );
    checkDoc(d, today);
  }
  return out;
}
