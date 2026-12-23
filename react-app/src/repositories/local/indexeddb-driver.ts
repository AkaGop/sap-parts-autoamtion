/**
 * Browser storage for local mode. IndexedDB instead of localStorage: no 5 MB limit
 * (3,400 suppliers, master list, audit log and attachments fit), and it is asynchronous.
 */
import type { Row, StorageDriver } from "./driver";

const META = "_meta";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class IndexedDbDriver implements StorageDriver {
  readonly kind = "indexeddb";
  private db: Promise<IDBDatabase>;

  constructor(
    private readonly tables: readonly string[],
    readonly dbName = "sap-parts-automation",
    factory: IDBFactory = indexedDB,
  ) {
    // Version = number of tables, so adding an entity upgrades the database automatically.
    const open = factory.open(dbName, tables.length + 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      for (const t of [...tables, META])
        if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: "id" });
    };
    this.db = req(open).then((db) => {
      // another tab opened a newer app: let it add its lists instead of blocking it
      db.onversionchange = () => db.close();
      return db;
    });
  }

  private async store(table: string, mode: IDBTransactionMode) {
    if (table !== META && !this.tables.includes(table)) throw new Error(`Unknown table ${table}`);
    return (await this.db).transaction(table, mode).objectStore(table);
  }
  async getAll(table: string) {
    return (await req((await this.store(table, "readonly")).getAll())) as Row[];
  }
  async get(table: string, id: string) {
    return ((await req((await this.store(table, "readonly")).get(id))) as Row | undefined) ?? null;
  }
  async put(table: string, row: Row) {
    await req((await this.store(table, "readwrite")).put(row));
  }
  async putMany(table: string, rows: Row[]) {
    if (table !== META && !this.tables.includes(table)) throw new Error(`Unknown table ${table}`);
    const tx = (await this.db).transaction(table, "readwrite");
    const store = tx.objectStore(table);
    for (const r of rows) store.put(r);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  async delete(table: string, id: string, check?: (row: Row | null) => void) {
    const row = await this.get(table, id);
    check?.(row);
    await req((await this.store(table, "readwrite")).delete(id));
    return row;
  }
  async clear(table?: string) {
    for (const t of table ? [table] : [...this.tables, META])
      await req((await this.store(t, "readwrite")).clear());
  }
  async resetCounters() {
    await this.clear(META);
  }
  async nextCounter(name: string) {
    // Read and write in one transaction, so two quick creates never get the same number.
    const db = await this.db;
    const tx = db.transaction(META, "readwrite");
    const store = tx.objectStore(META);
    const current = ((await req(store.get(`counter:${name}`))) as { value?: number } | undefined)?.value ?? 0;
    store.put({ id: `counter:${name}`, value: current + 1 });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return current + 1;
  }
}
