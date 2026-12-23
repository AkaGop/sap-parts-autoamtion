/**
 * Builds public/seed/seed.json from the real Excel files in samples/reference (decision 35).
 * Run: npm run seed. A test checks that seed.json matches what this script would write.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { buildSeed } from "../src/seed/build-seed";

const ref = resolve(import.meta.dirname, "../../samples/reference");
const out = resolve(import.meta.dirname, "../public/seed/seed.json");
const seed = await buildSeed(
  (name) => new Uint8Array(readFileSync(resolve(ref, name))),
  (name) => readFileSync(resolve(ref, name), "utf8"),
);
mkdirSync(resolve(out, ".."), { recursive: true });
writeFileSync(out, JSON.stringify(seed, null, 1) + "\n");
for (const [k, v] of Object.entries(seed.entities)) console.log(`${k}: ${v.length}`);
