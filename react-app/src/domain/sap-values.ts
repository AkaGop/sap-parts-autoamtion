/**
 * What goes into MM01 for a part (M5.1): port of the Python SparePartCreator value building - main_values,
 * valuation_values, po_text_en / po_text_de, char_values - plus the screen-by-screen copy view in MM01 order.
 * Parity test against Python (tools/python-parity/gen_sap_values.py). Decision 63.
 */
import { trimText } from "./text";
export type Row = Record<string, string | number>;
export type Defaults = Record<string, string>;

const str = trimText;
/** Python norm() */
export const pnorm = (s: unknown) =>
  str(s)
    .replace(/\u00a0/g, " ")
    .trim()
    .toLowerCase()
    .replace(/:+$/, "")
    .trim()
    .replace(/\s+/g, " ");
export const yes = (v: unknown) => ["y", "yes", "j", "ja", "x", "true", "1"].includes(pnorm(v));

/** Python to_float: "1.234,5" / "2,5" / 2.5 -> number */
export function toFloat(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = str(v).replace(/ /g, "");
  if (!s) return null;
  s = s.includes(",") && s.includes(".") ? s.replace(/\./g, "").replace(/,/g, ".") : s.replace(/,/g, ".");
  const f = Number(s);
  if (!Number.isFinite(f)) throw new Error(`could not convert string to float: '${s}'`);
  return f;
}
/** Python sap_num: number as SAP expects it, with the decimal separator of the profile ("12,4", "10"). */
export function sapNum(v: unknown, dec: string): string {
  const f = toFloat(v);
  if (f === null) return "";
  const s = Number.isInteger(f) ? String(f) : f.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  return s.replace(".", dec);
}
export const materialGroupCode = (text: unknown) => /^\s*(\d{4})/.exec(str(text))?.[1] ?? str(text);
export function partCategory(v: unknown): "new" | "consumable" | null {
  const n = pnorm(v);
  if (n.startsWith("new") || n.startsWith("neu")) return "new";
  if (n.startsWith("cons") || n.startsWith("verbr")) return "consumable";
  return null;
}
export function moqUse(d: Defaults): "PO_TEXT" | "MIN_LOT_SIZE" | "NONE" {
  const v = (d.moq_use || "NONE").trim().toUpperCase().replace(/ /g, "_");
  return v === "PO_TEXT" || v === "MIN_LOT_SIZE" ? v : "NONE";
}
export function sapToday(d: Defaults, today: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const fmt = (d.date_format || "DD.MM.YYYY").toUpperCase();
  return fmt
    .replace("DD", p(today.getDate()))
    .replace("MM", p(today.getMonth() + 1))
    .replace("YYYY", String(today.getFullYear()));
}

/** A part as the Python tool's Excel row (the "Parts" sheet of SP_input_template). */
export function partToRow(p: Record<string, unknown>): Row {
  const s = (k: string) => (p[k] === null || p[k] === undefined ? "" : (p[k] as string | number));
  const ec = (p.extra_chars ?? {}) as Record<string, unknown>;
  return {
    desc_en: s("desc_en"),
    desc_de: s("desc_de"),
    base_uom: s("base_uom"),
    material_group: s("material_group"),
    class_name: s("class_name"),
    manufacturer_name: s("manufacturer_name"),
    mfr_part_no: s("mfr_part_no"),
    manufacturer_no: s("manufacturer_no"),
    comm_code: s("comm_code"),
    country_origin: s("country_origin"),
    military: p.military ? "Y" : "",
    po_text_en: s("po_text_en"),
    po_text_de: s("po_text_de"),
    reorder_point: s("reorder_point"),
    mrp_controller_row: s("mrp_controller"),
    consignment: p.consignment ? "Y" : "",
    planned_deliv_time: s("planned_deliv_time"),
    part_category: s("part_category"),
    price: s("price"),
    purchasing_group_row: s("purchasing_group"),
    extra_chars: Object.entries(ec)
      .map(([k, v]) => `${k}=${str(v)}`)
      .join("; "),
    moq: s("moq"),
    lines: s("use_for"),
  };
}

export type SapValue = string | boolean | null;

export function mainValues(r: Row, d: Defaults, today: Date): Record<string, SapValue> {
  const dec = d.decimal_separator ?? ",";
  const isNew = partCategory(r.part_category) === "new";
  const g = (k: string) => d[k] ?? "";
  return {
    desc_en: str(r.desc_en),
    base_uom: str(r.base_uom).toUpperCase(),
    material_group: str(r.material_group),
    division: g("division"),
    xplant_status: g("xplant_status"),
    valid_from: sapToday(d, today),
    item_cat_group: g("item_cat_group"),
    purchasing_group: str(r.purchasing_group_row) || g("purchasing_group"),
    plant_status: g("plant_status"),
    batch_managed: yes(d.batch_managed),
    purch_value_key: g("purch_value_key"),
    mfr_part_no: str(r.mfr_part_no),
    manufacturer_no: str(r.manufacturer_no),
    comm_code: str(r.comm_code) || null,
    country_origin: str(r.country_origin).toUpperCase(),
    military: yes(r.military),
    mrp_type: g("mrp_type"),
    reorder_point: sapNum(r.reorder_point, dec),
    mrp_controller: str(r.mrp_controller_row) || g("mrp_controller"),
    lot_size: g("lot_size"),
    rounding_value: g("rounding_value"),
    min_lot_size: str(r.moq) && moqUse(d) === "MIN_LOT_SIZE" ? sapNum(r.moq, dec) : null,
    special_procurement: yes(r.consignment) ? g("consignment_special_proc") : "",
    prod_stor_loc: g("prod_stor_loc"),
    ep_stor_loc: g("ep_stor_loc"),
    stock_det_grp: g("stock_det_grp"),
    planned_deliv_time: sapNum(r.planned_deliv_time, dec),
    availability_check: g("availability_check"),
    hist_periods: g("hist_periods"),
    forecast_periods: g("forecast_periods"),
    profit_center: g("profit_center"),
    stock_removal: g("stock_removal"),
    stock_placement: g("stock_placement"),
    storage_section_ind: g("storage_section_ind"),
    valuation_category: g("valuation_category"),
    valuation_class: isNew ? g("val_class_new") : g("val_class_consumable"),
    price_control: g("price_control"),
    moving_price: sapNum(r.price, dec),
    do_not_cost: yes(d.do_not_cost),
    origin_group: g("origin_group"),
    material_origin: yes(d.material_origin),
  };
}

export function valuationValues(r: Row, d: Defaults, which: "NEW" | "UNV"): Record<string, SapValue> {
  const dec = d.decimal_separator ?? ",";
  const isNew = partCategory(r.part_category) === "new";
  if (which === "NEW")
    return {
      valuation_class: isNew ? (d.val_class_new ?? "") : (d.val_class_consumable ?? ""),
      price_control: d.new_price_control ?? "",
      moving_price: sapNum(r.price, dec),
    };
  return {
    valuation_class: isNew ? (d.unv_val_class_new ?? "") : (d.unv_val_class_consumable ?? ""),
    price_control: d.unv_price_control ?? "",
    // UNV is created with price control V and moving price 0 (user, 2026-12-07, decision 82). The profile key keeps
    // its old name "unv_standard_price"; filling the standard price made SAP warn "With price control V, enter a
    // moving average price".
    moving_price: sapNum(d.unv_standard_price, dec),
  };
}

/** Python str.format(**row) for the PO text templates ("{mfr_part_no}\\n{desc_en}"). */
export function fillTemplate(tpl: string, r: Row): string {
  return tpl.replace(/\\n/g, "\n").replace(/\{(\w*)\}/g, (_m, k: string) => {
    if (!(k in r)) throw new Error(`po text template is invalid: '${k}'`);
    return String(r[k]);
  });
}

export function poTextEn(r: Row, d: Defaults): string {
  let text: string;
  const own = str(r.po_text_en) ? String(r.po_text_en) : "";
  if (own) {
    const kept = own
      .split(/\r\n|\r|\n/)
      .filter((ln) => !/^\s*(Quote |Manufacturer part: )/.test(ln))
      .join("\n");
    text = kept || own;
  } else text = fillTemplate(d.po_text_en_template || "{mfr_part_no}\\n{desc_en}", r);
  if (str(r.moq) && moqUse(d) === "PO_TEXT" && !text.toUpperCase().includes("MOQ"))
    text =
      `${text}\nMOQ: ${sapNum(r.moq, d.decimal_separator ?? ",")} ${str(r.base_uom).toUpperCase()}`.trimEnd();
  return text;
}

export function poTextDe(r: Row, d: Defaults): string {
  if (str(r.po_text_de)) return String(r.po_text_de);
  if (!str(r.desc_de)) return "";
  return fillTemplate(d.po_text_de_template || "{mfr_part_no}\\n{desc_de}", r);
}

export const MACHINE_CHARS = ["Use for (de)", "Use for (en)"];
export const MATGROUP_CHAR = "Material Group";
const charKey = (s: string) => pnorm(s.replace(/\*/g, ""));
function matchChar(key: string, cands: string[]): boolean {
  const parts = key.split(" ");
  if (parts.length >= 2 && /[_\d]/.test(parts[0]!)) {
    const rest = key.slice(parts[0]!.length + 1);
    if (matchChar(parts[0]!, cands) || matchChar(rest, cands)) return true;
  }
  return cands.includes(key);
}

/** Classification characteristics: CharMap + Use for + "Extra characteristics" (Python char_values). */
export function charValues(
  r: Row,
  d: Defaults,
  charmap: readonly (readonly [string, string])[],
): { values: Record<string, string>; extra: string[]; warnings: string[] } {
  const vals: Record<string, string> = {};
  const extra = new Set<string>();
  const warnings: string[] = [];
  const map = charmap.map(([a, b]) => [a, b] as [string, string]);
  if (!map.some(([, k]) => k === "machine" || k === "lines"))
    map.push(...MACHINE_CHARS.map((c) => [c, "lines"] as [string, string]));
  const sameMg = yes(d.class_material_group ?? "N");
  if (sameMg && !map.some(([, k]) => k === "material_group")) map.push([MATGROUP_CHAR, "material_group"]);
  const useFor = str(r.lines);
  for (const [descr, col] of map) {
    if (col === "machine" || col === "lines") {
      if (useFor) vals[charKey(descr)] = useFor;
    } else if (str(r[col]))
      vals[charKey(descr)] = col === "material_group" ? materialGroupCode(r[col]) : str(r[col]);
  }
  const mgKey = charKey(MATGROUP_CHAR);
  for (const part of str(r.extra_chars).split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i);
    const v = part.slice(i + 1);
    if (matchChar(charKey(k), [mgKey])) {
      if (!sameMg) {
        if (v.trim())
          warnings.push(
            `Extra characteristic '${part.trim()}' ignored - classification 'Material Group' is left empty`,
          );
        continue;
      }
      if (str(r.material_group)) {
        if (v.trim() && v.trim() !== materialGroupCode(r.material_group))
          warnings.push(
            `Extra characteristic '${part.trim()}' ignored - classification Material Group = Basic Data 1 material group ${str(r.material_group)}`,
          );
        continue;
      }
    }
    if (k.trim() && v.trim()) {
      vals[charKey(k)] = v.trim();
      extra.add(charKey(k));
    }
  }
  return { values: vals, extra: [...extra].sort(), warnings };
}

// ---------------------------------------------------------------- copy view (MM01 screen order)
export interface CopyField {
  key: string;
  /** SAP screen label (English SAP GUI) */
  label: string;
  /** SAP technical field name, e.g. MARC-EKGRP ("" for texts / characteristics) */
  tech: string;
  /** what to type; "" = leave empty */
  value: string;
  kind: "text" | "check" | "proposed" | "multiline";
}
export interface CopyScreen {
  id: string;
  fields: CopyField[];
}

const F = (key: string, label: string, tech: string) => ({ key, label, tech });
const SCREENS: { id: string; source: "profile" | "main" | "new" | "unv"; fields: ReturnType<typeof F>[] }[] =
  [
    {
      id: "initial",
      source: "profile",
      fields: [
        F("industry_sector", "Industry sector", "RMMG1-MBRSH"),
        F("material_type", "Material type", "RMMG1-MTART"),
      ],
    },
    {
      id: "org",
      source: "profile",
      fields: [
        F("plant", "Plant", "RMMG1-WERKS"),
        F("storage_loc", "Storage Loc.", "RMMG1-LGORT"),
        F("warehouse_no", "Warehouse No.", "RMMG1-LGNUM"),
        F("storage_type", "Storage Type", "RMMG1-LGTYP"),
        F("mrp_profile", "MRP profile", "RMMG1-DISPR"),
        F("forecast_profile", "Forecast prof.", "RMMG1-PROPR"),
      ],
    },
    {
      id: "basic1",
      source: "main",
      fields: [
        F("desc_en", "Material description", "MAKT-MAKTX"),
        F("base_uom", "Base Unit of Measure", "MARA-MEINS"),
        F("material_group", "Material Group", "MARA-MATKL"),
        F("division", "Division", "MARA-SPART"),
        F("xplant_status", "X-plant matl status", "MARA-MSTAE"),
        F("valid_from", "Valid from", "MARA-MSTDE"),
        F("item_cat_group", "GenItemCatGroup", "MARA-MTPOS_MARA"),
      ],
    },
    {
      id: "purchasing",
      source: "main",
      fields: [
        F("purchasing_group", "Purchasing Group", "MARC-EKGRP"),
        F("plant_status", "Plant-sp.matl status", "MARC-MMSTA"),
        F("valid_from", "Valid from", "MARC-MMSTD"),
        F("batch_managed", "Batch management", "MARA-XCHPF"),
        F("purch_value_key", "Purchasing value key", "MARA-EKWSL"),
        F("mfr_part_no", "Mfr Part Number", "MARA-MFRPN"),
        F("manufacturer_no", "Manufact.", "MARA-MFRNR"),
      ],
    },
    {
      id: "foreignTrade",
      source: "main",
      fields: [
        F("comm_code", "Comm./imp. code no.", "MARC-STAWN"),
        F("country_origin", "Country of origin", "MARC-HERKL"),
        F("military", "Military goods", ""),
      ],
    },
    {
      id: "mrp1",
      source: "main",
      fields: [
        F("mrp_type", "MRP Type", "MARC-DISMM"),
        F("reorder_point", "Reorder Point", "MARC-MINBE"),
        F("mrp_controller", "MRP Controller", "MARC-DISPO"),
        F("lot_size", "Lot size", "MARC-DISLS"),
        F("min_lot_size", "Minimum Lot Size", "MARC-BSTMI"),
        F("rounding_value", "Rounding value", "MARC-BSTRF"),
      ],
    },
    {
      id: "mrp2",
      source: "main",
      fields: [
        F("special_procurement", "Special procurement", "MARC-SOBSL"),
        F("prod_stor_loc", "Prod. stor. location", "MARC-LGPRO"),
        F("ep_stor_loc", "Storage loc. for EP", "MARC-LGFSB"),
        F("stock_det_grp", "Stock det. grp", "MARC-EPRIO"),
        F("planned_deliv_time", "Planned Deliv. Time", "MARC-PLIFZ"),
      ],
    },
    { id: "mrp3", source: "main", fields: [F("availability_check", "Availability check", "MARC-MTVFP")] },
    {
      id: "forecast",
      source: "main",
      fields: [
        F("hist_periods", "Hist. periods", "MPOP-PERAN"),
        F("forecast_periods", "Forecast periods", "MPOP-ANZPR"),
      ],
    },
    { id: "plant2", source: "main", fields: [F("profit_center", "Profit Center", "MARC-PRCTR")] },
    {
      id: "wm1",
      source: "main",
      fields: [
        F("stock_removal", "Stock removal", "MLGN-LTKZA"),
        F("stock_placement", "Stock placement", "MLGN-LTKZE"),
        F("storage_section_ind", "Storage Section Ind.", "MLGN-LGBKZ"),
      ],
    },
    {
      id: "accounting1",
      source: "main",
      fields: [
        F("valuation_category", "Valuation Category", "MBEW-BWTTY"),
        F("valuation_class", "Valuation Class", "MBEW-BKLAS"),
        F("price_control", "Price control", "MBEW-VPRSV"),
        F("moving_price", "Moving price", "MBEW-VERPR"),
      ],
    },
    {
      id: "costing1",
      source: "main",
      fields: [
        F("do_not_cost", "Do Not Cost", "MARC-NCOST"),
        F("origin_group", "Origin Group", "MBEW-HRKFT"),
        F("material_origin", "Material origin", "MBEW-HKMAT"),
      ],
    },
    {
      id: "valNew",
      source: "new",
      fields: [
        F("val_type", "Valuation type", "RMMG1-BWTAR"),
        F("valuation_class", "Valuation Class", "MBEW-BKLAS"),
        F("price_control", "Price control", "MBEW-VPRSV"),
        F("moving_price", "Moving price", "MBEW-VERPR"),
      ],
    },
    {
      id: "valUnv",
      source: "unv",
      fields: [
        F("val_type", "Valuation type", "RMMG1-BWTAR"),
        F("valuation_class", "Valuation Class", "MBEW-BKLAS"),
        F("price_control", "Price control", "MBEW-VPRSV"),
        F("moving_price", "Moving price", "MBEW-VERPR"),
      ],
    },
  ];

function toField(f: ReturnType<typeof F>, v: SapValue | undefined): CopyField {
  if (typeof v === "boolean") return { ...f, value: v ? "X" : "", kind: "check" };
  if (v === null) return { ...f, value: "", kind: "proposed" };
  return { ...f, value: v ?? "", kind: "text" };
}

/**
 * The part screen by screen as a person types it into MM01 (main record, then valuation types NEW and UNV),
 * with the descriptions in other languages, the class + characteristics and the PO texts where MM01 asks for them.
 */
export function mm01Screens(
  r: Row,
  d: Defaults,
  charmap: readonly (readonly [string, string])[],
  today: Date,
): CopyScreen[] {
  const main = mainValues(r, d, today);
  const vals: Record<string, Record<string, SapValue>> = {
    profile: d,
    main,
    new: { ...valuationValues(r, d, "NEW"), val_type: d.new_val_type ?? "" },
    unv: { ...valuationValues(r, d, "UNV"), val_type: d.unv_val_type ?? "" },
  };
  const out: CopyScreen[] = [];
  for (const s of SCREENS) {
    out.push({ id: s.id, fields: s.fields.map((f) => toField(f, vals[s.source]?.[f.key])) });
    if (s.id === "basic1") {
      const langs = (d.extra_desc_languages ?? "KO")
        .split(";")
        .map((l) => l.trim().toUpperCase())
        .filter(Boolean);
      out.push({
        id: "descriptions",
        fields: [
          { key: "desc_DE", label: "DE", tech: "SKTEXT-MAKTX", value: str(r.desc_de), kind: "text" },
          ...langs.map((l): CopyField => ({
            key: `desc_${l}`,
            label: l,
            tech: "SKTEXT-MAKTX",
            value: str(r.desc_en),
            kind: "text",
          })),
        ],
      });
      const ch = charValues(r, d, charmap);
      out.push({
        id: "classification",
        fields: [
          { key: "class_name", label: "Class", tech: "RMCLF-CLASS", value: str(r.class_name), kind: "text" },
          ...Object.entries(ch.values).map(([k, v]): CopyField => ({
            key: `char_${k}`,
            label:
              charmap.find(([c]) => charKey(c) === k)?.[0] ??
              (k === charKey(MATGROUP_CHAR) ? MATGROUP_CHAR : k),
            tech: "",
            value: v,
            kind: "text",
          })),
        ],
      });
    }
    if (s.id === "foreignTrade")
      out.push({
        id: "poText",
        fields: [
          { key: "po_en", label: "EN", tech: "", value: poTextEn(r, d), kind: "multiline" },
          {
            key: "po_de",
            label: d.de_language_name || "DE",
            tech: "",
            value: poTextDe(r, d) || poTextEn(r, d),
            kind: "multiline",
          },
        ],
      });
  }
  return out;
}

/** CharMap rows of the app (characteristic -> template header) -> [characteristic, row key] like Python. */
export function charmapPairs(
  rows: readonly { characteristic: string; part_field: string }[],
  columns: readonly { key: string; header: string }[],
): [string, string][] {
  const stem = (h: string) => pnorm(h.split(", e.g.")[0]);
  const out: [string, string][] = [];
  for (const r of rows) {
    const col =
      columns.find((c) => pnorm(c.header) === pnorm(r.part_field)) ??
      columns.find((c) => stem(c.header) === stem(r.part_field));
    if (col) out.push([r.characteristic, col.key]);
  }
  return out;
}
