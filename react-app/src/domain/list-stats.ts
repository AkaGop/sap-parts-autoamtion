/**
 * Figures of all spare parts (decision 127): suppliers, costs, delivery time and stock, from the master list: the old
 * list of the people and every part created in SAP. Pure; the page and the Excel show what comes out here.
 * Cost = quantity x price (no orders are known, so it is not what was spent). Without a quantity the MOQ counts.
 */
import { alnum } from "./duplicates";
import { masterNum } from "./master-list";
import { isDeleted } from "./spare-list";

/** A part that takes longer is ordered early or kept in stock. */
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
}

export const LIST_FIELDS = [
  "sap_matnr",
  "supplier",
  "quantity",
  "moq",
  "price",
  "currency",
  "lead_time",
  "min_stock",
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
  supplier: string;
  machine: string;
  type: string;
  quantity: number | null;
  moq: number | null;
  minStock: number | null;
  /** as written in the list */
  price: number | null;
  currency: string;
  /** EUR; null = no price, or no exchange rate */
  cost: number | null;
  /** EUR of the suggested minimum stock */
  stock: number | null;
  days: number | null;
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
}

const cents = (n: number) => Math.round(n * 100) / 100;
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
const nameKey = (name: string) => alnum(name) || name.toUpperCase();

/** One name per SAP supplier number: "467354   SHIN-EI KIKO (SKK)" and the name of the supplier list are the same. */
function supplierNamer(rows: readonly MasterLike[], official: ReadonlyMap<string, string>) {
  const split = (v: unknown) => /^0*(\d{4,10})\b[\s,:-]*(.*)$/.exec(s(v));
  const written = new Map<string, string>();
  for (const r of rows) {
    const m = split(r.supplier);
    if (m?.[2] && !written.has(m[1]!)) written.set(m[1]!, m[2]);
  }
  return (v: unknown) => {
    const m = split(v);
    return m ? (official.get(m[1]!) ?? written.get(m[1]!) ?? m[1]!) : s(v);
  };
}

export function listParts(
  rows: readonly MasterLike[],
  refs: { rates: ReadonlyMap<string, number>; suppliers: ReadonlyMap<string, string> },
): ListParts {
  const nameOf = supplierNamer(rows, refs.suppliers);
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
    parts.push({
      id: r.id,
      part_id: s(r.part_id),
      matnr: s(r.sap_matnr),
      description: s(r.supplier_description),
      partNo: s(r.supplier_part_no) || s(r.mfr_part_no),
      supplier: nameOf(r.supplier),
      machine: s(r.machine_manufacturer),
      type: s(r.part_type),
      quantity: r.quantity ?? null,
      moq: r.moq ?? null,
      minStock: r.min_stock ?? null,
      price,
      currency,
      cost: times(r.quantity ?? r.moq),
      stock: times(r.min_stock),
      days: deliveryDays(r.lead_time),
      date: s(r.date),
      missing: LIST_FIELDS.filter((f) => s(r[f]) === ""),
    });
  }
  return {
    parts,
    deleted,
    noRate: [...noRate].map(([currency, count]) => ({ currency, count })),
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
  /** parts above LONG_DELIVERY_DAYS */
  late: number;
  stock: number;
  /** "all parts of this group" on the page */
  key: string;
}

export const costOf = (parts: readonly ListPart[]) => cents(parts.reduce((n, p) => n + (p.cost ?? 0), 0));
export const stockOf = (parts: readonly ListPart[]) => cents(parts.reduce((n, p) => n + (p.stock ?? 0), 0));
export const isLate = (p: ListPart) => p.days !== null && p.days > LONG_DELIVERY_DAYS;
/** The supplier sells more at once than the list asks for. */
export const isMoqAbove = (p: ListPart) => p.moq !== null && p.quantity !== null && p.moq > p.quantity;

export function averageDays(parts: readonly ListPart[]): number | null {
  const days = parts.flatMap((p) => (p.days === null ? [] : [p.days]));
  return days.length ? tenth(days.reduce((a, b) => a + b, 0) / days.length) : null;
}

type GroupBy = "supplier" | "machine" | "type";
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

/** The years parts were added in, newest first. */
export const listYears = (parts: readonly ListPart[]): number[] =>
  [...new Set(parts.filter((p) => p.date).map((p) => Number(p.date.slice(0, 4))))].sort((a, b) => b - a);

/** New parts: per month of a year, or per year. */
export function newParts(
  parts: readonly ListPart[],
  year: number | null,
): { label: string; count: number }[] {
  const n = new Map<string, number>();
  for (const p of parts) {
    if (!p.date) continue;
    const label = p.date.slice(0, year === null ? 4 : 7);
    n.set(label, (n.get(label) ?? 0) + 1);
  }
  const years = [...n.keys()].map(Number);
  const labels =
    year !== null
      ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`)
      : years.length
        ? Array.from({ length: Math.max(...years) - Math.min(...years) + 1 }, (_, i) =>
            String(Math.min(...years) + i),
          )
        : [];
  return labels.map((label) => ({ label, count: n.get(label) ?? 0 }));
}

/** Empty fields, most first. */
export const missingFields = (parts: readonly ListPart[]): { field: ListField; count: number }[] =>
  LIST_FIELDS.map((field) => ({ field, count: parts.filter((p) => p.missing.includes(field)).length }))
    .filter((m) => m.count)
    .sort((a, b) => b.count - a.count);

/** Highest costs first, the same costs by name. */
export const byCost = (a: ListPart, b: ListPart) =>
  (b.cost ?? -1) - (a.cost ?? -1) || a.description.localeCompare(b.description);
