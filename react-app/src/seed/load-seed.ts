import type { EntityName } from "../domain/schema";
import type { NewRecord } from "../domain/types";
import type { DataService } from "../services/data-service";
import type { SeedFile } from "./seed-format";

export const SEEDED_KEY = "_seeded";

/** Loads the start data (reference data, roles, users) into an empty local database once. Returns what happened. */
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

export async function fetchSeed(): Promise<SeedFile> {
  const res = await fetch(new URL("seed/seed.json", document.baseURI));
  if (!res.ok) throw new Error(`Start data not found (${res.status})`);
  return (await res.json()) as SeedFile;
}
