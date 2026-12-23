/**
 * Export a reference list in the layout of the file it is imported from (M2.4), so the file can be
 * edited in Excel and imported again (round trip = no changes). App-only fields go into extra columns
 * the importer reads when present: Active (Y/N), a line's Kind, glossary SAP number / note,
 * " @date" for an exchange rate's valid-from (decision 49).
 */
import type { RefEntity } from "./reference-config";
import type { Cell } from "./reference-parsers";

type Data = Record<string, unknown>;

export interface SheetOut {
  name: string;
  header: string[];
  widths: number[];
  rows: Cell[][];
}
export type ExportOut =
  { kind: "xlsx"; fileName: string; sheets: SheetOut[] } | { kind: "text"; fileName: string; text: string };

const s = (v: unknown): Cell =>
  v === null || v === undefined ? null : typeof v === "number" ? v : String(v);
const yn = (v: unknown) => (v === false ? "N" : "Y");
const by =
  (...fields: string[]) =>
  (a: Data, b: Data) => {
    for (const f of fields) {
      const c = String(a[f] ?? "").localeCompare(String(b[f] ?? ""), "en", { numeric: true });
      if (c) return c;
    }
    return 0;
  };
const sheet = (name: string, cols: [string, number][], rows: Cell[][]): SheetOut => ({
  name,
  header: cols.map((c) => c[0]),
  widths: cols.map((c) => c[1]),
  rows,
});

export function buildExport(entity: RefEntity, input: Data[]): ExportOut {
  const rows = [...input];
  switch (entity) {
    case "classes":
      return {
        kind: "xlsx",
        fileName: "Material_Code.xlsx",
        sheets: [
          sheet(
            "Sheet1",
            [
              ["Keyword", 50],
              ["Language", 10],
              ["Ty.", 6],
              ["Class", 18],
              ["Active (Y/N)", 12],
            ],
            rows
              .sort(by("keyword", "class_name"))
              .map((r) => [s(r.keyword), s(r.language), s(r.class_type), s(r.class_name), yn(r.active)]),
          ),
        ],
      };
    case "toolLines": {
      const lines = rows.filter((r) => r.kind !== "group").sort(by("code"));
      const groups = rows.filter((r) => r.kind === "group").sort(by("code"));
      return {
        kind: "xlsx",
        fileName: "Tool_lines.xlsx",
        sheets: [
          sheet(
            "Lines",
            [
              ["Abbreviations", 26],
              ["Process Names", 50],
              ["Kind", 8],
              ["Active (Y/N)", 12],
            ],
            [
              ...lines.map((r) => [s(r.code), s(r.meaning), s(r.kind), yn(r.active)]),
              ...groups.map((r) => [
                `(${((r.members as string[] | null) ?? []).join(", ")})`,
                s(r.code),
                "group",
                yn(r.active),
              ]),
            ],
          ),
        ],
      };
    }
    case "suppliers":
      return {
        kind: "xlsx",
        fileName: "Supplier_Master_List.xlsx",
        sheets: [
          sheet(
            "Supplier_Master_Clean",
            [
              ["SearchTerm", 14],
              ["Country", 8],
              ["PostalCode", 12],
              ["City", 24],
              ["Supplier_Name", 40],
              ["Supplier_Number", 16],
              ["POr", 6],
              ["Active (Y/N)", 12],
            ],
            rows
              .sort(by("name", "supplier_no"))
              .map((r) => [
                s(r.search_term),
                s(r.country),
                s(r.postal_code),
                s(r.city),
                s(r.name),
                s(r.supplier_no),
                s(r.por),
              ]),
          ),
        ],
      };
    case "supplierAliases":
      return {
        kind: "xlsx",
        fileName: "Suppliers.xlsx",
        sheets: [
          sheet(
            "Suppliers",
            [
              ["Supplier (as in the quotes)", 36],
              ["SAP supplier no.", 16],
              ["Country of origin", 16],
              ["Manufacturer name", 28],
              ["Note", 36],
            ],
            rows
              .sort(by("quote_name"))
              .map((r) => [
                s(r.quote_name),
                s(r.supplier_no),
                s(r.country),
                s(r.manufacturer_name),
                s(r.note),
              ]),
          ),
        ],
      };
    case "glossary":
      return {
        kind: "xlsx",
        fileName: "Glossary_EN_DE.xlsx",
        sheets: [
          sheet(
            "Glossary",
            [
              ["English", 36],
              ["German", 36],
              ["Note", 24],
              ["SAP number", 14],
            ],
            rows
              .filter((r) => r.source !== "learned")
              .sort(by("en"))
              .map((r) => [s(r.en), s(r.de), s(r.note), s(r.sap_matnr)]),
          ),
          sheet(
            "Learned",
            [
              ["Description EN", 44],
              ["Description DE (confirmed)", 44],
              ["SAP number", 14],
              ["Note", 24],
            ],
            rows
              .filter((r) => r.source === "learned")
              .sort(by("en"))
              .map((r) => [s(r.en), s(r.de), s(r.sap_matnr), s(r.note)]),
          ),
        ],
      };
    case "materialGroups":
      return {
        kind: "xlsx",
        fileName: "Material_groups.xlsx",
        sheets: [
          sheet(
            "Material groups",
            [
              ["Material group", 16],
              ["Meaning", 36],
              ["Active (Y/N)", 12],
            ],
            rows.sort(by("code")).map((r) => [s(r.code), s(r.meaning), yn(r.active)]),
          ),
        ],
      };
    case "machineNames":
      return {
        kind: "xlsx",
        fileName: "Machine_manufacturers.xlsx",
        sheets: [
          sheet(
            "Machine manufacturers",
            [
              ["Use for", 24],
              ["Machine manufacturer", 36],
            ],
            rows.sort(by("use_for")).map((r) => [s(r.use_for), s(r.manufacturer)]),
          ),
        ],
      };
    case "charMap":
      return {
        kind: "xlsx",
        fileName: "CharMap.xlsx",
        sheets: [
          sheet(
            "CharMap",
            [
              ["Characteristic description (as shown in classification)", 50],
              ["Filled from Parts column", 50],
            ],
            rows.sort(by("characteristic")).map((r) => [s(r.characteristic), s(r.part_field)]),
          ),
        ],
      };
    case "exchangeRates":
      return {
        kind: "text",
        fileName: "exchange_rates.txt",
        text:
          [
            "# Exchange rates: 1 unit of the currency = x EUR. One line per currency: CUR=rate",
            "# Optional valid-from date: CUR=rate @YYYY-MM-DD",
            ...rows
              .sort(by("currency"))
              .map(
                (r) =>
                  `${String(r.currency)}=${String(r.rate_to_eur)}${r.valid_from ? ` @${String(r.valid_from)}` : ""}`,
              ),
          ].join("\n") + "\n",
      };
  }
}
