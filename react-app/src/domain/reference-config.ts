/**
 * Reference tables (Phase 2): which lists, which columns, search, sort, and the rules on top of the schema.
 * The screens are generic; everything list-specific is here.
 */
import type { EntityName } from "./schema";
import { CHARMAP_TARGETS } from "./sap-template";

export type RefEntity = Extract<
  EntityName,
  | "classes"
  | "toolLines"
  | "materialGroups"
  | "exchangeRates"
  | "charMap"
  | "suppliers"
  | "supplierAliases"
  | "glossary"
  | "machineNames"
>;

export interface RefTable {
  entity: RefEntity;
  icon: string;
  columns: readonly string[];
  search: readonly string[];
  sort: { field: string; dir: "asc" | "desc" };
  /** Upper-case these text fields before saving. */
  upper?: readonly string[];
  /** Extra rules: field -> message. `all` = the other rows (for cross checks). */
  check?: (
    row: Record<string, unknown>,
    all: Record<string, unknown>[],
  ) => { field: string; message: string }[];
  /** Fields picked from a fixed list in the edit dialog. */
  options?: Readonly<Record<string, readonly string[]>>;
  /** Big list: rendered with a virtual scroller (M2.2). */
  big?: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const REF_TABLES: readonly RefTable[] = [
  {
    entity: "classes",
    icon: "grid",
    columns: ["class_name", "keyword", "language", "class_type", "active"],
    search: ["class_name", "keyword"],
    sort: { field: "keyword", dir: "asc" },
    upper: ["class_name", "language"],
    check: (r) =>
      /^ECL_B_\d{8}$/.test(str(r.class_name))
        ? []
        : [{ field: "class_name", message: "Class: ECL_B_ followed by 8 digits, e.g. ECL_B_27022290" }],
  },
  {
    entity: "toolLines",
    icon: "split",
    columns: ["code", "meaning", "kind", "members", "active"],
    search: ["code", "meaning"],
    sort: { field: "code", dir: "asc" },
    check: (r, all) => {
      const out: { field: string; message: string }[] = [];
      const code = str(r.code);
      if (r.kind === "group") {
        const members = (Array.isArray(r.members) ? r.members : []) as string[];
        if (members.length < 2) out.push({ field: "members", message: "A group needs at least 2 lines" });
        const lines = new Set(all.filter((x) => x.kind !== "group").map((x) => str(x.code).toUpperCase()));
        const unknown = members.filter((m) => !lines.has(m.toUpperCase()));
        if (unknown.length) out.push({ field: "members", message: `Unknown lines: ${unknown.join(", ")}` });
        if (code.replace(/[^a-z]/gi, "").length < 4)
          out.push({
            field: "code",
            message: "A group name needs at least 4 letters (it is typed in “Use for”)",
          });
      } else {
        if (code !== code.toUpperCase())
          out.push({ field: "code", message: "Codes are upper case, e.g. DSM" });
        if (/[,;()]/.test(code))
          out.push({ field: "code", message: "A code cannot contain , ; ( ) - use a group" });
        if (Array.isArray(r.members) && r.members.length)
          out.push({ field: "members", message: "Only groups have lines" });
      }
      if (r.kind === "na" && code !== "N/A")
        out.push({ field: "code", message: "The N/A entry must have code N/A" });
      return out;
    },
  },
  {
    entity: "materialGroups",
    icon: "archive",
    columns: ["code", "meaning", "active"],
    search: ["code", "meaning"],
    sort: { field: "code", dir: "asc" },
    check: (r) =>
      /^\d{4}$/.test(str(r.code)) ? [] : [{ field: "code", message: "Code: 4 digits, e.g. 3601" }],
  },
  {
    entity: "exchangeRates",
    icon: "chart",
    columns: ["currency", "rate_to_eur", "valid_from"],
    search: ["currency"],
    sort: { field: "currency", dir: "asc" },
    upper: ["currency"],
    check: (r) => {
      const out: { field: string; message: string }[] = [];
      if (!/^[A-Z]{3}$/.test(str(r.currency).toUpperCase()))
        out.push({ field: "currency", message: "Currency: 3-letter ISO code, e.g. USD" });
      if (str(r.currency).toUpperCase() === "EUR")
        out.push({ field: "currency", message: "EUR is the base currency" });
      if (typeof r.rate_to_eur === "number" && !(r.rate_to_eur > 0))
        out.push({ field: "rate_to_eur", message: "The rate must be more than 0" });
      return out;
    },
  },
  {
    entity: "charMap",
    icon: "sliders",
    columns: ["characteristic", "part_field"],
    search: ["characteristic", "part_field"],
    sort: { field: "characteristic", dir: "asc" },
    options: { part_field: CHARMAP_TARGETS },
    check: (r) =>
      CHARMAP_TARGETS.includes(str(r.part_field))
        ? []
        : [{ field: "part_field", message: "Choose a column of the SAP template" }],
  },
  {
    entity: "suppliers",
    icon: "folder",
    columns: ["supplier_no", "name", "search_term", "country", "postal_code", "city", "por", "active"],
    search: ["supplier_no", "name", "search_term", "city"],
    sort: { field: "name", dir: "asc" },
    upper: ["country"],
    big: true,
    check: (r) => {
      const out: { field: string; message: string }[] = [];
      if (!/^\d{4,10}$/.test(str(r.supplier_no)))
        out.push({ field: "supplier_no", message: "Supplier number: digits only, e.g. 467470" });
      if (str(r.country) && !/^[A-Z]{2}$/.test(str(r.country).toUpperCase()))
        out.push({ field: "country", message: "Country: 2-letter ISO code, e.g. AT" });
      return out;
    },
  },
  {
    entity: "supplierAliases",
    icon: "edit",
    columns: ["quote_name", "supplier_no", "country", "manufacturer_name", "note"],
    search: ["quote_name", "supplier_no", "manufacturer_name"],
    sort: { field: "quote_name", dir: "asc" },
    upper: ["country"],
    check: (r) => {
      const out: { field: string; message: string }[] = [];
      if (str(r.supplier_no) && !/^\d{4,10}$/.test(str(r.supplier_no)))
        out.push({ field: "supplier_no", message: "Supplier number: digits only" });
      if (str(r.country) && !/^[A-Z]{2}$/.test(str(r.country).toUpperCase()))
        out.push({ field: "country", message: "Country: 2-letter ISO code, e.g. JP" });
      return out;
    },
  },
  {
    entity: "glossary",
    icon: "help",
    columns: ["en", "de", "source", "note", "sap_matnr"],
    search: ["en", "de", "note"],
    sort: { field: "en", dir: "asc" },
    big: true,
    check: (r, all) => {
      // learned pairs and glossary terms are two lists (Python: learned / glossary), checked separately
      const en = str(r.en).toLowerCase();
      const learned = r.source === "learned";
      return en &&
        all.filter((x) => str(x.en).toLowerCase() === en && (x.source === "learned") === learned).length > 1
        ? [{ field: "en", message: `“${str(r.en)}” is already in the glossary` }]
        : [];
    },
  },
  {
    entity: "machineNames",
    icon: "archive",
    columns: ["use_for", "manufacturer"],
    search: ["use_for", "manufacturer"],
    sort: { field: "use_for", dir: "asc" },
    upper: ["use_for"],
    // both go into one text "NAME=Manufacturer;..." for the master list (manufacturerFromUseFor)
    check: (r) => [
      ...(/[;=]/.test(str(r.use_for)) ? [{ field: "use_for", message: "No ; and no = in the name" }] : []),
      ...(str(r.manufacturer).includes(";")
        ? [{ field: "manufacturer", message: "No ; in the manufacturer" }]
        : []),
    ],
  },
];

export const refTable = (e: string) => REF_TABLES.find((t) => t.entity === e);
