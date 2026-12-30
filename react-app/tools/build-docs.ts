import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildHowToUse } from "../src/i18n/help-doc";

const target = resolve(import.meta.dirname, "../../docs/HOW_TO_USE.md");
writeFileSync(target, buildHowToUse());
console.log(`Written ${target}`);
