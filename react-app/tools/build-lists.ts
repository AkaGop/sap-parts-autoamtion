import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { listDefinitionsJson } from "../src/repositories/sharepoint/list-definitions";

const target = resolve(import.meta.dirname, "../../sharepoint/sap-lists.json");
writeFileSync(target, listDefinitionsJson());
console.log(`Written ${target}`);
