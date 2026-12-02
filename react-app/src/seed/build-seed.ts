import { SEED_ROLES } from "../domain/permissions";
import {
  parseCharMap,
  parseClasses,
  parseExchangeRates,
  parseGlossary,
  parseMaterialGroups,
  parseSapProfile,
  parseSupplierAliases,
  parseSuppliers,
  parseToolLines,
} from "../domain/reference-parsers";
import { readWorkbook } from "../services/excel-read";
import { DEMO_PARTS } from "./demo-parts";
import { withBuiltinTerms } from "./glossary-builtin";
import type { SeedFile } from "./seed-format";

export const SEED_SOURCES = [
  "Material_Code.xlsx",
  "Tool_lines.xlsx",
  "Supplier_Master_List.xlsx",
  "Suppliers.xlsx",
  "Glossary_EN_DE.xlsx",
  "SP_input_template.xlsx",
  "exchange_rates.txt",
] as const;

export const LOCAL_ADMIN_EMAIL = "local.admin@example.invalid";

export async function buildSeed(
  bytes: (file: string) => Uint8Array,
  text: (file: string) => string,
): Promise<SeedFile> {
  const template = await readWorkbook(bytes("SP_input_template.xlsx"));
  return {
    format: 1,
    source: `samples/reference: ${SEED_SOURCES.join(", ")}`,
    entities: {
      classes: parseClasses(await readWorkbook(bytes("Material_Code.xlsx"))),
      toolLines: parseToolLines(await readWorkbook(bytes("Tool_lines.xlsx"))).records,
      suppliers: parseSuppliers(await readWorkbook(bytes("Supplier_Master_List.xlsx"))),
      supplierAliases: parseSupplierAliases(await readWorkbook(bytes("Suppliers.xlsx"))),
      glossary: withBuiltinTerms(parseGlossary(await readWorkbook(bytes("Glossary_EN_DE.xlsx")))),
      materialGroups: parseMaterialGroups(template),
      charMap: parseCharMap(template),
      sapProfiles: [parseSapProfile(template)],
      exchangeRates: parseExchangeRates(text("exchange_rates.txt")),
      parts: DEMO_PARTS,
      roles: SEED_ROLES.map((r) => ({ name: r.name, permissions: [...r.permissions], field_groups: null })),
      users: [
        { email: LOCAL_ADMIN_EMAIL, name: "Local Admin", roles: ["Admin"], active: true },
        { email: "key.user@example.invalid", name: "Test Key User", roles: ["Key user"], active: true },
        { email: "manager@example.invalid", name: "Test Manager", roles: ["Manager"], active: true },
        { email: "requester@example.invalid", name: "Test Requester", roles: ["Requester"], active: true },
      ],
    },
  };
}
