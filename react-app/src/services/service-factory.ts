import type { AppConfig } from "../config/app-config";
import { BACKUP_ENTITIES, ENTITY_NAMES, type EntityName } from "../domain/schema";
import { MemoryDriver, type Row, type StorageDriver } from "../repositories/local/driver";
import { IndexedDbDriver } from "../repositories/local/indexeddb-driver";
import { LocalRepository } from "../repositories/local/local-repository";
import {
  actionSource,
  connectedSite,
  PowerAppsLibraryClient,
} from "../repositories/sharepoint/library-client";
import { LibraryFiles } from "../repositories/sharepoint/library-files";
import {
  PowerAppsListClient,
  RetryingListClient,
  type ListClient,
} from "../repositories/sharepoint/list-client";
import { SharePointDriver } from "../repositories/sharepoint/sharepoint-driver";
import { createDataService, type DataService, type ServiceContext } from "./data-service";
import { makeIdGenerator } from "./ids";

/** Local backend on a driver (IndexedDB in the browser, memory in tests). */
export function createLocalDataService(driver: StorageDriver, ctx: ServiceContext): DataService {
  return createDriverDataService(`local (${driver.kind})`, driver, ctx);
}

/** SharePoint backend: the same repository on SAP_* lists (decision 71). */
export function createSharePointDataService(
  client: ListClient,
  ctx: ServiceContext,
  library: LibraryFiles | null = null,
): DataService {
  const driver = new SharePointDriver(client, {}, library);
  driver.ensureLists();
  return createDriverDataService("sharepoint", driver, ctx);
}

function createDriverDataService(backend: string, driver: StorageDriver, ctx: ServiceContext): DataService {
  const newId = makeIdGenerator(driver, ctx.now);
  const has = (table: EntityName) => driver.has?.(table) ?? true;
  return createDataService(
    backend,
    (entity) => new LocalRepository(entity, driver, { ...ctx, newId }),
    ctx,
    async (tables) => {
      // first everything of the backup, then what is not in it goes: a stop on the way never leaves empty lists
      for (const [table, rows] of Object.entries(tables))
        if (rows?.length && has(table as EntityName)) await driver.putMany(table, rows as Row[]);
      for (const table of BACKUP_ENTITIES) {
        const keep = new Set((tables[table] ?? []).map((r) => r.id));
        for (const r of await driver.getAll(table, { fresh: true }))
          if (!keep.has(r.id)) await driver.delete(table, r.id);
      }
    },
    {
      cleanUpFiles: driver.cleanUp ? () => driver.cleanUp!() : undefined,
      hasList: has,
      checkOutside: driver.checkOutside ? () => driver.checkOutside!() : undefined,
      flows: driver.flows,
      library: driver.library,
      refresh: () => driver.refresh?.(),
      wipe: async (entities, counters) => {
        for (const e of entities) if (has(e)) await driver.clear(e);
        if (counters) await driver.resetCounters();
      },
    },
  );
}

export function createAppDataService(
  config: AppConfig,
  who: Required<Pick<ServiceContext, "user" | "can">>,
): DataService {
  const ctx: ServiceContext = { now: () => new Date(), training: config.training, ...who };
  if (config.backend === "local") {
    const driver =
      typeof indexedDB === "undefined"
        ? new MemoryDriver()
        : new IndexedDbDriver(ENTITY_NAMES, config.training ? "sap-parts-training" : undefined);
    return createLocalDataService(driver, ctx);
  }
  const [source, site] = [actionSource(), connectedSite()];
  const library = source && site ? new LibraryFiles(new PowerAppsLibraryClient(source, site), site) : null;
  return createSharePointDataService(new RetryingListClient(new PowerAppsListClient()), ctx, library);
}
