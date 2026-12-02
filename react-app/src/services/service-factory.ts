import type { AppConfig } from "../config/app-config";
import { ENTITY_NAMES } from "../domain/schema";
import { MemoryDriver, type Row, type StorageDriver } from "../repositories/local/driver";
import { IndexedDbDriver } from "../repositories/local/indexeddb-driver";
import { LocalRepository } from "../repositories/local/local-repository";
import { createDataService, type DataService, type ServiceContext } from "./data-service";
import { makeIdGenerator } from "./ids";

/** Local backend on a driver (IndexedDB in the browser, memory in tests). */
export function createLocalDataService(driver: StorageDriver, ctx: ServiceContext): DataService {
  const newId = makeIdGenerator(driver, ctx.now);
  return createDataService(
    `local (${driver.kind})`,
    (entity) => new LocalRepository(entity, driver, { ...ctx, newId }),
    ctx,
    () => driver.clear(),
    async (tables) => {
      await driver.clear();
      for (const [table, rows] of Object.entries(tables))
        if (rows?.length) await driver.putMany(table, rows as Row[]);
    },
  );
}

export function createAppDataService(config: AppConfig, user: () => string): DataService {
  const ctx: ServiceContext = { now: () => new Date(), user };
  if (config.backend === "local") {
    const driver = typeof indexedDB === "undefined" ? new MemoryDriver() : new IndexedDbDriver(ENTITY_NAMES);
    return createLocalDataService(driver, ctx);
  }
  throw new Error("The SharePoint backend comes in Phase 7 (docs/PLAN.md)");
}
