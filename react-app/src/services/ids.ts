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
    const n = await driver.nextCounter(`${prefix}-${year}`);
    return `${prefix}-${year}-${String(n).padStart(5, "0")}`;
  };
}
