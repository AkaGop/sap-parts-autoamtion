/** The start data of the app with the sample parts, for the automatic tests (the app itself starts empty). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { SAMPLE_PARTS } from "./sample-parts";
import { TEST_USERS } from "./test-users";

export const startData = (): SeedFile =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8")) as SeedFile;

export function sampleSeed(): SeedFile {
  const seed = startData();
  return { ...seed, entities: { ...seed.entities, users: TEST_USERS, parts: structuredClone(SAMPLE_PARTS) } };
}

/** The sample parts that are Ready for SAP in one SAP system. */
export const readyParts = (ds: DataService, system: string) =>
  ds.repo("parts").all({ status: "ready_for_sap", sap_system: system } as never);
