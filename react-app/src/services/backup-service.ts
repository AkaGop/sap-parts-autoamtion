/**
 * JSON backup of all data (M1.4), with the files.
 * A file is checked completely before anything is replaced: format, version, known lists, every row valid,
 * ids unique. Restore replaces everything and then writes one "restore" audit entry.
 */
import { BACKUP_ENTITIES, SCHEMA, withoutRetired, type EntityName, type FieldDef } from "../domain/schema";
import { managers } from "../domain/access-rules";
import { ADMIN_ROLE, ALL_PERMISSIONS, isAdminRole } from "../domain/permissions";
import type { Role, User } from "../domain/types";
import { validateRecord } from "../domain/validate-record";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

export const BACKUP_FORMAT = "sap-parts-automation-backup";
export const BACKUP_VERSION = 1;
const MAX_ISSUES = 20;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  created_at: string;
  created_by: string;
  backend: string;
  /** made in the training app */
  training?: boolean;
  entities: Partial<Record<EntityName, Record<string, unknown>[]>>;
}

export async function buildBackup(ds: DataService, by: string, now = new Date()): Promise<Backup> {
  // it holds everything, users and prices too
  requireRight(ds, "settings.edit", "settings");
  const entities: Backup["entities"] = {};
  for (const e of BACKUP_ENTITIES) {
    let rows = (await ds.repo(e).all()) as unknown as Record<string, unknown>[];
    // SharePoint gives the content of files only for one record at a time
    if (Object.values(SCHEMA[e].fields as Record<string, FieldDef>).some((d) => d.file)) {
      const full: typeof rows = [];
      for (const r of rows) {
        const one = await ds.repo(e).get(String(r.id));
        if (one) full.push(one as unknown as Record<string, unknown>);
      }
      rows = full;
    }
    entities[e] = rows;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    created_at: now.toISOString(),
    created_by: by,
    backend: ds.backend,
    ...(ds.training ? { training: true } : {}),
    entities,
  };
}

export function backupFileName(b: Backup) {
  return `sap-parts-backup-${b.created_at.slice(0, 19).replace(/[T:]/g, "-")}.json`;
}

export const countOf = (b: Backup) =>
  Object.fromEntries(BACKUP_ENTITIES.map((e) => [e, b.entities[e]?.length ?? 0])) as Record<
    EntityName,
    number
  >;

export type ParseResult = { ok: true; backup: Backup } | { ok: false; issues: string[] };

/** Strict check of a backup file's text. Nothing is changed. */
export function parseBackup(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, issues: ["The file is not valid JSON."] };
  }
  const issues: string[] = [];
  const add = (m: string) => issues.length < MAX_ISSUES && issues.push(m);
  if (!data || typeof data !== "object")
    return { ok: false, issues: ["The file does not contain a backup."] };
  const b = data as Partial<Backup>;
  if (b.format !== BACKUP_FORMAT)
    return { ok: false, issues: ["This is not a backup of this app (format)."] };
  if (b.version !== BACKUP_VERSION)
    return {
      ok: false,
      issues: [`Backup version ${String(b.version)} is not supported (expected ${BACKUP_VERSION}).`],
    };
  if (typeof b.created_at !== "string" || Number.isNaN(Date.parse(b.created_at)))
    add("created_at is missing or not a date.");
  if (!b.entities || typeof b.entities !== "object")
    return { ok: false, issues: ["The backup has no data (entities)."] };
  for (const [name, rows] of Object.entries(b.entities)) {
    if (!(BACKUP_ENTITIES as readonly string[]).includes(name)) {
      add(`Unknown list "${name}".`);
      continue;
    }
    const entity = name as EntityName;
    const label = SCHEMA[entity].label;
    if (!Array.isArray(rows)) {
      add(`${label}: not a list of records.`);
      continue;
    }
    const ids = new Set<string>();
    // a backup from before a field was taken out can still be restored
    const current = rows.map((r) => (r && typeof r === "object" ? withoutRetired(entity, r) : r));
    b.entities![entity] = current;
    current.forEach((row: unknown, i) => {
      const where = `${label} row ${i + 1}`;
      if (!row || typeof row !== "object") return add(`${where}: not a record.`);
      const r = row as Record<string, unknown>;
      if (typeof r.id !== "string" || !r.id) return add(`${where}: id is missing.`);
      if (ids.has(r.id)) add(`${where}: id ${r.id} appears twice.`);
      ids.add(r.id);
      if (typeof r.version !== "number" || !Number.isInteger(r.version) || r.version < 1)
        add(`${where}: version must be a whole number from 1.`);
      for (const f of ["created_at", "modified_at"] as const)
        if (typeof r[f] !== "string" || Number.isNaN(Date.parse(r[f] as string)))
          add(`${where}: ${f} is not a date.`);
      for (const issue of validateRecord(entity, r)) add(`${where}: ${issue.message}`);
    });
  }
  if (issues.length) return { ok: false, issues };
  return { ok: true, backup: b as Backup };
}

/**
 * The backup's users and roles, with the person who restores it as an active admin. A backup of another place (local
 * mode, an older site) does not know them, and nobody could manage users afterwards.
 */
function keepMeAdmin(entities: Backup["entities"], me: { name: string; email: string }, now: string) {
  const roles = [...((entities.roles ?? []) as unknown as Role[])];
  const users = [...((entities.users ?? []) as unknown as User[])];
  const same = (u: User) => u.email.trim().toLowerCase() === me.email.trim().toLowerCase();
  if (managers(users, roles).some((u) => same(u as User))) return { entities, added: false };
  const system = {
    created_at: now,
    created_by: me.email,
    modified_at: now,
    modified_by: me.email,
    version: 1,
  };
  if (!roles.some((r) => isAdminRole(r.name)))
    roles.push({ ...system, id: crypto.randomUUID(), name: ADMIN_ROLE, permissions: [...ALL_PERMISSIONS] });
  const row = users.find(same) ?? {
    ...system,
    id: crypto.randomUUID(),
    email: me.email,
    name: me.name,
    roles: [],
  };
  const mine = { ...row, active: true, roles: [...new Set([...row.roles, ADMIN_ROLE])] } as User;
  return {
    entities: {
      ...entities,
      roles: roles as unknown as Record<string, unknown>[],
      users: [...users.filter((u) => !same(u)), mine] as unknown as Record<string, unknown>[],
    },
    added: true,
  };
}

/** Replace all data with the backup. Throws when the backend cannot restore. `me`: who restores it stays admin. */
export async function restoreBackup(
  ds: DataService,
  backup: Backup,
  me?: { name: string; email: string },
  now = new Date(),
): Promise<number> {
  if (!ds.replaceAll) throw new Error("Restore is only possible in local mode.");
  if (backup.training && !ds.training)
    throw new ValidationError("settings", [
      {
        field: "backup",
        message: "This backup is from the training app: its parts and SAP numbers are made up",
      },
    ]);
  const { entities, added } = me?.email.trim()
    ? keepMeAdmin(backup.entities, me, now.toISOString())
    : { entities: backup.entities, added: false };
  // the logs are shown in the order they were added
  entities.audit?.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  await ds.replaceAll(entities);
  const total = Object.values(backup.entities).reduce((n, rows) => n + (rows?.length ?? 0), 0);
  await ds.log({
    entity: "settings",
    record_id: "*",
    action: "restore",
    summary: `Restored backup from ${backup.created_at} by ${backup.created_by} (${total} records)${added ? `; ${me!.email} stays admin` : ""}`,
  });
  return total;
}
