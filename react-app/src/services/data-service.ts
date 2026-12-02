/**
 * The app's single entry to data: one repository per entity, every change written to the audit log.
 * Backends (local now, SharePoint later) only provide plain repositories; auditing lives here once.
 */
import { ENTITY_NAMES, SCHEMA, SYSTEM_FIELDS, type EntityName } from "../domain/schema";
import type { AuditEntry, NewRecord, Patch, RecordOf } from "../domain/types";
import type { ListQuery, Repository, Where } from "../repositories/repository";

export type AuditAction = AuditEntry["action"];
export type Changes = Record<string, [unknown, unknown]>;

export interface DataService {
  readonly backend: string;
  repo<E extends EntityName>(entity: E): Repository<E>;
  /** Extra audit entries written by services (status changes, imports, exports). */
  /** Local mode only: delete every record (Reset test data). */
  wipe?: () => Promise<void>;
  log(entry: {
    entity: EntityName;
    record_id: string;
    action: AuditAction;
    summary: string;
    changes?: Changes;
  }): Promise<void>;
}

export interface ServiceContext {
  now(): Date;
  user(): string;
}

const SYSTEM = new Set(Object.keys(SYSTEM_FIELDS));

export function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): Changes {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const out: Changes = {};
  for (const k of keys) {
    if (SYSTEM.has(k)) continue;
    const a = before?.[k] ?? null;
    const b = after?.[k] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b];
  }
  return out;
}

function nameOf(entity: EntityName, row: Record<string, unknown>) {
  const title = row[SCHEMA[entity].title];
  return typeof title === "string" && title ? `${row.id} (${title})` : String(row.id);
}

class AuditedRepository<E extends EntityName> implements Repository<E> {
  constructor(
    private readonly inner: Repository<E>,
    private readonly write: DataService["log"],
  ) {}
  get entity() {
    return this.inner.entity;
  }
  list(q?: ListQuery<E>) {
    return this.inner.list(q);
  }
  all(where?: Where<E>) {
    return this.inner.all(where);
  }
  get(id: string) {
    return this.inner.get(id);
  }
  count(where?: Where<E>) {
    return this.inner.count(where);
  }
  async create(data: NewRecord<E>) {
    const row = await this.inner.create(data);
    const r = row as unknown as Record<string, unknown>;
    await this.write({
      entity: this.entity,
      record_id: row.id,
      action: "create",
      summary: `Created ${nameOf(this.entity, r)}`,
      changes: diff(null, r),
    });
    return row;
  }
  async bulkCreate(data: NewRecord<E>[]) {
    const n = await this.inner.bulkCreate(data);
    await this.write({
      entity: this.entity,
      record_id: "*",
      action: "import",
      summary: `Added ${n} ${SCHEMA[this.entity].label.toLowerCase()}`,
    });
    return n;
  }
  async update(id: string, patch: Patch<E>, expectedVersion: number) {
    const before = await this.inner.get(id);
    const row = await this.inner.update(id, patch, expectedVersion);
    const changes = diff(
      before as unknown as Record<string, unknown>,
      row as unknown as Record<string, unknown>,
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
    const before = await this.inner.get(id);
    await this.inner.remove(id, expectedVersion);
    const b = before as unknown as Record<string, unknown>;
    await this.write({
      entity: this.entity,
      record_id: id,
      action: "delete",
      summary: `Deleted ${before ? nameOf(this.entity, b) : id}`,
      changes: diff(b, null),
    });
  }
}

/** The audit log can be read, never edited through the app. */
class ReadOnlyRepository<E extends EntityName> extends AuditedRepository<E> {
  override create(): Promise<never> {
    return Promise.reject(new Error("The audit log is written by the app only"));
  }
  override update(): Promise<never> {
    return Promise.reject(new Error("The audit log cannot be changed"));
  }
  override bulkCreate(): Promise<never> {
    return Promise.reject(new Error("The audit log is written by the app only"));
  }
  override remove(): Promise<never> {
    return Promise.reject(new Error("The audit log cannot be changed"));
  }
}

export function createDataService(
  backend: string,
  makeRepo: <E extends EntityName>(entity: E) => Repository<E>,
  ctx: ServiceContext,
  wipe?: () => Promise<void>,
): DataService {
  const raw = new Map<EntityName, Repository<EntityName>>();
  const rawRepo = <E extends EntityName>(e: E) => {
    if (!raw.has(e)) raw.set(e, makeRepo(e) as unknown as Repository<EntityName>);
    return raw.get(e) as unknown as Repository<E>;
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
  const wrapped = new Map<EntityName, Repository<EntityName>>();
  return {
    backend,
    wipe,
    log,
    repo<E extends EntityName>(entity: E): Repository<E> {
      if (!ENTITY_NAMES.includes(entity)) throw new Error(`Unknown entity ${entity}`);
      if (!wrapped.has(entity)) {
        const inner = rawRepo(entity);
        const r = entity === "audit" ? new ReadOnlyRepository(inner, log) : new AuditedRepository(inner, log);
        wrapped.set(entity, r as unknown as Repository<EntityName>);
      }
      return wrapped.get(entity) as unknown as Repository<E>;
    },
  };
}

export type { RecordOf };
