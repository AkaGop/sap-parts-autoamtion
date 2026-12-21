/**
 * First data on an empty SharePoint site (M7.4, decision 72): the reference data, roles, SAP profile and exchange
 * rates of the seed (made from the Python tool's Excel files) - without the demo parts and the test users. The
 * person loading it becomes the first admin, which ends the first-time setup.
 */
import { ADMIN_ROLE } from "../domain/permissions";
import type { EntityName } from "../domain/schema";
import type { NewRecord } from "../domain/types";
import type { DataService } from "../services/data-service";
import type { SeedFile } from "./seed-format";

/** Not loaded: made-up parts and test users exist only for local test mode. */
const SKIP: EntityName[] = ["parts", "users"];
/** Roles first (the admin user refers to them), users last. */
const ORDER: EntityName[] = ["roles"];
/** Lists that must be empty: start data is only for a new site; otherwise restore a backup. */
const MUST_BE_EMPTY: EntityName[] = ["roles", "users", "parts", "classes", "suppliers", "sapProfiles"];

/** What would be loaded: entity -> number of rows. */
export function startDataPlan(seed: SeedFile): Partial<Record<EntityName, number>> {
  const plan: Partial<Record<EntityName, number>> = {};
  for (const [e, rows] of Object.entries(seed.entities) as [EntityName, unknown[]][])
    if (!SKIP.includes(e) && rows?.length) plan[e] = rows.length;
  return plan;
}

/** Lists that already have rows (start data is refused then). */
export async function startDataBlockers(ds: DataService): Promise<EntityName[]> {
  const out: EntityName[] = [];
  for (const e of MUST_BE_EMPTY) if ((await ds.repo(e).count()) > 0) out.push(e);
  return out;
}

export async function loadStartData(
  ds: DataService,
  seed: SeedFile,
  admin: { name: string; email: string },
  onProgress?: (entity: EntityName) => void,
): Promise<number> {
  if (seed.format !== 1) throw new Error(`Unknown seed format ${String(seed.format)}`);
  if (!admin.email.trim()) throw new Error("Your e-mail address is not known - sign in through Power Apps");
  if (!seed.entities.roles?.some((r) => r.name === ADMIN_ROLE))
    throw new Error(`The start data has no role "${ADMIN_ROLE}"`);
  const blockers = await startDataBlockers(ds);
  if (blockers.length)
    throw new Error(
      `Start data is only for an empty site; these lists already have rows: ${blockers.join(", ")}. ` +
        "Use Restore a backup instead.",
    );
  const entities = Object.keys(startDataPlan(seed)) as EntityName[];
  entities.sort((a, b) => Number(ORDER.includes(b)) - Number(ORDER.includes(a)));
  let n = 0;
  for (const e of entities) {
    onProgress?.(e);
    const rows = seed.entities[e] as NewRecord<EntityName>[];
    await ds.repo(e).bulkCreate(rows as never);
    n += rows.length;
  }
  onProgress?.("users");
  await ds.repo("users").create({
    email: admin.email.trim(),
    name: admin.name.trim() || admin.email.trim(),
    roles: [ADMIN_ROLE],
    active: true,
  });
  await ds.log({
    entity: "settings",
    record_id: "start-data",
    action: "import",
    summary: `Start data loaded (${n} rows from ${seed.source}); ${admin.email.trim()} is the first admin`,
  });
  return n + 1;
}
