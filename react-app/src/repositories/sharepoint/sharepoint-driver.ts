/**
 * SharePoint storage under the same repository as local mode (M7.2, decision 71): one SAP_* list per entity,
 * so validation, versions, audit and every service work unchanged and pass the same contract tests.
 *
 * - Reads: `getAll` reads the whole list (all pages) and keeps it: 10 seconds, reference lists 5 minutes. Asked for
 *   the rows of one value of an indexed text column (the lines of a quote), it reads only those. Two reads of a
 *   list at the same time are one. `get` always reads the one item fresh (indexed app_id) and adds file content.
 * - Writes: the item is read fresh first; if its version is not the one the change was based on, nothing is
 *   written (ConflictError, "someone else saved in the meantime").
 * - Files (quotes, hand-overs, attachments): in SAP_Files, parts of 60,000 characters; a new revision is written
 *   completely before the old one is removed, unchanged content is not written again.
 * - Fields of the SAP robot flow (FieldDef.flow): read from their columns. A long text comes in pieces in SAP_Files
 *   (key handovers/<id>/robot_result, part_no 1..part_count); `get` joins them.
 * - Readable ids: claims in SAP_Counters - every client adds its claim, the lowest SharePoint ID wins, the others
 *   take the next value. Safe with several people creating parts at the same time.
 */
import { ENTITY_NAMES, type EntityName } from "../../domain/schema";
import { ConflictError } from "../errors";
import type { ReadOptions, Row, StorageDriver } from "../local/driver";
import type { ListClient, ListItem } from "./list-client";
import {
  COUNTERS_LIST,
  FILES_LIST,
  fileFields,
  flowNotes,
  fromItem,
  hashText,
  indexFilter,
  listOf,
  markerOf,
  PART_CHARS,
  toItem,
  withFlow,
  type FileMarker,
} from "./mapping";

type Rows = Map<string, { itemId: string; row: Row }>;

interface Cached {
  at: number;
  rows: Rows;
}

/** Lists that change rarely and that almost every screen needs. */
const REFERENCE = new Set<string>([
  "classes",
  "toolLines",
  "suppliers",
  "supplierAliases",
  "glossary",
  "charMap",
  "materialGroups",
  "exchangeRates",
] satisfies EntityName[]);

export interface SharePointDriverOptions {
  /** how long a list read is reused (ms), for every list; writes of this app update it at once */
  cacheMs?: number;
  clock?: () => number;
}

const fileKey = (table: string, id: string, field: string) => `${table}/${id}/${field}`;

export class SharePointDriver implements StorageDriver {
  readonly kind = "sharepoint";
  private readonly cache = new Map<string, Cached>();
  /** reads of a whole list on their way, with the write count they started at */
  private readonly reading = new Map<string, { writes: number; rows: Promise<Rows> }>();
  /** finished writes per table: a read that started before one is not reused after it */
  private readonly writes = new Map<string, number>();
  private readonly cacheMs: number;
  private readonly referenceMs: number;
  private readonly clock: () => number;

  constructor(
    private readonly client: ListClient,
    opts: SharePointDriverOptions = {},
  ) {
    this.cacheMs = opts.cacheMs ?? 10_000;
    this.referenceMs = opts.cacheMs ?? 5 * 60_000;
    this.clock = opts.clock ?? (() => Date.now());
  }

  /** Every list the app needs (for the "not connected yet" message at start). */
  static lists(): string[] {
    return [...ENTITY_NAMES.map((e) => listOf(e)), FILES_LIST, COUNTERS_LIST];
  }

  ensureLists() {
    this.client.ensureLists(SharePointDriver.lists());
  }

  /** Record without file content (markers -> null) and without a flow's text from pieces. */
  private plain(table: string, stored: Record<string, unknown>): Row {
    const row = { ...stored } as Row;
    for (const f of fileFields(table)) row[f] = null;
    for (const f of flowNotes(table))
      if (typeof row[f] === "string" && (row[f] as string).length > PART_CHARS) row[f] = null;
    return row;
  }

  private remember(table: string, itemId: string, row: Row) {
    this.cache.get(table)?.rows.set(row.id, { itemId, row: this.plain(table, row) });
  }

  private writesOf(table: string) {
    return this.writes.get(table) ?? 0;
  }

  private written(table: string) {
    this.writes.set(table, this.writesOf(table) + 1);
  }

  async getAll(table: string, { where, fresh }: ReadOptions = {}): Promise<Row[]> {
    const reference = REFERENCE.has(table);
    const keep = reference && !fresh ? this.referenceMs : this.cacheMs;
    const c = this.cache.get(table);
    let rows = c && this.clock() - c.at <= keep ? c.rows : null;
    if (!rows) {
      // a reference list is read whole once and then kept: cheaper than asking for each value
      const filter = reference ? null : indexFilter(table, where);
      rows = filter ? await this.readRows(table, filter) : await this.readList(table);
    }
    return [...rows.values()].map((x) => structuredClone(x.row));
  }

  private async readRows(table: string, filter?: Record<string, string>): Promise<Rows> {
    const rows: Rows = new Map();
    for (const it of await this.client.read(listOf(table), filter)) {
      const r = fromItem(it);
      if (r)
        rows.set(String(r.id), { itemId: String(it.ID), row: this.plain(table, withFlow(table, r, it)) });
    }
    return rows;
  }

  /** The whole list, kept for the next calls. A call while it is being read waits for the same read. */
  private readList(table: string): Promise<Rows> {
    const writes = this.writesOf(table);
    const running = this.reading.get(table);
    if (running?.writes === writes) return running.rows;
    const at = this.clock();
    const rows = this.readRows(table)
      .then((r) => {
        // something was written meanwhile: this answer may miss it
        if (this.writesOf(table) === writes) this.cache.set(table, { at, rows: r });
        return r;
      })
      .finally(() => {
        if (this.reading.get(table)?.rows === rows) this.reading.delete(table);
      });
    this.reading.set(table, { writes, rows });
    return rows;
  }

  /** The stored item of an id, read fresh. */
  private async item(
    table: string,
    id: string,
  ): Promise<{ itemId: string; stored: Record<string, unknown> } | null> {
    const items = await this.client.read(listOf(table), { app_id: id });
    for (const it of items) {
      const r = fromItem(it);
      if (r && r.id === id) return { itemId: String(it.ID), stored: withFlow(table, r, it) };
    }
    return null;
  }

  async get(table: string, id: string): Promise<Row | null> {
    const writes = this.writesOf(table);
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
    for (const f of flowNotes(table)) {
      const text = await this.readPieces(fileKey(table, id, f));
      if (text !== null) row[f] = text;
    }
    if (this.writesOf(table) === writes) this.remember(table, found.itemId, row);
    return row;
  }

  /** A text a flow wrote in pieces (part_no 1..part_count), or null when there is none or it is not complete. */
  private async readPieces(key: string): Promise<string | null> {
    const parts = (await this.client.read(FILES_LIST, { file_key: key })).sort(
      (a, b) => Number(a.part_no) - Number(b.part_no),
    );
    if (!parts.length) return null;
    const complete = parts.every(
      (p, i) => Number(p.part_no) === i + 1 && Number(p.part_count) === parts.length,
    );
    return complete ? parts.map((p) => String(p.content ?? "")).join("") : null;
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
    if (found ? have !== based && based > 0 : based > 0) {
      this.cache.delete(table); // someone else saved: read the list again
      throw new ConflictError(table, row.id, based, found ? this.plain(table, found.stored) : null);
    }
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
    this.written(table);
    this.remember(table, itemId, row);
    await this.removeFiles(stale);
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
    this.written(table);
    this.cache.get(table)?.rows.delete(id);
    await this.removeFiles(
      [...fileFields(table), ...flowNotes(table)].map((f) => ({ key: fileKey(table, id, f), keepRev: -1 })),
    );
  }

  async clear(table?: string): Promise<void> {
    const lists = table ? [listOf(table)] : SharePointDriver.lists();
    for (const list of lists)
      for (const it of await this.client.read(list)) await this.client.remove(list, String(it.ID));
    for (const t of table ? [table] : ENTITY_NAMES) this.written(t);
    if (table) {
      for (const f of [...fileFields(table), ...flowNotes(table)])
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
