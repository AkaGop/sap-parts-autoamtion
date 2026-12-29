/**
 * Figures of all spare parts (decisions 127 and 128): suppliers, costs, delivery time and stock. All tabs of the dashboard
 * but Today count these parts: the master list (the old list of the people and every part created in P50), and the
 * test parts of C48 only when asked for. Pure; the page and the Excel show what comes out here.
 * Cost = quantity x price (no orders are known, so it is not what was spent). Without a quantity the MOQ counts.
 */
import { alnum } from "./duplicates";
import { manufacturerFromUseFor, masterNum } from "./master-list";
import { isClosed, type SavedDecision } from "./risk-decision";
import { isDeleted } from "./spare-list";

/** Parts in this SAP system are tests. */
const TEST_SYSTEM = "C48";
/** A part that takes longer is ordered early or kept in stock; the setting dashboard.longDelivery can change it. */
export const LONG_DELIVERY_DAYS = 60;

export interface MasterLike {
  id: string;
  part_id?: string | null;
  sap_matnr?: string | null;
  supplier_description?: string | null;
  supplier_part_no?: string | null;
  mfr_part_no?: string | null;
  manufacturer?: string | null;
  quantity?: number | null;
  moq?: number | null;
  price?: number | null;
  currency?: string | null;
  lead_time?: string | null;
  min_stock?: number | null;
  part_type?: string | null;
  date?: string | null;
  supplier?: string | null;
  country_origin?: string | null;
  machine_manufacturer?: string | null;
  comments?: string | null;
  sap_system?: string | null;
  /** from the part of the app, when there is one */
  use_for?: string | null;
  quote_id?: string | null;
}

/** What a created part of the app brings along when it is not in the master list. */
export interface CreatedPart {
  id: string;
  status: string;
  sap_system?: string | null;
  sap_matnr?: string | null;
  sap_created_at?: string | null;
  quote_id?: string | null;
  desc_en?: string | null;
  src_desc?: string | null;
  mfr_part_no?: string | null;
  manufacturer_name?: string | null;
  manufacturer_no?: string | null;
  src_qty?: unknown;
  moq?: unknown;
  price?: unknown;
  planned_deliv_time?: unknown;
  reorder_point?: unknown;
  part_category?: string | null;
  country_origin?: string | null;
  machine?: string | null;
  use_for?: string | null;
}

/** The master list, with the created parts that are not in it: the tests in C48, and what could not be written. */
export function withCreated(
  master: readonly MasterLike[],
  parts: readonly CreatedPart[],
  machineNames: string,
): MasterLike[] {
  const byId = new Map(parts.map((p) => [p.id, p]));
  const inList = new Set(master.flatMap((m) => (m.part_id ? [m.part_id] : [])));
  const numbers = new Set(master.flatMap((m) => (m.sap_matnr ? [m.sap_matnr] : [])));
  const rows = master.map((m): MasterLike => {
    const p = m.part_id ? byId.get(m.part_id) : undefined;
    return p ? { ...m, use_for: p.use_for, quote_id: p.quote_id } : m;
  });
  for (const p of parts) {
    if (p.status !== "created" || inList.has(p.id)) continue;
    // the numbers of the test system say nothing about the real ones
    if (p.sap_system !== TEST_SYSTEM && p.sap_matnr && numbers.has(p.sap_matnr)) continue;
    rows.push({
      id: p.id,
      part_id: p.id,
      sap_matnr: p.sap_matnr,
      supplier_description: p.src_desc || p.desc_en,
      supplier_part_no: p.mfr_part_no,
      manufacturer: p.manufacturer_name,
      quantity: masterNum(p.src_qty),
      moq: masterNum(p.moq),
      price: masterNum(p.price),
      currency: "EUR",
      lead_time: s(p.planned_deliv_time),
      min_stock: masterNum(p.reorder_point),
      part_type: /^cons/i.test(s(p.part_category)) ? "Consumable" : "Spare part",
      date: s(p.sap_created_at).slice(0, 10),
      supplier: [p.manufacturer_no, p.manufacturer_name].map(s).filter(Boolean).join(" "),
      country_origin: p.country_origin,
      machine_manufacturer: manufacturerFromUseFor(s(p.machine), s(p.use_for), machineNames),
      sap_system: p.sap_system,
      use_for: p.use_for,
      quote_id: p.quote_id,
    });
  }
  return rows;
}

/** What every part should have. A minimum stock is a choice, not missing data: isRisk. */
export const LIST_FIELDS = [
  "sap_matnr",
  "supplier",
  "quantity",
  "moq",
  "price",
  "currency",
  "lead_time",
  "part_type",
  "manufacturer",
  "machine_manufacturer",
  "country_origin",
  "date",
] as const;
export type ListField = (typeof LIST_FIELDS)[number];

export interface ListPart {
  id: string;
  part_id: string;
  matnr: string;
  description: string;
  partNo: string;
  /** the number of the manufacturer, not of the supplier */
  mfrPartNo: string;
  supplier: string;
  manufacturer: string;
  machine: string;
  /** tool lines ("Use for"), only for parts of the app */
  lines: string;
  type: string;
  /** created in C48 */
  test: boolean;
  /** its price is in a quote of the app too */
  quoted: boolean;
  quantity: number | null;
  moq: number | null;
  minStock: number | null;
  /** as written in the list */
  price: number | null;
  currency: string;
  /** EUR per piece; null = no price, or no exchange rate */
  each: number | null;
  /** EUR */
  cost: number | null;
  /** EUR of the suggested minimum stock */
  stock: number | null;
  /** EUR of the pieces the supplier sells at least but nobody asked for; null = the MOQ is not above the quantity */
  extra: number | null;
  /** EUR of one smallest order: the MOQ, or one piece */
  order: number | null;
  days: number | null;
  /** its delivery takes longer than the setting allows */
  late: boolean;
  /** what the team decided when it is a risk */
  decision: SavedDecision | null;
  /** YYYY-MM-DD */
  date: string;
  missing: ListField[];
}

export interface ListParts {
  parts: ListPart[];
  /** marked as deleted: not counted */
  deleted: number;
  /** currencies without an exchange rate, with their number of parts */
  noRate: { currency: string; count: number }[];
  /** a delivery is long above this */
  longDays: number;
}

export const cents = (n: number) => Math.round(n * 100) / 100;
const tenth = (n: number) => Math.round(n * 10) / 10;
const s = (v: unknown) => String(v ?? "").trim();

/** "21", "21 days", "6 weeks" -> days; "depending on coating" -> null. */
export function deliveryDays(v: unknown): number | null {
  const n = masterNum(v);
  if (n !== null) return n;
  const m = /^(\d+(?:[.,]\d+)?)\s*(d|days?|tage?n?|w|weeks?|wochen?)\b/i.exec(s(v));
  return m ? masterNum(m[1])! * (/^w/i.test(m[2]!) ? 7 : 1) : null;
}

/** Groups by what is written, whatever the capitals and signs: "Nikko-Materials" = "NIKKO MATERIALS". */
export const nameKey = (name: string) => alnum(name) || name.toUpperCase();

export interface ListRefs {
  /** currency -> EUR */
  rates: ReadonlyMap<string, number>;
  /** SAP supplier number (no zeros in front) -> name */
  suppliers: ReadonlyMap<string, string>;
  /** the SAP supplier number of a name, "" = not known */
  supplierNo?: (name: string) => string;
  longDays?: number;
  /** by the id of the part */
  decisions?: ReadonlyMap<string, SavedDecision>;
}

/** One name per SAP supplier number: "467354   SHIN-EI KIKO (SKK)" and the name of the supplier list are the same. */
function supplierNamer(rows: readonly MasterLike[], { suppliers: official, supplierNo }: ListRefs) {
  const split = (v: unknown) => /^0*(\d{4,10})\b[\s,:-]*(.*)$/.exec(s(v));
  const written = new Map<string, string>();
  for (const r of rows) {
    const m = split(r.supplier);
    if (m?.[2] && !written.has(m[1]!)) written.set(m[1]!, m[2]);
  }
  const names = new Map<string, string>();
  return (v: unknown) => {
    const said = s(v);
    let name = names.get(said);
    if (name === undefined) {
      const m = split(said);
      name = m
        ? (official.get(m[1]!) ?? written.get(m[1]!) ?? m[1]!)
        : (said && official.get(supplierNo?.(said) ?? "")) || said;
      names.set(said, name);
    }
    return name;
  };
}

export function listParts(rows: readonly MasterLike[], refs: ListRefs): ListParts {
  const nameOf = supplierNamer(rows, refs);
  const longDays = refs.longDays ?? LONG_DELIVERY_DAYS;
  const noRate = new Map<string, number>();
  const parts: ListPart[] = [];
  let deleted = 0;
  for (const r of rows) {
    if (isDeleted(r.comments)) {
      deleted++;
      continue;
    }
    const currency = s(r.currency).toUpperCase();
    const price = typeof r.price === "number" ? r.price : null;
    const rate = currency === "EUR" ? 1 : refs.rates.get(currency);
    if (price !== null && currency && rate === undefined)
      noRate.set(currency, (noRate.get(currency) ?? 0) + 1);
    const eur = price === null || rate === undefined ? null : price * rate;
    const times = (n: number | null | undefined) =>
      eur === null || typeof n !== "number" ? null : cents(eur * n);
    const days = deliveryDays(r.lead_time);
    parts.push({
      id: r.id,
      part_id: s(r.part_id),
      matnr: s(r.sap_matnr),
      description: s(r.supplier_description),
      partNo: s(r.supplier_part_no) || s(r.mfr_part_no),
      mfrPartNo: s(r.mfr_part_no),
      supplier: nameOf(r.supplier),
      manufacturer: s(r.manufacturer),
      machine: s(r.machine_manufacturer),
      lines: s(r.use_for),
      test: r.sap_system === TEST_SYSTEM,
      quoted: !!r.quote_id,
      type: s(r.part_type),
      quantity: r.quantity ?? null,
      moq: r.moq ?? null,
      minStock: r.min_stock ?? null,
      price,
      currency,
      each: eur === null ? null : cents(eur),
      cost: times(r.quantity ?? r.moq),
      stock: times(r.min_stock),
      extra: r.moq && r.quantity && r.moq > r.quantity ? times(r.moq - r.quantity) : null,
      order: times(r.moq || 1),
      days,
      late: days !== null && days > longDays,
      decision: refs.decisions?.get(r.id) ?? null,
      date: s(r.date),
      missing: LIST_FIELDS.filter((f) => s(r[f]) === ""),
    });
  }
  return {
    parts,
    deleted,
    noRate: [...noRate].map(([currency, count]) => ({ currency, count })),
    longDays,
  };
}

export interface ListGroup {
  name: string;
  parts: number;
  /** % of all parts */
  partsShare: number;
  cost: number;
  /** % of all costs */
  costShare: number;
  /** average days */
  days: number | null;
  /** parts with a long delivery */
  late: number;
  stock: number;
  /** "all parts of this group" on the page */
  key: string;
}

export const costOf = (parts: readonly ListPart[]) => cents(parts.reduce((n, p) => n + (p.cost ?? 0), 0));
export const stockOf = (parts: readonly ListPart[]) => cents(parts.reduce((n, p) => n + (p.stock ?? 0), 0));
export const isLate = (p: ListPart) => p.late;
export const hasMinStock = (p: ListPart) => !!p.minStock;
/** Something is on the shelf, it stops no machine, or the team did what it decided (decision 130). */
export const isCovered = (p: ListPart) => hasMinStock(p) || isClosed(p.decision);
/** A new one takes long, and nothing covers it: the machine waits. */
export const isRisk = (p: ListPart) => isLate(p) && !isCovered(p);

export function averageDays(parts: readonly ListPart[]): number | null {
  const days = parts.flatMap((p) => (p.days === null ? [] : [p.days]));
  return days.length ? tenth(days.reduce((a, b) => a + b, 0) / days.length) : null;
}

export type GroupBy = "supplier" | "manufacturer" | "machine" | "type";
export const inGroup = (p: ListPart, by: GroupBy, key: string) => nameKey(p[by]) === key;

/** Highest costs first. */
export function groupParts(parts: readonly ListPart[], by: GroupBy): ListGroup[] {
  const groups = new Map<string, ListPart[]>();
  for (const p of parts) {
    const key = nameKey(p[by]);
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  const all = costOf(parts);
  const share = (n: number, of: number) => (of ? tenth((n / of) * 100) : 0);
  return [...groups]
    .map(([key, list]) => {
      const cost = costOf(list);
      return {
        key,
        name: list[0]![by],
        parts: list.length,
        partsShare: share(list.length, parts.length),
        cost,
        costShare: share(cost, all),
        days: averageDays(list),
        late: list.filter(isLate).length,
        stock: stockOf(list),
      };
    })
    .sort((a, b) => b.cost - a.cost || b.parts - a.parts || a.name.localeCompare(b.name));
}

/** Empty fields, most first. */
export const missingFields = (parts: readonly ListPart[]): { field: ListField; count: number }[] =>
  LIST_FIELDS.map((field) => ({ field, count: parts.filter((p) => p.missing.includes(field)).length }))
    .filter((m) => m.count)
    .sort((a, b) => b.count - a.count);

/** Highest costs first, the same costs by name. */
export const byCost = (a: ListPart, b: ListPart) =>
  (b.cost ?? -1) - (a.cost ?? -1) || a.description.localeCompare(b.description);
