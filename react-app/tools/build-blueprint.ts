import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildBlueprint } from "../src/domain/blueprint";

const target = resolve(import.meta.dirname, "../../sharepoint/SAP_LIST_BLUEPRINT.md");
writeFileSync(target, buildBlueprint());
console.log(`Written ${target}`);
