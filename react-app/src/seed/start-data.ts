/**
 * First data on a new SharePoint site (M7.4, decision 72): the reference data, roles, SAP profile and exchange
 * rates of the seed (made from the Python tool's Excel files) - without the demo parts and the test users. The
 * person loading it becomes the first admin, which ends the first-time setup.
 * Only lists without a row are filled, so a load that stopped half way can be started again.
 */
import { ADMIN_ROLE } from "../domain/permissions";
import type { EntityName } from "../domain/schema";
import type { NewRecord } from "../domain/types";
import type { DataService } from "../services/data-service";
import type { SeedFile } from "./seed-format";

/** Not loaded: made-up parts and test users exist only for local test mode. */
const SKIP: EntityName[] = ["parts", "users"];
/** What would be loaded: entity -> number of rows. */
export function startDataPlan(seed: SeedFile): Partial<Record<EntityName, number>> {
  const plan: Partial<Record<EntityName, number>> = {};
  for (const [e, rows] of Object.entries(seed.entities) as [EntityName, unknown[]][])
    if (!SKIP.includes(e) && rows?.length) plan[e] = rows.length;
  return plan;
}

/** Lists the start data fills, `users` = the first admin. */
export const START_LISTS: readonly EntityName[] = [
  "roles",
  "sapProfiles",
  "classes",
  "toolLines",
  "materialGroups",
  "charMap",
  "exchangeRates",
  "supplierAliases",
  "glossary",
  "suppliers",
  "users",
];

/** The lists that have no row yet. */
export async function startDataMissing(ds: DataService): Promise<EntityName[]> {
  ds.refresh();
  const counts = await Promise.all(START_LISTS.map((e) => ds.repo(e).count()));
  return START_LISTS.filter((_, i) => !counts[i]);
}

/** Fills the empty lists; lists with rows stay as they are. Returns the number of new rows. */
export async function loadStartData(
  ds: DataService,
  seed: SeedFile,
  admin: { name: string; email: string },
  onProgress?: (entity: EntityName) => void,
): Promise<number> {
  if (seed.format !== 1) throw new Error(`Unknown seed format ${String(seed.format)}`);
  const missing = await startDataMissing(ds);
  const firstAdmin = missing.includes("users");
  if (firstAdmin && !admin.email.trim())
    throw new Error("Your e-mail address is not known - sign in through Power Apps");
  if (!seed.entities.roles?.some((r) => r.name === ADMIN_ROLE))
    throw new Error(`The start data has no role "${ADMIN_ROLE}"`);
  let n = 0;
  // roles first (the admin refers to them), the long supplier list last
  for (const e of missing) {
    const rows = (e === "users" ? [] : (seed.entities[e] ?? [])) as NewRecord<EntityName>[];
    if (!rows.length) continue;
    onProgress?.(e);
    await ds.repo(e).bulkCreate(rows);
    n += rows.length;
  }
  if (firstAdmin) {
    onProgress?.("users");
    await ds.repo("users").create({
      email: admin.email.trim(),
      name: admin.name.trim() || admin.email.trim(),
      roles: [ADMIN_ROLE],
      active: true,
    });
    n++;
  }
  await ds.log({
    entity: "settings",
    record_id: "start-data",
    action: "import",
    summary: `Start data loaded (${n} rows from ${seed.source})${firstAdmin ? `; ${admin.email.trim()} is the first admin` : ""}`,
  });
  return n;
}
