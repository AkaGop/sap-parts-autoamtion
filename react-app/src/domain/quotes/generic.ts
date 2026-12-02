/**
 * General reader for unknown layouts (M4.3) = Python `parse_generic`: document fields by labels (DE / EN), then two
 * ways to read the lines - table columns (header row + positions) and item blocks - keeping the one whose numbers
 * add up best. Every line is marked "CHECK - new supplier layout". Same rules and notes as Python (parity).
 */
import { assign, header, rows, type Col } from "./columns";
import { newDoc, newLine, type QuoteDoc, type QuoteLine } from "./model";
import {
  deliveryToDays,
  formatDmy,
  isNum,
  normDate,
  numAuto,
  parseDmy,
  pyRound,
  unitCode,
} from "./normalise";
import type { Word } from "./pdf-words";
import type { ParseInput } from "./templates";

export const GEN_STOP =
  /^(gesamtbetrag|gesamtsumme|nettobetrag|netto ?summe|summe|zwischensumme|angebotssumme|total amount|grand total|net total|total net|subtotal|sub-total|items total|offer amount|mwst|ust\.|vat|zzgl|plus vat|endbetrag|rechnungsbetrag)/i;
export const GEN_FOOTER =
  /^(tel\.?|fax|web|e-?mail|iban|swift|bic|bank|geschäftsführer|managing director|handelsregister|registered|ust-?id|vat (id|no)|steuernummer|seite \d|page \d|fortsetzung|übertrag|carried forward|continued)/i;
type KvKey = "country" | "hs" | "mfr_part" | "mfr" | "delivery" | "customer_no";
const GEN_KV: [KvKey, RegExp][] = [
  ["country", /(country of origin|ursprungsland|herkunftsland|origin|coo|made in)\s*[:.]?\s*(.+)/i],
  [
    "hs",
    /(hs[- ]?code|hs|zolltarif(?:nummer|nr\.?)?|customs tariff(?: no\.?| number)?|taric|warennummer|statistische warennummer|tariff code|commodity code)\s*[:.]?\s*([\d .]{6,14})/i,
  ],
  [
    "mfr_part",
    /(herst(?:eller)?\.?[- ]?(?:art\.?-?)?nr\.?|manufacturer(?:'s)? part(?: no\.?| number)?|mfr\.? part(?: no\.?)?|mpn|herstellerteilenummer)\s*[:.]?\s*(\S+)/i,
  ],
  ["mfr", /(hersteller|manufacturer|fabrikat|make|brand|marke)\s*[:]\s*(.+)/i],
  ["delivery", /(lieferzeit|delivery time|lead time|liefertermin|delivery)\s*[:]\s*(.+)/i],
  [
    "customer_no",
    /(ihre (?:material|art(?:ikel)?)\.?-?nr\.?|your (?:material|part|article) no\.?|customer material(?: no\.?)?|kundenmaterial(?:nummer)?|ihre sachnummer)\s*[:.]?\s*(\d{6,8})/i,
  ],
];
export const COUNTRY_NAMES: Record<string, string> = {
  japan: "JP",
  deutschland: "DE",
  germany: "DE",
  österreich: "AT",
  oesterreich: "AT",
  austria: "AT",
  china: "CN",
  taiwan: "TW",
  korea: "KR",
  südkorea: "KR",
  "south korea": "KR",
  usa: "US",
  "united states": "US",
  "vereinigte staaten": "US",
  schweiz: "CH",
  switzerland: "CH",
  italien: "IT",
  italy: "IT",
  frankreich: "FR",
  france: "FR",
  niederlande: "NL",
  netherlands: "NL",
  england: "GB",
  großbritannien: "GB",
  "united kingdom": "GB",
  uk: "GB",
  tschechien: "CZ",
  "czech republic": "CZ",
  czechia: "CZ",
  schweden: "SE",
  sweden: "SE",
  ungarn: "HU",
  hungary: "HU",
  polen: "PL",
  poland: "PL",
  spanien: "ES",
  spain: "ES",
  belgien: "BE",
  belgium: "BE",
  dänemark: "DK",
  denmark: "DK",
  singapur: "SG",
  singapore: "SG",
  malaysia: "MY",
  indien: "IN",
  india: "IN",
  israel: "IL",
  kanada: "CA",
  canada: "CA",
  mexiko: "MX",
  mexico: "MX",
  thailand: "TH",
  vietnam: "VN",
  philippinen: "PH",
  philippines: "PH",
  slowakei: "SK",
  slovakia: "SK",
  slowenien: "SI",
  slovenia: "SI",
  finnland: "FI",
  finland: "FI",
  norwegen: "NO",
  norway: "NO",
  portugal: "PT",
  irland: "IE",
  ireland: "IE",
  türkei: "TR",
  turkey: "TR",
  rumänien: "RO",
  romania: "RO",
  hongkong: "HK",
  "hong kong": "HK",
  indonesien: "ID",
  indonesia: "ID",
};

/** Python f"{x:g}" for the percentages printed in notes. */
export const pyG = (x: number) => String(Number(x.toPrecision(6)));
const f2 = (x: number) => x.toFixed(2);
const stripChars = (s: string, chars: string) => {
  let a = 0;
  let b = s.length;
  while (a < b && chars.includes(s[a]!)) a++;
  while (b > a && chars.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
};
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

// ---------------------------------------------------------------- document fields
export function docFields(doc: QuoteDoc, text: string): void {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const legal =
    /\b(GmbH|AG|KG|Ltd\.?|Limited|Inc\.?|Corp\.?|Corporation|Co\.,? ?Ltd|S\.?r\.?l\.?|S\.?A\.?|B\.?V\.?|SE|e\.K\.|OG|Kft\.?|s\.r\.o\.?|Sp\. z o\.o\.)\b/;
  for (const l of lines.slice(0, 15)) {
    const mm = legal.exec(l);
    if (mm && !l.includes("AT&S") && !l.includes("Austria Technologie")) {
      doc.supplier = l
        .slice(0, mm.index + mm[0].length)
        .split(/\s{2,}|\s[-|•]\s/)[0]!
        .trim();
      break;
    }
  }
  let m =
    /(?:angebot(?:s-?nr\.?|snummer)?|quotation(?: no\.?)?|quote(?: no\.?)?|offer(?: no\.?)?|offerte|proposal(?: no\.?)?)\s*[:#]?\s*((?=[A-Z0-9\-/]*\d)[A-Z0-9][A-Z0-9\-/.]{3,})/i.exec(
      text,
    );
  doc.doc_no = m ? m[1]! : "";
  if (!doc.doc_no) {
    m =
      /(?:doc\.?\s*no\.?|document no\.?|beleg-?nr\.?|angebots?-?nr\.?|quotation no\.?|offer no\.?)[^\n]*\n\s*([A-Z0-9][A-Z0-9\-/]{3,})/i.exec(
        text,
      );
    doc.doc_no = m ? m[1]! : "";
  }
  const d = String.raw`(\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{4}[-/]\d{2}[-/]\d{2})`;
  m =
    new RegExp(String.raw`(?:datum|date|vom|dated)\s*:?\s*` + d, "i").exec(text) ?? new RegExp(d).exec(text);
  doc.doc_date = m ? normDate(m[1]!) : "";
  m = new RegExp(
    String.raw`(?:gültig bis|valid until|valid till|validity|gültigkeit|angebot gilt bis|offer valid)\D{0,25}` +
      d,
    "i",
  ).exec(text);
  doc.valid_until = m ? normDate(m[1]!) : "";
  if (!doc.valid_until) {
    m = new RegExp(String.raw`(?:validity|gültigkeit)[^\n]*\n[^\n]*?(?:\bto\b|\bbis\b)\s*` + d, "i").exec(
      text,
    );
    if (m) doc.valid_until = normDate(m[1]!);
  }
  if (!doc.valid_until && doc.doc_date) {
    m = /(?:validity|gültigkeit|valid for|gültig)\s*:?\s*(\d{1,3})\s*(days|tage|weeks|wochen)/i.exec(text);
    const d0 = parseDmy(doc.doc_date);
    if (m && d0) {
      const n = Number(m[1]) * (/^(w|wo)/i.test(m[2]!) ? 7 : 1);
      doc.valid_until = `${formatDmy(new Date(d0.getTime() + n * 86_400_000))} (${m[0].split(":").at(-1)!.trim()})`;
    }
  }
  m = /(?:lieferzeit|delivery time|lead time|liefertermin)\s*:?\s*([^\n]{2,60})/i.exec(text);
  if (m) doc.delivery_text = m[1]!.trim();
  else if (/\b(lagernd|ab lager|ex stock|in stock|from stock|vorrätig)\b/i.test(text))
    doc.delivery_text = "in stock";
  const cur: Record<string, number> = {
    EUR: count(text, /€|\bEUR\b/g),
    USD: count(text, /\$|\bUSD\b/g),
    JPY: count(text, /¥|\bJPY\b|Japanese Yen/g),
    CHF: count(text, /\bCHF\b/g),
    GBP: count(text, /£|\bGBP\b/g),
    CNY: count(text, /\b(CNY|RMB)\b/g),
  };
  const best = Object.keys(cur).reduce((b, k) => (cur[k]! > cur[b]! ? k : b));
  doc.currency = cur[best] ? best : "EUR";
  if (!cur[best]) doc.notes.push("currency not printed - EUR assumed, check");
  const amount = String.raw`(\d{1,3}(?:[.,' ]\d{3})*(?:[.,]\d{2}))`;
  doc.items_total = null;
  for (const pat of [
    String.raw`(?:nettobetrag|netto ?summe|summe netto|net total|total net|net amount|items total|gesamtbetrag[^\n]{0,15}ohne mwst|total excl)`,
    String.raw`^(?:net|netto)\b`,
    String.raw`(?:gesamtbetrag|gesamtsumme|angebotssumme|total amount|grand total|offer amount|summe)`,
  ]) {
    const mm = new RegExp(pat + String.raw`[^\d\n]{0,40}` + amount, "im").exec(text);
    if (mm) {
      doc.items_total = numAuto(mm[1]);
      break;
    }
  }
}

function kv(ln: QuoteLine, s: string): boolean {
  for (const [key, rx] of GEN_KV) {
    const m = rx.exec(s);
    if (!m) continue;
    const val = m[2]!.trim();
    if (key === "country") {
      const code =
        COUNTRY_NAMES[stripChars(val.toLowerCase(), " .")] ??
        (/^[A-Za-z]{2}$/.test(val) ? val.toUpperCase() : "");
      if (code) ln.country = code;
      ln.notes.push(`country of origin ${val}`);
    } else if (key === "hs") ln.hs_code = val.replace(/\D/g, "");
    else if (key === "mfr_part") ln.manufacturer_part_no = val;
    else if (key === "mfr")
      ln.long_text = (ln.long_text ? `${ln.long_text} | ` : "") + `Manufacturer: ${val}`;
    else if (key === "delivery") {
      ln.delivery_days = deliveryToDays(val);
      ln.notes.push(`delivery ${val}`);
    } else ln.customer_material_no = val;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- reader 1: table columns
const CHECK_NEW = "CHECK - new supplier layout, read automatically: compare with the PDF";
const discNote = (d: number, price: number) =>
  `discount ${pyG(d)} % on this line (net ${f2(price * (1 - d / 100))} per unit)`;

export function readColumns(words: readonly (readonly Word[])[]): QuoteLine[] {
  const out: QuoteLine[] = [];
  let cols: Col[] | null = null;
  let headerTop = 0;
  let cur: QuoteLine | null = null;
  let context = "";
  let lastTop: number | null = null;
  const gapLimit = 30;
  for (const pageWords of words) {
    let started = false;
    for (const row of rows(pageWords)) {
      const h = header(row);
      if (h) {
        [cols, started, cur, lastTop] = [h, true, null, row[0]!.top];
        headerTop = row[0]!.top;
        continue;
      }
      if (started && cols && row[0]!.top - headerTop <= 14 && !row.some((w) => isNum(w.text))) continue;
      if (!cols) continue;
      if (!started) {
        if (!/^\d{1,4}$/.test(row[0]!.text)) continue;
        started = true;
      }
      const first = row
        .slice(0, 3)
        .map((w) => w.text)
        .join(" ");
      const lineText = row.map((w) => w.text).join(" ");
      if (GEN_STOP.test(first.trim()) || GEN_STOP.test(lineText.trim())) {
        cur = null;
        started = false;
        continue;
      }
      if (GEN_FOOTER.test(lineText.trim())) {
        cur = null;
        continue;
      }
      const a = assign(row, cols);
      const nums = row.filter((w) => isNum(w.text));
      const itemTok = (a.item ?? [""])[0]!;
      const hasPrice = !!(a.price?.length || a.total?.length);
      let isItem = /^\d{1,5}(\.\d{1,3})?$/.test(itemTok) && hasPrice && !!(a.part?.length || a.desc?.length);
      if (!cols.some((c) => c[0] === "item"))
        isItem = hasPrice && !!(a.part?.length || a.desc?.length) && nums.length >= 2;
      if (isItem) {
        const qtyToks = a.qty ?? [];
        const qtyTok = qtyToks.find((t) => isNum(t));
        const qty = qtyTok === undefined ? null : numAuto(qtyTok);
        const unit = qtyToks.find((t) => !isNum(t)) || (a.unit ?? []).join(" ");
        const prices = (a.price ?? []).filter(isNum).map((t) => numAuto(t));
        const totals = (a.total ?? []).filter(isNum).map((t) => numAuto(t));
        const discs = (a.disc ?? []).filter(isNum).map((t) => numAuto(t));
        let partToks = a.part ?? [];
        let desc = (a.desc ?? []).join(" ");
        if (!partToks.length && desc) {
          const firstW = desc.split(/\s+/).filter(Boolean)[0]!;
          if (/\d/.test(firstW) && firstW.length >= 4) {
            partToks = [firstW];
            desc = desc.slice(firstW.length).trim();
          }
        }
        cur = newLine({
          item: itemTok,
          supplier_part_no: partToks.join(" "),
          description: stripChars(desc.trim(), " -"),
          qty,
          unit: unitCode(unit),
          unit_price: prices.length ? prices[0]! : null,
          line_value: totals.length ? totals.at(-1)! : null,
        });
        const gross =
          totals.length > 1
            ? totals[0]!
            : cur.qty && cur.unit_price
              ? pyRound(cur.qty * cur.unit_price, 2)
              : null;
        const net = cur.line_value;
        if (gross && net !== null && gross > net + 0.01)
          cur.discount_pct = pyRound(((gross - net) / gross) * 100, 2);
        else if (discs.length && discs[0])
          cur.discount_pct =
            discs[0] <= 100 && !gross ? discs[0] : gross ? pyRound((discs[0] / gross) * 100, 2) : null;
        if (cur.discount_pct && cur.unit_price) cur.notes.push(discNote(cur.discount_pct, cur.unit_price));
        if (cur.unit_price === null && cur.line_value !== null && cur.qty)
          cur.unit_price = pyRound(cur.line_value / cur.qty, 4);
        if (context) cur.notes.push(context);
        cur.notes.push(CHECK_NEW);
        out.push(cur);
        lastTop = row[0]!.top;
        continue;
      }
      const gap = lastTop !== null ? row[0]!.top - lastTop : 999;
      if (cur && gap <= gapLimit && nums.length <= 2) {
        if (kv(cur, lineText)) {
          lastTop = row[0]!.top;
          continue;
        }
        if (gap <= 15) {
          cur.long_text = (cur.long_text ? `${cur.long_text} | ` : `${cur.description} | `) + lineText;
          lastTop = row[0]!.top;
          continue;
        }
      }
      if (!nums.length && lineText.length > 3 && lineText.length < 80) {
        context = lineText;
        cur = null;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- reader 2: item blocks
const QTY_RE =
  /^(pcs?\.?|pce|stk\.?|stück|st\.?|ea\.?|each|m|kg|set|satz|piece|pieces|paar|pair|l|rolle|roll|unit|units)$/i;
const MONEY_RE = /^-?\d{1,3}(?:[.,' ]\d{3})*[.,]\d{2,4}$|^-?\d+[.,]\d{2}$/;
const PART_RE = /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9.\-/_]{3,}$/;
const INTISH = /^\d+([.,]\d+)?$/;

interface Block {
  rows: string[][];
  context: string;
}

export function readBlocks(words: readonly (readonly Word[])[]): QuoteLine[] {
  const all: [number, Word[]][] = [];
  for (const pageWords of words) {
    const base = 10000 * all.length;
    for (const r of rows(pageWords)) all.push([r[0]!.top + base, r]);
  }
  const blocks: Block[] = [];
  let cur: Block | null = null;
  let context = "";
  let lastTop: number | null = null;
  for (const [top, row] of all) {
    const toks = row.map((w) => w.text);
    const line = toks.join(" ");
    if (GEN_STOP.test(line) || GEN_FOOTER.test(line)) {
      cur = null;
      continue;
    }
    let anchor = /^\d{1,6}(?:\.\d{1,3})?$/.test(toks[0]!) && toks.length >= 3 && !MONEY_RE.test(toks[0]!);
    if (anchor) {
      let rest = toks.slice(1);
      if (rest.length >= 2 && INTISH.test(rest[0]!) && QTY_RE.test(rest[1]!)) rest = rest.slice(2);
      if (!rest.length || !PART_RE.test(rest[0]!) || MONEY_RE.test(rest[0]!)) anchor = false;
    }
    if (anchor) {
      cur = { rows: [toks], context };
      blocks.push(cur);
      lastTop = top;
      continue;
    }
    const gap = lastTop !== null ? top - lastTop : 999;
    if (cur && gap <= 30 && cur.rows.length < 8) {
      if (toks.some((t) => MONEY_RE.test(t)) || gap <= 15 || GEN_KV.some(([, rx]) => rx.test(line))) {
        cur.rows.push(toks);
        lastTop = top;
        continue;
      }
    }
    if (!toks.some((t) => MONEY_RE.test(t)) && line.length > 3 && line.length < 80) {
      context = line;
      cur = null;
    }
  }
  return blocks.map(blockLine).filter((l): l is QuoteLine => l !== null);
}

function blockLine(b: Block): QuoteLine | null {
  const firstRow = b.rows[0]!;
  const item = firstRow[0]!;
  let rest = firstRow.slice(1);
  let qty: number | null = null;
  let unit: string | null = null;
  if (rest.length >= 2 && INTISH.test(rest[0]!) && QTY_RE.test(rest[1]!)) {
    [qty, unit, rest] = [numAuto(rest[0]), rest[1]!, rest.slice(2)];
  }
  const part = rest[0]!;
  rest = rest.slice(1);
  const desc: string[] = [];
  const money: number[] = [];
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i]!;
    if (MONEY_RE.test(t) || (INTISH.test(t) && i + 1 < rest.length && QTY_RE.test(rest[i + 1]!))) break;
    desc.push(t);
  }
  const ln = newLine({ item, supplier_part_no: part, description: stripChars(desc.join(" "), " -") });
  const tailRows = [rest.slice(desc.length), ...b.rows.slice(1)];
  const extra: string[] = [];
  tailRows.forEach((toks, idx) => {
    const line = toks.join(" ");
    if (idx > 0 && kv(ln, line)) return;
    let j = 0;
    let used = false;
    while (j < toks.length) {
      const t = toks[j]!;
      if (qty === null && INTISH.test(t) && j + 1 < toks.length && QTY_RE.test(toks[j + 1]!)) {
        [qty, unit] = [numAuto(t), toks[j + 1]!];
        j += 2;
        used = true;
        continue;
      }
      if (MONEY_RE.test(t)) {
        money.push(numAuto(t)!);
        used = true;
      }
      j++;
    }
    if (!used && idx > 0 && line.trim()) {
      if (
        toks.length === 1 &&
        !ln.manufacturer_part_no &&
        PART_RE.test(toks[0]!) &&
        /[A-Za-z]/.test(toks[0]!) &&
        toks[0] !== ln.supplier_part_no
      )
        ln.manufacturer_part_no = toks[0]!; // e.g. KQG2L12-02S under the description
      else extra.push(line);
    }
  });
  if (!money.length) return null;
  ln.qty = qty;
  ln.unit = unitCode(unit ?? "");
  const lv = money.at(-1)!;
  ln.line_value = lv;
  const q = qty || 1;
  const heads = money.slice(0, -1);
  let price: number | null | undefined = heads.find(
    (m) => Math.abs(q * m - lv) <= Math.max(0.02, 0.005 * lv),
  );
  if (price === undefined) {
    price = heads.find((m) => Math.abs((q * m) / 100 - lv) <= 0.05);
    if (price !== undefined) ln.price_per = 100;
  }
  if (price === undefined && money.length >= 2) {
    for (const m of heads) {
      const gross = q * m;
      if (
        gross > lv &&
        heads.some((d) => Math.abs(gross - lv - d) <= 0.05 || Math.abs(gross * (1 - d / 100) - lv) <= 0.05)
      ) {
        price = m;
        ln.discount_pct = pyRound(((gross - lv) / gross) * 100, 2);
        ln.notes.push(discNote(ln.discount_pct, m));
        break;
      }
    }
  }
  if (price === undefined) {
    price = money.length > 1 ? money[0]! : q ? pyRound(lv / q, 4) : null;
    ln.notes.push("CHECK: price and quantity do not add up - compare with the PDF");
  }
  ln.unit_price = price;
  if (b.context) ln.notes.push(b.context);
  if (extra.length) ln.long_text = [ln.description, ...extra].join(" | ");
  ln.notes.push(CHECK_NEW);
  return ln;
}

// ---------------------------------------------------------------- merge + score
/** The same part quoted twice -> one line, quantities added, notes kept (Python `_merge_same_parts`). */
export function mergeSameParts(lines: readonly QuoteLine[]): QuoteLine[] {
  const merged: QuoteLine[] = [];
  for (const ln of lines) {
    const same = merged.find(
      (m) =>
        m.supplier_part_no &&
        m.supplier_part_no === ln.supplier_part_no &&
        m.unit_price === ln.unit_price &&
        (m.discount_pct ?? 0) === (ln.discount_pct ?? 0),
    );
    if (!same) {
      merged.push(ln);
      continue;
    }
    same.item = `${same.item}+${ln.item}`;
    if (same.qty !== null && ln.qty !== null) same.qty += ln.qty;
    if (same.line_value !== null && ln.line_value !== null)
      same.line_value = pyRound(same.line_value + ln.line_value, 2);
    for (const n of ln.notes) if (!same.notes.includes(n)) same.notes.push(n);
    const note = `quoted more than once (pos. ${same.item}) - one SAP number, quantities added`;
    same.notes = [...same.notes.filter((n) => !n.startsWith("quoted more than once")), note];
  }
  return merged;
}

const consistent = (ln: QuoteLine) => {
  if (ln.qty === null || ln.unit_price === null || ln.line_value === null) return false;
  const calc = ((ln.qty * ln.unit_price) / (ln.price_per || 1)) * (1 - (ln.discount_pct ?? 0) / 100);
  return Math.abs(calc - ln.line_value) <= Math.max(0.02, 0.005 * ln.line_value);
};
function score(lines: readonly QuoteLine[], total: number | null): number {
  if (!lines.length) return 0;
  let sc =
    lines.filter(consistent).length * 2 + lines.filter((l) => l.supplier_part_no && l.description).length;
  const vals = lines.map((l) => l.line_value).filter((v): v is number => v !== null);
  if (total && vals.length && Math.abs(vals.reduce((a, b) => a + b, 0) - total) <= 0.05) sc += 5;
  return sc;
}

const GERMAN =
  /[äöüßÄÖÜ]|\b(und|mit|für|ohne|aus|komplett|schwenkbar|edelstahl|dichtung|lager|ring|schraube|mutter|halter|platte|welle|stück|satz|rechts|links|oben|unten)\b/i;
const ENGLISH =
  /\b(and|with|for|without|right|left|assy|assembly|bearing|screw|nut|holder|plate|shaft|seal|kit|set|cover|bracket)\b/i;

export function readGeneric(doc: QuoteDoc, { text, words }: ParseInput): void {
  doc.layout = "new layout - read by the general reader";
  docFields(doc, text);
  const results: [number, string, QuoteLine[]][] = [];
  for (const [name, fn] of [
    ["table columns", readColumns],
    ["item blocks", readBlocks],
  ] as const) {
    let lines: QuoteLine[];
    try {
      lines = fn(words);
    } catch (e) {
      doc.notes.push(`general reader (${name}) failed: ${e instanceof Error ? e.message : String(e)}`);
      lines = [];
    }
    const merged = mergeSameParts(lines);
    results.push([score(merged, doc.items_total), name, merged]);
  }
  const [, name, lines] = results.reduce((b, r) => (r[0] > b[0] ? r : b));
  doc.lines = lines;
  for (const ln of lines)
    if (GERMAN.test(ln.description) && !ENGLISH.test(ln.description)) ln.notes.push("description is German");
  if (lines.length) doc.layout = `new layout - read by the general reader (${name})`;
}

/** Fresh document for tests / callers that only need the general reader. */
export const genericDoc = (file: string, input: ParseInput) => {
  const doc = newDoc(file);
  readGeneric(doc, input);
  return doc;
};
