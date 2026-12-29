/**
 * The data interface every backend implements (local now, SharePoint later).
 * Screens and services only talk to this, never to a storage directly.
 */
import type { EntityName } from "../domain/schema";
import type { DataFields, NewRecord, Patch, RecordOf } from "../domain/types";

export type Where<E extends EntityName> = Partial<{ [K in keyof RecordOf<E>]: RecordOf<E>[K] }>;

export interface ListQuery<E extends EntityName> {
  /** Exact matches on fields (all must match). */
  where?: Where<E>;
  /** Case-insensitive "contains" over the given fields. */
  search?: { text: string; fields: (keyof DataFields<E> & string)[] };
  orderBy?: { field: keyof RecordOf<E> & string; dir?: "asc" | "desc" };
  offset?: number;
  /** Page size; default 100, max 5000. */
  limit?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
}

export interface Newest<T> {
  items: T[];
  /** Pass it on to get the records before these; null = there are no older ones. */
  before: string | null;
}

export interface Repository<E extends EntityName> {
  readonly entity: E;
  list(query?: ListQuery<E>): Promise<Page<RecordOf<E>>>;
  /** Every record, by id. Use for small lists and exports. */
  all(where?: Where<E>): Promise<RecordOf<E>[]>;
  /** The newest records first, step by step: for lists that only grow (logs). `before`: from the answer before. */
  newest(limit: number, before?: string | null): Promise<Newest<RecordOf<E>>>;
  get(id: string): Promise<RecordOf<E> | null>;
  create(data: NewRecord<E>): Promise<RecordOf<E>>;
  /** Fails with ConflictError when the stored version is not `expectedVersion`. */
  update(id: string, patch: Patch<E>, expectedVersion: number): Promise<RecordOf<E>>;
  /** Returns what was deleted (without the content of a file). */
  remove(id: string, expectedVersion: number): Promise<RecordOf<E>>;
  count(where?: Where<E>): Promise<number>;
  /** Many new records in one go (seed, Excel import). All are checked first; nothing is saved if one fails. */
  /** `anyOrder`: a few rows at the same time (faster on SharePoint); after an error any of them may be missing. */
  bulkCreate(data: NewRecord<E>[], options?: { anyOrder?: boolean }): Promise<number>;
}

/** What the audit log needs beyond a repository: the record before a change, without reading it a second time. */
export interface ChangingRepository<E extends EntityName> extends Repository<E> {
  change(
    id: string,
    patch: Patch<E>,
    expectedVersion: number,
  ): Promise<{ before: RecordOf<E>; row: RecordOf<E> }>;
}

export const DEFAULT_PAGE = 100;
export const MAX_PAGE = 5000;
