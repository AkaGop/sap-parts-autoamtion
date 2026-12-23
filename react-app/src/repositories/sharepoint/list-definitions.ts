/**
 * sharepoint/sap-lists.json (M7.1, decision 71): every list with its columns as SharePoint field XML, generated
 * from the schema (`npm run lists`). The Power Automate flow in sharepoint/CREATE_LISTS.md creates the lists from
 * it; a test keeps the file up to date.
 *
 * Columns are not "Required" in SharePoint (the app checks required fields; data_json is what the app reads),
 * and choice columns accept values outside the list, so a later new status never breaks saving.
 */
import { ENTITY_NAMES, SCHEMA, type FieldDef } from "../../domain/schema";
import { columnsOf, SUPPORT_LISTS, type Column } from "./mapping";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&apos;").replace(/</g, "&lt;");

export function fieldXml(c: Column | { name: string; def: FieldDef }): string {
  const d = c.def;
  const base = `Name='${c.name}' StaticName='${c.name}' DisplayName='${c.name}'`;
  const idx = d.indexed ? " Indexed='TRUE'" : "";
  switch (d.type) {
    case "number":
      return `<Field ${base} Type='Number'${idx} />`;
    case "bool":
      return `<Field ${base} Type='Boolean'${idx}><Default>0</Default></Field>`;
    case "date":
      return `<Field ${base} Type='DateTime' Format='DateOnly'${idx} />`;
    case "datetime":
      return `<Field ${base} Type='DateTime' Format='DateTime'${idx} />`;
    case "choice":
      return (
        `<Field ${base} Type='Choice' FillInChoice='TRUE'${idx}><CHOICES>` +
        (d.choices ?? []).map((v) => `<CHOICE>${esc(v)}</CHOICE>`).join("") +
        "</CHOICES></Field>"
      );
    case "note":
    case "list":
    case "json":
      return `<Field ${base} Type='Note' NumLines='6' RichText='FALSE' UnlimitedLengthInDocumentLibrary='TRUE' />`;
    case "text":
      return `<Field ${base} Type='Text' MaxLength='255'${idx} />`;
  }
}

const DATA_JSON = fieldXml({ name: "data_json", def: { type: "note", label: "Record (JSON)" } });

export interface ListDefinition {
  title: string;
  description: string;
  fields: string[];
}

export function buildListDefinitions(): ListDefinition[] {
  return [
    ...ENTITY_NAMES.map((e) => ({
      title: SCHEMA[e].list,
      description: SCHEMA[e].description,
      fields: [...columnsOf(e).map(fieldXml), DATA_JSON],
    })),
    ...SUPPORT_LISTS.map((l) => ({
      title: l.list,
      description: l.description,
      fields: l.columns.map(fieldXml),
    })),
  ];
}

export const listDefinitionsJson = () => JSON.stringify(buildListDefinitions(), null, 1) + "\n";
