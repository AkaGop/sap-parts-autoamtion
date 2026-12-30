import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildTrainingData } from "./training-data";

const target = resolve(import.meta.dirname, "../training/training-data.json");
mkdirSync(resolve(target, ".."), { recursive: true });
writeFileSync(target, `${JSON.stringify(buildTrainingData(), null, 2)}\n`);
console.log(`Written ${target}`);
