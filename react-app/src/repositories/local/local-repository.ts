/** Repository on top of a StorageDriver: validation, unique checks, versions, paging. */
import { SCHEMA, withoutRetired, type EntityName, type FieldDef } from "../../domain/schema";
import type { DataFields, NewRecord, Patch, RecordOf } from "../../domain/types";
import { validateRecord } from "../../domain/validate-record";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import {
  DEFAULT_PAGE,
  MAX_PAGE,
  type ListQuery,
  type Newest,
  type Page,
  type Repository,
  type Where,
} from "../repository";
import type { ReadOptions, Row, StorageDriver } from "./driver";

export interface RepoContext {
  now(): Date;
  /** Email (or name) of the person saving. */
  user(): string;
  newId(entity: EntityName): Promise<string>;
}

const SYSTEM = new Set(["id", "created_at", "created_by", "modified_at", "modified_by", "version"]);

function norm(v: unknown) {
  return typeof v === "string" ? v.trim().toLowerCase() : v;
}

export function matchesWhere(row: Record<string, unknown>, where?: Record<string, unknown>) {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => v === undefined || row[k] === v);
}

const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1; // empty values last
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return COLLATOR.compare(String(a), String(b));
}

export class LocalRepository<E extends EntityName> implements Repository<E> {
  private readonly fields: Record<string, FieldDef>;

  constructor(
    readonly entity: E,
    private readonly driver: StorageDriver,
    private readonly ctx: RepoContext,
  ) {
    this.fields = SCHEMA[entity].fields;
  }

  private async rows(options?: ReadOptions): Promise<RecordOf<E>[]> {
    const rows = await this.driver.getAll(this.entity, options);
    return rows.map((r) => withoutRetired(this.entity, r)) as unknown as RecordOf<E>[];
  }

  async list(query: ListQuery<E> = {}): Promise<Page<RecordOf<E>>> {
    const where = query.where as Record<string, unknown> | undefined;
    let rows = (await this.rows({ where })).filter((r) => matchesWhere(r, where));
    const text = query.search?.text.trim().toLowerCase();
    if (text && query.search) {
      const fields = query.search.fields;
      rows = rows.filter((r) =>
        fields.some((f) =>
          String((r as Record<string, unknown>)[f] ?? "")
            .toLowerCase()
            .includes(text),
        ),
      );
    }
    const { field = "modified_at", dir = field === "modified_at" ? "desc" : "asc" } = query.orderBy ?? {};
    rows.sort((a, b) => {
      const c = compareValues((a as Record<string, unknown>)[field], (b as Record<string, unknown>)[field]);
      return (dir === "desc" ? -c : c) || a.id.localeCompare(b.id);
    });
    const offset = Math.max(0, query.offset ?? 0);
    const limit = Math.min(MAX_PAGE, Math.max(1, query.limit ?? DEFAULT_PAGE));
    return { items: rows.slice(offset, offset + limit), total: rows.length, offset };
  }

  async all(where?: Where<E>) {
    const only = where as Record<string, unknown> | undefined;
    const rows = (await this.rows({ where: only })).filter((r) => matchesWhere(r, only));
    return rows.sort((a, b) => COLLATOR.compare(a.id, b.id) || (a.id < b.id ? -1 : 1));
  }

  async newest(limit: number, before: string | null = null): Promise<Newest<RecordOf<E>>> {
    if (this.driver.newest) {
      const page = await this.driver.newest(this.entity, limit, before);
      const items = page.rows.map((r) => withoutRetired(this.entity, r)) as unknown as RecordOf<E>[];
      return { items, before: page.before };
    }
    const key = (r: RecordOf<E>) => `${String((r as Record<string, unknown>).at ?? r.created_at)} ${r.id}`;
    const rows = (await this.rows())
      .map((r) => ({ r, key: key(r) }))
      .filter((x) => before === null || x.key < before)
      .sort((a, b) => (a.key < b.key ? 1 : -1));
    const items = rows.slice(0, limit);
    return { items: items.map((x) => x.r), before: rows.length > limit ? items.at(-1)!.key : null };
  }

  async get(id: string) {
    const row = await this.driver.get(this.entity, id);
    return (row && withoutRetired(this.entity, row)) as RecordOf<E> | null;
  }

  async count(where?: Where<E>) {
    const only = where as Record<string, unknown> | undefined;
    return (await this.rows({ where: only })).filter((r) => matchesWhere(r, only)).length;
  }

  private async newRow(data: NewRecord<E>): Promise<Row> {
    this.rejectSystemFields(data);
    const now = this.ctx.now().toISOString();
    const user = this.ctx.user();
    const full: Record<string, unknown> = {};
    for (const name of Object.keys(this.fields)) full[name] = (data as Record<string, unknown>)[name] ?? null;
    for (const name of Object.keys(data))
      if (!(name in this.fields)) full[name] = (data as Record<string, unknown>)[name];
    return {
      ...full,
      id: await this.ctx.newId(this.entity),
      created_at: now,
      created_by: user,
      modified_at: now,
      modified_by: user,
      version: 1,
    } as Row;
  }

  async create(data: NewRecord<E>): Promise<RecordOf<E>> {
    const row = await this.newRow(data);
    await this.check(row);
    await this.driver.put(this.entity, row);
    return row as unknown as RecordOf<E>;
  }

  async bulkCreate(data: NewRecord<E>[], { anyOrder = false } = {}): Promise<number> {
    const rows: Row[] = [];
    for (const d of data) rows.push(await this.newRow(d));
    const issues: { field: string; message: string }[] = [];
    rows.forEach((row, i) => {
      for (const issue of validateRecord(this.entity, row))
        issues.push({ field: issue.field, message: `Row ${i + 1}: ${issue.message}` });
    });
    const uniques = Object.entries(this.fields).filter(([, d]) => d.unique);
    const existing = uniques.length ? ((await this.rows({ fresh: true })) as unknown as Row[]) : [];
    for (const [name, def] of uniques) {
      const seen = new Set(existing.map((r) => norm(r[name])));
      rows.forEach((row, i) => {
        const v = norm(row[name]);
        if (v === null || v === undefined || v === "") return;
        if (seen.has(v))
          issues.push({
            field: name,
            message: `Row ${i + 1}: ${def.label} "${String(row[name])}" already exists`,
          });
        seen.add(v);
      });
    }
    if (issues.length) throw new ValidationError(this.entity, issues);
    await this.driver.putMany(this.entity, rows, { added: true, anyOrder });
    return rows.length;
  }

  async update(id: string, patch: Patch<E>, expectedVersion: number): Promise<RecordOf<E>> {
    return (await this.change(id, patch, expectedVersion)).row;
  }

  async change(id: string, patch: Patch<E>, expectedVersion: number) {
    this.rejectSystemFields(patch);
    const current = await this.current(id, expectedVersion);
    const row = {
      ...current,
      ...patch,
      modified_at: this.ctx.now().toISOString(),
      modified_by: this.ctx.user(),
      version: current.version + 1,
    } as unknown as Row;
    await this.check(row, current as unknown as Row);
    await this.driver.put(this.entity, row);
    return { before: current, row: row as unknown as RecordOf<E> };
  }

  async remove(id: string, expectedVersion: number) {
    const gone = await this.driver.delete(this.entity, id, (row) =>
      this.sameVersion(id, row && (withoutRetired(this.entity, row) as RecordOf<E>), expectedVersion),
    );
    return gone as unknown as RecordOf<E>;
  }

  /** The stored record, or ConflictError/NotFoundError when it is not the version the caller saw. */
  private async current(id: string, expectedVersion: number): Promise<RecordOf<E>> {
    return this.sameVersion(id, await this.get(id), expectedVersion);
  }

  private sameVersion(id: string, current: RecordOf<E> | null, expectedVersion: number): RecordOf<E> {
    if (!current) {
      if (expectedVersion > 0) throw new ConflictError(this.entity, id, expectedVersion, null);
      throw new NotFoundError(this.entity, id);
    }
    if (current.version !== expectedVersion)
      throw new ConflictError(this.entity, id, expectedVersion, current);
    return current;
  }

  private rejectSystemFields(data: object) {
    const bad = Object.keys(data).filter((k) => SYSTEM.has(k));
    if (bad.length)
      throw new ValidationError(
        this.entity,
        bad.map((f) => ({ field: f, message: `${f} is set by the app` })),
      );
  }

  /**
   * `stored`: the record as it was. A field this version of the app does not know may be in it (saved by a newer
   * version before going back to this one): it stays, and does not stop the save.
   */
  private async check(row: Row, stored?: Row) {
    const newer = (name: string) => !(name in this.fields) && row[name] === stored?.[name];
    const issues = validateRecord(this.entity, row).filter((i) => !stored || !newer(i.field));
    // a value that is empty or stays as it was cannot be a new duplicate: the list need not be read for it
    const filled = (v: unknown) => v !== null && v !== undefined && v !== "";
    const uniques = Object.entries(this.fields).filter(
      ([name, d]) => d.unique && filled(norm(row[name])) && row[name] !== stored?.[name],
    );
    if (uniques.length) {
      const others = (await this.rows({ fresh: true })).filter((r) => r.id !== row.id) as unknown as Row[];
      for (const [name, def] of uniques) {
        const v = norm(row[name]);
        if (others.some((o) => norm(o[name]) === v))
          issues.push({ field: name, message: `${def.label} "${String(row[name])}" already exists` });
      }
    }
    if (issues.length) throw new ValidationError(this.entity, issues);
  }
}

export type { DataFields };
