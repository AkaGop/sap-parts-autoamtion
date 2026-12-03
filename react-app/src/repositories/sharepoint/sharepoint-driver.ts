/**
 * SharePoint storage under the same repository as local mode (M7.2, decision 71): one SAP_* list per entity,
 * so validation, versions, audit and every service work unchanged and pass the same contract tests.
 *
 * - Reads: the whole list (all pages) for `getAll`, kept for a few seconds so one screen does not read a list
 *   several times; `get` always reads the one item fresh (filter on the indexed app_id) and adds file content.
 * - Writes: the item is read fresh first; if its version is not the one the change was based on, nothing is
 *   written (ConflictError, "someone else saved in the meantime").
 * - Files (quotes, hand-overs, attachments): in SAP_Files, parts of 60,000 characters; a new revision is written
 *   completely before the old one is removed, unchanged content is not written again.
 * - Readable ids: claims in SAP_Counters - every client adds its claim, the lowest SharePoint ID wins, the others
 *   take the next value. Safe with several people creating parts at the same time.
 */
import { ENTITY_NAMES } from "../../domain/schema";
import { ConflictError } from "../errors";
import type { Row, StorageDriver } from "../local/driver";
import type { ListClient, ListItem } from "./list-client";
import {
  COUNTERS_LIST,
  FILES_LIST,
  fileFields,
  fromItem,
  hashText,
  listOf,
  markerOf,
  PART_CHARS,
  toItem,
  type FileMarker,
} from "./mapping";

interface Cached {
  at: number;
  rows: Map<string, { itemId: string; row: Row }>;
}

export interface SharePointDriverOptions {
  /** how long a list read is reused (ms); writes of this app update it at once */
  cacheMs?: number;
  clock?: () => number;
}

const fileKey = (table: string, id: string, field: string) => `${table}/${id}/${field}`;

export class SharePointDriver implements StorageDriver {
  readonly kind = "sharepoint";
  private readonly cache = new Map<string, Cached>();
  private readonly cacheMs: number;
  private readonly clock: () => number;

  constructor(
    private readonly client: ListClient,
    opts: SharePointDriverOptions = {},
  ) {
    this.cacheMs = opts.cacheMs ?? 10_000;
    this.clock = opts.clock ?? (() => Date.now());
  }

  /** Every list the app needs (for the "not connected yet" message at start). */
  static lists(): string[] {
    return [...ENTITY_NAMES.map((e) => listOf(e)), FILES_LIST, COUNTERS_LIST];
  }

  ensureLists() {
    this.client.ensureLists(SharePointDriver.lists());
  }

  /** Record without file content (markers -> null). */
  private plain(table: string, stored: Record<string, unknown>): Row {
    const row = { ...stored } as Row;
    for (const f of fileFields(table)) row[f] = null;
    return row;
  }

  private remember(table: string, itemId: string, row: Row) {
    this.cache.get(table)?.rows.set(row.id, { itemId, row: this.plain(table, row) });
  }

  async getAll(table: string): Promise<Row[]> {
    let c = this.cache.get(table);
    if (!c || this.clock() - c.at > this.cacheMs) {
      const items = await this.client.read(listOf(table));
      const rows = new Map<string, { itemId: string; row: Row }>();
      for (const it of items) {
        const r = fromItem(it);
        if (r) rows.set(String(r.id), { itemId: String(it.ID), row: this.plain(table, r) });
      }
      c = { at: this.clock(), rows };
      this.cache.set(table, c);
    }
    return [...c.rows.values()].map((x) => structuredClone(x.row));
  }

  /** The stored item of an id, read fresh. */
  private async item(
    table: string,
    id: string,
  ): Promise<{ itemId: string; stored: Record<string, unknown> } | null> {
    const items = await this.client.read(listOf(table), { app_id: id });
    for (const it of items) {
      const r = fromItem(it);
      if (r && r.id === id) return { itemId: String(it.ID), stored: r };
    }
    return null;
  }

  async get(table: string, id: string): Promise<Row | null> {
    const found = await this.item(table, id);
    if (!found) {
      this.cache.get(table)?.rows.delete(id);
      return null;
    }
    const row = { ...found.stored } as Row;
    for (const f of fileFields(table)) {
      const m = markerOf(row[f]);
      row[f] = m ? await this.readFile(fileKey(table, id, f), m) : null;
    }
    this.remember(table, found.itemId, row);
    return row;
  }

  private async readFile(key: string, m: FileMarker): Promise<string | null> {
    const parts = (await this.client.read(FILES_LIST, { file_key: key }))
      .filter((p) => Number(p.rev) === m.rev)
      .sort((a, b) => Number(a.part_no) - Number(b.part_no));
    const text = parts.map((p) => String(p.content ?? "")).join("");
    if (parts.length !== m.parts || text.length !== m.length) return null; // incomplete: shown as "file not kept"
    return text;
  }

  /** Writes changed file content (new revision), returns the markers and the old parts to remove afterwards. */
  private async writeFiles(table: string, row: Row, before: Record<string, unknown> | null) {
    const markers: Record<string, FileMarker | null> = {};
    const stale: { key: string; keepRev: number }[] = [];
    for (const f of fileFields(table)) {
      const key = fileKey(table, row.id, f);
      const old = before ? markerOf(before[f]) : null;
      const v = row[f];
      if (typeof v !== "string" || !v) {
        markers[f] = null;
        if (old) stale.push({ key, keepRev: -1 });
        continue;
      }
      const hash = hashText(v);
      if (old && old.hash === hash && old.length === v.length) {
        markers[f] = old;
        continue;
      }
      const rev = (old?.rev ?? 0) + 1;
      const count = Math.max(1, Math.ceil(v.length / PART_CHARS));
      for (let i = 0; i < count; i++)
        await this.client.create(FILES_LIST, {
          Title: `${key} r${rev} ${i + 1}/${count}`,
          file_key: key,
          rev,
          part_no: i + 1,
          part_count: count,
          content: v.slice(i * PART_CHARS, (i + 1) * PART_CHARS),
        });
      markers[f] = { rev, parts: count, length: v.length, hash };
      stale.push({ key, keepRev: rev });
    }
    return { markers, stale };
  }

  private async removeFiles(stale: { key: string; keepRev: number }[]) {
    for (const s of stale)
      for (const p of await this.client.read(FILES_LIST, { file_key: s.key }))
        if (Number(p.rev) !== s.keepRev) await this.client.remove(FILES_LIST, String(p.ID));
  }

  async put(table: string, row: Row): Promise<void> {
    const found = await this.item(table, row.id);
    const have = Number(found?.stored.version ?? 0);
    const based = Number(row.version) - 1;
    if (found ? have !== based && based > 0 : based > 0)
      throw new ConflictError(table, row.id, based, found ? this.plain(table, found.stored) : null);
    await this.write(table, row, found);
  }

  private async write(
    table: string,
    row: Row,
    found: { itemId: string; stored: Record<string, unknown> } | null,
  ) {
    const { markers, stale } = await this.writeFiles(table, row, found?.stored ?? null);
    const fields = toItem(table, row, markers);
    let itemId = found?.itemId;
    if (itemId) await this.client.update(listOf(table), itemId, fields);
    else itemId = await this.client.create(listOf(table), fields);
    await this.removeFiles(stale);
    this.remember(table, itemId, row);
  }

  /** Many rows (restore, imports): one list read for the whole batch, no version check (new or replaced rows). */
  async putMany(table: string, rows: Row[]): Promise<void> {
    const index = new Map<string, { itemId: string; stored: Record<string, unknown> }>();
    for (const it of await this.client.read(listOf(table))) {
      const r = fromItem(it);
      if (r) index.set(String(r.id), { itemId: String(it.ID), stored: r });
    }
    for (const row of rows) await this.write(table, row, index.get(row.id) ?? null);
  }

  async delete(table: string, id: string): Promise<void> {
    for (const it of await this.client.read(listOf(table), { app_id: id }))
      await this.client.remove(listOf(table), String(it.ID));
    await this.removeFiles(fileFields(table).map((f) => ({ key: fileKey(table, id, f), keepRev: -1 })));
    this.cache.get(table)?.rows.delete(id);
  }

  async clear(table?: string): Promise<void> {
    const lists = table ? [listOf(table)] : SharePointDriver.lists();
    for (const list of lists)
      for (const it of await this.client.read(list)) await this.client.remove(list, String(it.ID));
    if (table) {
      for (const f of fileFields(table))
        for (const p of await this.client.read(FILES_LIST))
          if (String(p.file_key).startsWith(`${table}/`) && String(p.file_key).endsWith(`/${f}`))
            await this.client.remove(FILES_LIST, String(p.ID));
      this.cache.delete(table);
    } else this.cache.clear();
  }

  /** Next value of a counter: add a claim, the lowest SharePoint ID among equal claims wins. */
  async nextCounter(name: string): Promise<number> {
    const claims = async () =>
      (await this.client.read(COUNTERS_LIST, { counter: name })).map((i: ListItem) => ({
        itemId: Number(i.ID),
        value: Number(i.value) || 0,
      }));
    for (let attempt = 0; attempt < 50; attempt++) {
      const before = await claims();
      const next = Math.max(0, ...before.map((c) => c.value)) + 1;
      const mine = Number(
        await this.client.create(COUNTERS_LIST, { Title: `${name} ${next}`, counter: name, value: next }),
      );
      const now = await claims();
      const winner = Math.min(...now.filter((c) => c.value === next).map((c) => c.itemId));
      if (winner === mine) {
        // keep the list short: old claims are not needed (the highest value stays)
        for (const c of now)
          if (c.value < next - 20) await this.client.remove(COUNTERS_LIST, String(c.itemId));
        return next;
      }
      await this.client.remove(COUNTERS_LIST, String(mine));
    }
    throw new Error(
      `Could not get a new number for ${name} (too many people at the same time) - please try again`,
    );
  }
}
