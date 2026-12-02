import type { EntityName } from "../domain/schema";
import type { NewRecord } from "../domain/types";
import type { DataService } from "../services/data-service";
import type { SeedFile } from "./seed-format";

export const SEEDED_KEY = "_seeded";

/** Loads the test data into an empty local database once. Returns what happened. */
export async function ensureSeeded(
  ds: DataService,
  loadSeed: () => Promise<SeedFile>,
): Promise<"seeded" | "present"> {
  const marker = await ds.repo("settings").all({ key: SEEDED_KEY });
  if (marker.length) return "present";
  const seed = await loadSeed();
  if (seed.format !== 1) throw new Error(`Unknown seed format ${String(seed.format)}`);
  for (const [entity, rows] of Object.entries(seed.entities) as [EntityName, NewRecord<EntityName>[]][])
    if (rows?.length) await ds.repo(entity).bulkCreate(rows as never);
  await ds
    .repo("settings")
    .create({ key: SEEDED_KEY, value: { at: new Date().toISOString(), source: seed.source } });
  return "seeded";
}

/** Local mode: delete everything and load the test data again. */
export async function resetTestData(ds: DataService, loadSeed: () => Promise<SeedFile>) {
  if (!ds.wipe) throw new Error("Reset is only possible in local mode");
  await ds.wipe();
  await ensureSeeded(ds, loadSeed);
}

export async function fetchSeed(): Promise<SeedFile> {
  const res = await fetch(new URL("seed/seed.json", document.baseURI));
  if (!res.ok) throw new Error(`Test data not found (${res.status})`);
  return (await res.json()) as SeedFile;
}
