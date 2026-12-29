/** Raw storage under the local repository: one table per entity, plus counters. */
import type { OutsideReport } from "../../domain/outside-check";
import type { LibraryClient } from "../sharepoint/library-client";

export type Row = { id: string } & Record<string, unknown>;

export interface ReadOptions {
  /** Only these rows are needed. A driver may return more: the repository filters again. */
  where?: Record<string, unknown>;
  /** The answer decides about a write (unique values, clean-up): no long-kept copy. */
  fresh?: boolean;
}

/** How many files of quotes and attachments are where. */
export interface FilePlaces {
  library: number;
  /** still in pieces in the list SAP_Files */
  list: number;
}

export interface MoveResult {
  moved: number;
  /** names of the files that stay where they are: not complete, or somebody saved the record meanwhile */
  left: string[];
}

/** Files in a SharePoint document library (M15.3). */
export interface FileLibrary {
  /** for the trial before it is switched on */
  readonly client: LibraryClient;
  /** true = new files go to the library */
  isOn(): Promise<boolean>;
  places(): Promise<FilePlaces>;
  move(progress: (done: number, all: number) => void): Promise<MoveResult>;
  /** Address of the file of this record, or null when it is not in the library. */
  link(table: string, id: string): Promise<string | null>;
}

export interface StorageDriver {
  readonly kind: string;
  getAll(table: string, options?: ReadOptions): Promise<Row[]>;
  /** Rows in the reverse order they were added, without reading the whole table. Left out: the repository sorts. */
  newest?(
    table: string,
    limit: number,
    before: string | null,
  ): Promise<{ rows: Row[]; before: string | null }>;
  get(table: string, id: string): Promise<Row | null>;
  put(table: string, row: Row): Promise<void>;
  /** Many rows in one transaction. `added`: all of them are new, nothing stored needs to be looked up. */
  putMany(table: string, rows: Row[], options?: { added?: boolean; anyOrder?: boolean }): Promise<void>;
  /**
   * Returns the row that was there (a storage that keeps files apart: without them). `check` sees it first and
   * throws when it must not be deleted.
   */
  delete(table: string, id: string, check?: (row: Row | null) => void): Promise<Row | null>;
  clear(table?: string): Promise<void>;
  /** Readable ids start at 00001 again. */
  resetCounters(): Promise<void>;
  /** Rows changed by hand, past the app (only a storage that people can open themselves). */
  checkOutside?(): Promise<OutsideReport>;
  /** true = Power Automate flows can see the rows (the SAP robot). */
  readonly flows?: boolean;
  /** Forgets what was read before. */
  refresh?(): void;
  /** Left out: this storage has no document library. */
  readonly library?: FileLibrary;
  /** false = the storage does not have this (optional) list yet; left out: it has every list. */
  has?(table: string): boolean;
  /** Removes file content that belongs to no row (only a storage that keeps files apart from the rows). */
  cleanUp?(): Promise<number>;
  /** Returns the next value of a named counter (1, 2, 3 ...). */
  nextCounter(name: string): Promise<number>;
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

/** In-memory driver: tests, and fallback when the browser has no IndexedDB. */
export class MemoryDriver implements StorageDriver {
  readonly kind = "memory";
  private tables = new Map<string, Map<string, Row>>();
  private counters = new Map<string, number>();

  private table(name: string) {
    let t = this.tables.get(name);
    if (!t) this.tables.set(name, (t = new Map()));
    return t;
  }
  async getAll(table: string) {
    return [...this.table(table).values()].map(clone);
  }
  async get(table: string, id: string) {
    const row = this.table(table).get(id);
    return row ? clone(row) : null;
  }
  async put(table: string, row: Row) {
    this.table(table).set(row.id, clone(row));
  }
  async putMany(table: string, rows: Row[]) {
    for (const r of rows) this.table(table).set(r.id, clone(r));
  }
  async delete(table: string, id: string, check?: (row: Row | null) => void) {
    const row = this.table(table).get(id) ?? null;
    check?.(row);
    this.table(table).delete(id);
    return row;
  }
  async clear(table?: string) {
    if (table) this.tables.delete(table);
    else {
      this.tables.clear();
      this.counters.clear();
    }
  }
  async resetCounters() {
    this.counters.clear();
  }
  async nextCounter(name: string) {
    const n = (this.counters.get(name) ?? 0) + 1;
    this.counters.set(name, n);
    return n;
  }
}
