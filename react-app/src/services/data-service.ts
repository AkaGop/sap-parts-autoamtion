/**
 * The app's single entry to data: one repository per entity, every change written to the audit log.
 * Backends (local now, SharePoint later) only provide plain repositories; auditing lives here once.
 */
import { ENTITY_NAMES, SCHEMA, SYSTEM_FIELDS, type EntityName, type FieldDef } from "../domain/schema";
import type { OutsideReport } from "../domain/outside-check";
import type { FileLibrary } from "../repositories/local/driver";
import type { AuditEntry, NewRecord, Patch, RecordOf } from "../domain/types";
import type { Permission } from "../domain/permissions";
import { RESTORE_RIGHTS, WRITE_RIGHTS } from "../domain/write-rights";
import { ValidationError } from "../repositories/errors";
import type { ChangingRepository, ListQuery, Repository, Where } from "../repositories/repository";

export type AuditAction = AuditEntry["action"];
export type Changes = Record<string, [unknown, unknown]>;

export interface DataService {
  readonly backend: string;
  /** The rights of the person using the app; every write is checked with them (WRITE_RIGHTS). */
  can(p: Permission): boolean;
  repo<E extends EntityName>(entity: E): Repository<E>;
  /** Local mode only: replace every table with these rows as they are (ids, versions kept) - backup restore. */
  replaceAll?: (tables: Partial<Record<EntityName, Record<string, unknown>[]>>) => Promise<void>;
  /** false = an optional list that is not made in SharePoint yet. */
  hasList(entity: EntityName): boolean;
  /** Keeps an error for support (Settings > Error log). Never fails: without the list, or offline, it waits. */
  keepError(entry: NewRecord<"errors">): Promise<void>;
  /** SharePoint only: rows that were changed by hand in the lists, past the app. */
  checkOutside?: () => Promise<OutsideReport>;
  /** true = Power Automate flows can see the runs, so the SAP robot can work (SharePoint only). */
  readonly flows: boolean;
  /** true = the training app: nothing may reach SAP (M15.4). */
  readonly training: boolean;
  /** The next read of every list comes from the storage, not from what was read seconds ago. */
  refresh(): void;
  /**
   * Start fresh only (start-fresh-service.ts): empties these lists without a word in the audit log, which may be one
   * of them; `counters` = readable ids start again.
   */
  wipe?: (entities: readonly EntityName[], counters: boolean) => Promise<void>;
  /** File content that belongs to no row any more is removed (SharePoint only). */
  cleanUpFiles?: () => Promise<number>;
  /** Files of quotes and attachments in a SharePoint library; left out: not connected, or local mode. */
  readonly library?: FileLibrary;
  /** Extra audit entries written by services (status changes, imports, exports). */
  log(entry: {
    entity: EntityName;
    record_id: string;
    action: AuditAction;
    summary: string;
    changes?: Changes;
  }): Promise<void>;
}

/** What a storage can do beyond records. */
type StorageExtras = Pick<
  DataService,
  "cleanUpFiles" | "hasList" | "wipe" | "checkOutside" | "refresh" | "flows" | "library"
>;

export interface ServiceContext {
  now(): Date;
  user(): string;
  /** left out: every right (tools and tests) */
  can?(p: Permission): boolean;
  /** the training app (local storage only) */
  training?: boolean;
}

/** Refuses a step without the right for it. */
export function requireRight(
  ds: Pick<DataService, "can">,
  right: Permission,
  entity: EntityName,
  field: string = SCHEMA[entity].title,
): void {
  if (!ds.can(right))
    throw new ValidationError(entity, [{ field, message: `You do not have the right "${right}"` }]);
}

const SYSTEM = new Set(Object.keys(SYSTEM_FIELDS));

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Field changes between two versions. Objects (JSON fields such as the SAP profile values) are compared
 * down to their leaves, so the log says "values.storage_type.value: E23 -> E20", not the whole object.
 */
/** A row as the audit log shows it: file content (noAudit fields) replaced by its size. */
function auditView(entity: EntityName, row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return row;
  const fields = SCHEMA[entity].fields as Record<string, FieldDef>;
  let out = row;
  for (const [k, d] of Object.entries(fields))
    if (d.noAudit && row[k] !== null && row[k] !== undefined) {
      if (out === row) out = { ...row };
      out[k] = `(file, ${String(row[k]).length} characters)`;
    }
  return out;
}

export function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): Changes {
  const out: Changes = {};
  const walk = (a: unknown, b: unknown, path: string) => {
    if (isPlain(a) && isPlain(b)) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], `${path}.${k}`);
      return;
    }
    const x = a ?? null;
    const y = b ?? null;
    if (JSON.stringify(x) !== JSON.stringify(y)) out[path] = [x, y];
  };
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    if (SYSTEM.has(k)) continue;
    // A new or deleted record lists its fields as they are (no deep walk into nothing).
    if (!before || !after) {
      const x = before?.[k] ?? null;
      const y = after?.[k] ?? null;
      if (JSON.stringify(x) !== JSON.stringify(y)) out[k] = [x, y];
    } else walk(before[k], after[k], k);
  }
  return out;
}

function nameOf(entity: EntityName, row: Record<string, unknown>) {
  const title = row[SCHEMA[entity].title];
  return typeof title === "string" && title ? `${row.id} (${title})` : String(row.id);
}

class AuditedRepository<E extends EntityName> implements Repository<E> {
  constructor(
    private readonly inner: ChangingRepository<E>,
    private readonly write: DataService["log"],
    private readonly can: (p: Permission) => boolean,
  ) {}
  /** Every write needs one of the rights of its list, also when a page or a service forgot to ask. */
  private allowed() {
    const rights = WRITE_RIGHTS[this.entity];
    if (!rights.some((p) => this.can(p)))
      throw new ValidationError(this.entity, [
        {
          field: SCHEMA[this.entity].title,
          message: `You do not have the right to change ${SCHEMA[this.entity].label.toLowerCase()}`,
        },
      ]);
  }
  get entity() {
    return this.inner.entity;
  }
  list(q?: ListQuery<E>) {
    return this.inner.list(q);
  }
  all(where?: Where<E>) {
    return this.inner.all(where);
  }
  newest(limit: number, before?: string | null) {
    return this.inner.newest(limit, before);
  }
  get(id: string) {
    return this.inner.get(id);
  }
  count(where?: Where<E>) {
    return this.inner.count(where);
  }
  async create(data: NewRecord<E>) {
    this.allowed();
    const row = await this.inner.create(data);
    const r = row as unknown as Record<string, unknown>;
    await this.write({
      entity: this.entity,
      record_id: row.id,
      action: "create",
      summary: `Created ${nameOf(this.entity, r)}`,
      changes: diff(null, auditView(this.entity, r)),
    });
    return row;
  }
  async bulkCreate(data: NewRecord<E>[], options?: { anyOrder?: boolean }) {
    this.allowed();
    const n = await this.inner.bulkCreate(data, options);
    await this.write({
      entity: this.entity,
      record_id: "*",
      action: "import",
      summary: `Added ${n} ${SCHEMA[this.entity].label.toLowerCase()}`,
    });
    return n;
  }
  async update(id: string, patch: Patch<E>, expectedVersion: number) {
    this.allowed();
    const { before, row } = await this.inner.change(id, patch, expectedVersion);
    const changes = diff(
      auditView(this.entity, before as unknown as Record<string, unknown>),
      auditView(this.entity, row as unknown as Record<string, unknown>),
    );
    if (Object.keys(changes).length)
      await this.write({
        entity: this.entity,
        record_id: id,
        action: "update",
        summary: `Changed ${Object.keys(changes).join(", ")}`,
        changes,
      });
    return row;
  }
  async remove(id: string, expectedVersion: number) {
    this.allowed();
    const gone = await this.inner.remove(id, expectedVersion);
    const b = gone as unknown as Record<string, unknown>;
    await this.write({
      entity: this.entity,
      record_id: id,
      action: "delete",
      summary: `Deleted ${nameOf(this.entity, b)}`,
      changes: diff(auditView(this.entity, b), null),
    });
    return gone;
  }
}

/** The audit log and the error log can be read, never edited through the app. */
class ReadOnlyRepository<E extends EntityName> extends AuditedRepository<E> {
  override create(): Promise<never> {
    return Promise.reject(new Error("This log is written by the app only"));
  }
  override update(): Promise<never> {
    return Promise.reject(new Error("This log cannot be changed"));
  }
  override bulkCreate(): Promise<never> {
    return Promise.reject(new Error("This log is written by the app only"));
  }
  override remove(): Promise<never> {
    return Promise.reject(new Error("This log cannot be changed"));
  }
}

export function createDataService(
  backend: string,
  makeRepo: <E extends EntityName>(entity: E) => ChangingRepository<E>,
  ctx: ServiceContext,
  replaceAll?: DataService["replaceAll"],
  storage: Partial<StorageExtras> = {},
): DataService {
  const raw = new Map<EntityName, ChangingRepository<EntityName>>();
  const rawRepo = <E extends EntityName>(e: E) => {
    if (!raw.has(e)) raw.set(e, makeRepo(e) as unknown as ChangingRepository<EntityName>);
    return raw.get(e) as unknown as ChangingRepository<E>;
  };
  const log: DataService["log"] = async (entry) => {
    await rawRepo("audit").create({
      at: ctx.now().toISOString(),
      by: ctx.user(),
      entity: entry.entity,
      record_id: entry.record_id,
      action: entry.action,
      summary: entry.summary.slice(0, 255),
      changes: entry.changes ?? null,
    });
  };
  const can = (p: Permission) => ctx.can?.(p) ?? true;
  // errors that could not be written (offline) go with the next one
  let waiting: NewRecord<"errors">[] = [];
  const keepError: DataService["keepError"] = async (entry) => {
    if (storage.hasList && !storage.hasList("errors")) return;
    waiting = [...waiting, entry].slice(-20);
    const now = waiting;
    waiting = [];
    for (const [i, e] of now.entries())
      try {
        await rawRepo("errors").create(e);
      } catch {
        waiting = [...now.slice(i), ...waiting].slice(-20);
        return;
      }
  };
  const wrapped = new Map<EntityName, Repository<EntityName>>();
  return {
    backend,
    can,
    replaceAll: replaceAll
      ? async (tables) => {
          for (const right of RESTORE_RIGHTS) requireRight({ can }, right, "settings");
          await replaceAll(tables);
        }
      : undefined,
    cleanUpFiles: storage.cleanUpFiles,
    checkOutside: storage.checkOutside,
    library: storage.library,
    flows: !ctx.training && (storage.flows ?? false),
    training: ctx.training ?? false,
    refresh: storage.refresh ?? (() => {}),
    wipe: storage.wipe
      ? async (entities, counters) => {
          for (const right of RESTORE_RIGHTS) requireRight({ can }, right, "settings");
          await storage.wipe!(entities, counters);
        }
      : undefined,
    hasList: storage.hasList ?? (() => true),
    keepError,
    log,
    repo<E extends EntityName>(entity: E): Repository<E> {
      if (!ENTITY_NAMES.includes(entity)) throw new Error(`Unknown entity ${entity}`);
      if (!wrapped.has(entity)) {
        const inner = rawRepo(entity);
        const r =
          entity === "audit" || entity === "errors"
            ? new ReadOnlyRepository(inner, log, can)
            : new AuditedRepository(inner, log, can);
        wrapped.set(entity, r as unknown as Repository<EntityName>);
      }
      return wrapped.get(entity) as unknown as Repository<E>;
    },
  };
}

export type { RecordOf };
