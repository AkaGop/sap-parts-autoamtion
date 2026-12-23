import { SCHEMA, type EntityName } from "../domain/schema";
import type { StorageDriver } from "../repositories/local/driver";

/** Readable ids for entities with a prefix (SP-2026-00042), random ids for the rest. */
export function makeIdGenerator(
  driver: StorageDriver,
  now: () => Date,
  random: () => string = () => crypto.randomUUID(),
) {
  return async (entity: EntityName): Promise<string> => {
    const prefix = (SCHEMA[entity] as { idPrefix?: string }).idPrefix;
    if (!prefix) return random();
    const year = now().getFullYear();
    // Skip ids that already exist (e.g. after restoring a backup whose counters were higher).
    for (;;) {
      const n = await driver.nextCounter(`${prefix}-${year}`);
      const id = `${prefix}-${year}-${String(n).padStart(5, "0")}`;
      if (!(await driver.get(entity, id))) return id;
    }
  };
}
