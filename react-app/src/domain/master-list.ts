/**
 * Master spare part list (M5.4, decision 66): port of the Python master_list.py - `build_entry` (all values the
 * tool delivers for one created part), `manufacturer_from_use_for`, `_num` and the column layout of
 * Spare_Part_Master_List_HTB3.xlsx (DEFAULT_LAYOUT / sheet "Columns (tool)").
 */

/** header in the master list -> tool value ("" = filled by people) */
export const MASTER_LAYOUT: readonly [string, string][] = [
  ["Item no.", "item_no"],
  ["Supplier product description", "supplier_desc"],
  ["Supplier spare part number", "supplier_part_no"],
  ["Spare part manufacturer", "manufacturer"],
  ["Manufacturer spare part number", "manufacturer_part_no"],
  ["Standard designation", ""],
  ["Quantity", "quantity"],
  ["Unit", "unit"],
  ["MOQ", "moq"],
  ["Spare part price", "price"],
  ["Currency", "currency"],
  ["Lead time", "lead_time"],
  ["Suggested minimum stock", "min_stock"],
  ["Type (spare part/Consumable)", "type"],
  ["Special storage conditions", ""],
  ["AT&S SAP number", "sap_no"],
  ["SAP Master data created by", "created_by"],
  ["Date", "date"],
  ["Spare part supplier", "supplier"],
  ["Country of Origin", "country"],
  ["Machine manufacturer", "machine_manufacturer"],
  ["MNT Engineer", "mnt_engineer"],
  ["Comments", ""],
  ["Transfer SAP spare part list", ""],
];

/** What each tool value means (sheet "Columns (tool)" of the exported file). */
export const MASTER_VALUES: Record<string, string> = {
  item_no: "running number (or the formula of the row above)",
  supplier_desc: "description as quoted by the supplier (else Description EN)",
  supplier_part_no: "supplier part number (Mfr Part Number column of the parts Excel)",
  manufacturer: "manufacturer name (parts Excel 'Manufacturer name')",
  manufacturer_part_no: "manufacturer part no. from the quote, only if different from the supplier part no.",
  quantity: "quantity from the quote / spare part list",
  unit: "base unit (PCS ...)",
  moq: "MOQ",
  price: "moving price in EUR (as entered in SAP)",
  currency: "always EUR",
  lead_time: "planned delivery time (days)",
  min_stock: "reorder point",
  type: "'Spare part' (New part) or 'Consumable'",
  sap_no: "new AT&S SAP number",
  created_by: "SAP user ID of the person who ran the tool",
  date: "creation date",
  supplier: "supplier name from the supplier master list (by SAP supplier no.)",
  country: "country of origin",
  machine_manufacturer:
    "from 'Use for': HIRATA -> Hirata, TECHSENSE -> Techsense, TCM, MIRLE (Defaults: machine_manufacturer_names)",
  mnt_engineer: "'Filled by' from the To-fill file, else the Windows user",
};

export const DEFAULT_MACHINE_NAMES =
  "HIRATA MAG=Hirata;HIRATA=Hirata;TECHSENSE=Techsense;TCM=TCM;MIRLE=Mirle";

const key = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Python _num: "1.234,5" / "1,5" / "2" -> number (int when whole, else 4 decimals); null when empty or text. */
export function masterNum(v: unknown): number | null {
  let s = String(v ?? "")
    .trim()
    .replaceAll(" ", "");
  if (!s) return null;
  if (s.includes(",") && s.includes("."))
    s =
      s.lastIndexOf(",") > s.lastIndexOf(".")
        ? s.replaceAll(".", "").replace(",", ".")
        : s.replaceAll(",", "");
  else s = s.replaceAll(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) && !/^[+-]?(inf|infinity|nan)$/i.test(s)) return null;
  const f = Number(s);
  if (!Number.isFinite(f)) return null;
  return Number.isInteger(f) ? f : Math.round(f * 1e4) / 1e4;
}

/** 'HIRATA MAG' / lines 'HIRATA; DSM' -> 'Hirata'. Mapping from the setting machine_manufacturer_names. */
export function manufacturerFromUseFor(machine: string, lines: string, setting: string): string {
  const pairs: [string, string][] = [];
  for (const part of (setting || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) pairs.push([k.toUpperCase(), part.slice(i + 1).trim()]);
  }
  pairs.sort((a, b) => b[0].length - a[0].length); // stable, like Python's sort: 'HIRATA MAG' before 'HIRATA'
  const found: string[] = [];
  for (const raw of [machine || "", ...(lines || "").split(/[;,/\n]+/)]) {
    const item = raw.trim().toUpperCase();
    for (const [k, v] of pairs)
      if (item === k || item.startsWith(`${k} `)) {
        if (!found.includes(v)) found.push(v);
        break;
      }
  }
  return found.join(", ");
}

export type MasterEntry = Record<string, string | number | null>;

export interface EntryContext {
  machineNames?: string;
  /** supplier name by SAP supplier number (Python smaster.get(no)["name"]) */
  supplierName?: (no: string) => string;
  sapUser?: string;
  /** YYYY-MM-DD */
  today: string;
  system?: string;
  useFor?: string;
  version?: string;
  windowsUser?: string;
}

/** Python build_entry for a parts row (keys as in the SP_input template / partToRow). */
export function buildEntry(r: Record<string, unknown>, matnr: string, ctx: EntryContext): MasterEntry {
  const s = (k: string) => (r[k] === null || r[k] === undefined ? "" : String(r[k]));
  const supPart = s("mfr_part_no");
  const mfrPart = s("src_mfr_part");
  const cat = s("part_category").trim().toLowerCase();
  const no = s("manufacturer_no").trim();
  return {
    item_no: null,
    supplier_desc: s("src_desc") || s("desc_en"),
    supplier_part_no: supPart,
    manufacturer: s("manufacturer_name"),
    manufacturer_part_no: mfrPart && key(mfrPart) !== key(supPart) ? mfrPart : "",
    quantity: masterNum(r.src_qty),
    unit: s("base_uom"),
    moq: masterNum(r.moq),
    price: masterNum(r.price),
    currency: "EUR",
    lead_time: masterNum(r.planned_deliv_time),
    min_stock: masterNum(r.reorder_point),
    type: cat.startsWith("cons") ? "Consumable" : "Spare part",
    sap_no: String(matnr),
    created_by: ctx.sapUser ?? "",
    date: ctx.today,
    supplier: (no && ctx.supplierName?.(no)) || "",
    country: s("country_origin").toUpperCase(),
    machine_manufacturer: manufacturerFromUseFor(
      s("machine"),
      s("lines"),
      ctx.machineNames || DEFAULT_MACHINE_NAMES,
    ),
    mnt_engineer: s("mnt_engineer") || ctx.windowsUser || "",
    desc_en: s("desc_en"),
    desc_de: s("desc_de"),
    supplier_no: s("manufacturer_no"),
    material_group: s("material_group"),
    class: s("class_name"),
    use_for: ctx.useFor ?? "",
    system: ctx.system ?? "",
    tool_version: ctx.version ?? "",
    source: s("src_ref"),
  };
}

/** Tool value -> field of the SAP_MasterList list. */
export const ENTRY_FIELDS: Record<string, string> = {
  item_no: "item_no",
  supplier_desc: "supplier_description",
  supplier_part_no: "supplier_part_no",
  manufacturer: "manufacturer",
  manufacturer_part_no: "mfr_part_no",
  quantity: "quantity",
  unit: "unit",
  moq: "moq",
  price: "price",
  currency: "currency",
  lead_time: "lead_time",
  min_stock: "min_stock",
  type: "part_type",
  sap_no: "sap_matnr",
  created_by: "sap_created_by",
  date: "date",
  supplier: "supplier",
  country: "country_origin",
  machine_manufacturer: "machine_manufacturer",
  mnt_engineer: "mnt_engineer",
};

/** Columns filled by people (empty tool value) -> list field. */
export const PEOPLE_FIELDS: Record<string, string> = {
  "Standard designation": "standard_designation",
  "Special storage conditions": "storage_conditions",
  Comments: "comments",
  "Transfer SAP spare part list": "transfer_flag",
};

export function entryToRecord(e: MasterEntry): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(ENTRY_FIELDS)) {
    const v = e[k];
    out[f] = f === "lead_time" ? (v === null || v === "" ? null : String(v)) : v === "" ? null : v;
  }
  return out;
}

/** One row of the exported list in MASTER_LAYOUT order. */
export function recordToRow(rec: Record<string, unknown>): (string | number | null)[] {
  return MASTER_LAYOUT.map(([head, k]) => {
    const f = k ? ENTRY_FIELDS[k] : PEOPLE_FIELDS[head];
    const v = f ? rec[f] : null;
    if (v === null || v === undefined || v === "") return null;
    if (k === "lead_time") return masterNum(v) ?? String(v);
    return typeof v === "number" ? v : String(v);
  });
}
