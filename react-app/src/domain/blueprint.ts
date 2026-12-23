/** Builds sharepoint/SAP_LIST_BLUEPRINT.md from SCHEMA (run: npm run blueprint). */
import { SUPPORT_LISTS } from "../repositories/sharepoint/mapping";
import { ENTITY_NAMES, SCHEMA, SYSTEM_FIELDS, type FieldDef } from "./schema";

const SP_TYPE: Record<FieldDef["type"], string> = {
  text: "Single line of text",
  note: "Multiple lines of text (plain)",
  number: "Number",
  bool: "Yes/No",
  date: "Date only",
  datetime: "Date and time",
  choice: "Choice",
  list: "Multiple lines of text (JSON list)",
  json: "Multiple lines of text (JSON)",
};

function row(name: string, d: FieldDef) {
  const notes = [
    d.max ? `max ${d.max}` : "",
    d.choices ? `choices: ${d.choices.join(", ")}` : "",
    d.unique ? "unique" : "",
    d.file ? "file: kept in SAP_Files" : "",
    d.help ?? "",
  ].filter(Boolean);
  return `| \`${name}\` | ${d.label} | ${SP_TYPE[d.type]} | ${d.required ? "yes" : ""} | ${d.indexed ? "yes" : ""} | ${notes.join("; ")} |`;
}

export function buildBlueprint(): string {
  const out: string[] = [
    "# SharePoint list blueprint",
    "",
    "Generated from `react-app/src/domain/schema.ts` by `npm run blueprint` - do not edit by hand.",
    "A test fails when this file is out of date.",
    "",
    "## Rules for every list",
    "",
    "- **Title** and the column `app_id` hold the app ID (`id`), so SharePoint item IDs are never used by the app.",
    "- **`data_json`** (multiple lines of text) holds the complete record - this is what the app reads back. The other columns mirror it for views, filters and Power BI.",
    "- Every list also has the system columns below (who/when, `version` for parallel-edit checks).",
    "- **Indexed** columns: create a SharePoint index (needed for filters on lists that can pass 5,000 items).",
    "- Lists and JSON values are stored as text; the app reads and writes them.",
    "- **File content** (columns marked *file*) is not a column: it is kept in the list `SAP_Files` (see the end of this file).",
    "- The lists are created from `sharepoint/sap-lists.json` (generated with `npm run lists`), see `sharepoint/CREATE_LISTS.md`.",
    "",
    "### System columns (every list)",
    "",
    "| Column | Label | SharePoint type | Required | Indexed | Notes |",
    "|---|---|---|---|---|---|",
    ...Object.entries(SYSTEM_FIELDS).map(([n, d]) => row(n, d)),
    "",
    "## Lists",
    "",
    "| # | List | What | Columns |",
    "|---|---|---|---|",
    ...ENTITY_NAMES.map((e, i) => {
      const def = SCHEMA[e];
      return `| ${i + 1} | [${def.list}](#${def.list.toLowerCase()}) | ${def.description} | ${Object.keys(def.fields).length} |`;
    }),
  ];
  for (const e of ENTITY_NAMES) {
    const def = SCHEMA[e];
    out.push(
      "",
      `## ${def.list}`,
      "",
      `${def.description} App entity \`${e}\`; record name: \`${def.title}\`${"idPrefix" in def ? `; ids like \`${def.idPrefix}-2026-00001\`` : ""}.`,
      "",
      "| Column | Label | SharePoint type | Required | Indexed | Notes |",
      "|---|---|---|---|---|---|",
      ...Object.entries(def.fields as Record<string, FieldDef>).map(([n, d]) => row(n, d)),
    );
  }
  out.push("", "## Lists the storage adds", "");
  for (const l of SUPPORT_LISTS) {
    out.push(
      `### ${l.list}`,
      "",
      l.description,
      "",
      "| Column | Label | SharePoint type | Required | Indexed | Notes |",
      "|---|---|---|---|---|---|",
      ...l.columns.map((c) => row(c.name, c.def)),
      "",
    );
  }
  return out.join("\n").trimEnd() + "\n";
}
