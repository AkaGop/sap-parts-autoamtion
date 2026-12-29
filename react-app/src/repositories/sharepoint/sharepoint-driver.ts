/**
 * SharePoint storage under the same repository as local mode (M7.2, decision 71): one SAP_* list per entity,
 * so validation, versions, audit and every service work unchanged and pass the same contract tests.
 *
 * - Reads: `getAll` reads the whole list (all pages) and keeps it: 10 seconds, reference lists 5 minutes. Asked for
 *   the rows of one value of an indexed text column (the lines of a quote), it reads only those. Two reads of a
 *   list at the same time are one. A list of 1,000 rows and more is then kept up to date with the changed rows only. `get` always reads the one item fresh (indexed app_id) and adds file content.
 * - Writes: the item is read fresh first; if its version is not the one the change was based on, nothing is
 *   written (ConflictError, "someone else saved in the meantime"). SharePoint cannot be asked to write only when
 *   nothing changed, so every save carries its own mark and is read back: if another save won, or was written over
 *   in the same moment, the person is told (M11.3). A new record never replaces one with the same id.
 * - A row whose data_json is broken (edited by hand) is not written over: DamagedRecordError.
 * - Files (quotes, hand-overs, attachments): in SAP_Files, parts of 60,000 characters; a new revision is written
 *   completely before the older ones are removed, unchanged content is not written again.
 * - Files of quotes and attachments go to the library SAP_Documents instead once an admin has switched it on
 *   (library-files.ts, M15.3); a record says itself where its file is, so both places can be read at any time.
 * - Fields of the SAP robot flow (FieldDef.flow): read from their columns. A long text comes in pieces in SAP_Files
 *   (key handovers/<id>/robot_result, part_no 1..part_count); `get` joins them.
 * - Readable ids: claims in SAP_Counters - every client adds its claim, the lowest SharePoint ID wins, the others
 *   take the next value. Safe with several people creating parts at the same time.
 */
import { ENTITY_NAMES, isOptional, SCHEMA, type EntityName } from "../../domain/schema";
import type { OutsideReport, OutsideRow } from "../../domain/outside-check";
import { ConflictError, DamagedRecordError, ListMissingError } from "../errors";
import type { FilePlaces, MoveResult, ReadOptions, Row, StorageDriver } from "../local/driver";
import { AT_ONCE, inTurns } from "./in-turns";
import { goesToLibrary, type LibraryFiles } from "./library-files";
import type { ListClient, ListItem } from "./list-client";
import { SharePointError } from "./sharepoint-error";
import {
  COUNTERS_LIST,
  FILES_LIST,
  differingColumns,
  fileFields,
  flowFields,
  flowNotes,
  fromColumn,
  fromItem,
  hashText,
  indexFilter,
  inLibrary,
  listOf,
  markerOf,
  PART_CHARS,
  savedMark,
  savesOf,
  sumMatches,
  toItem,
  withFlow,
  type FileMarker,
  type LibraryMarker,
  type PieceMarker,
} from "./mapping";

type Rows = Map<string, { itemId: string; row: Row }>;

/** A stored item: `saves` = SharePoint's own count of its versions. */
interface Stored {
  itemId: string;
  stored: Record<string, unknown>;
  saves: number | null;
}

interface Cached {
  at: number;
  rows: Rows;
  /** when the whole list was read, and the newest save seen in it (SharePoint's clock) */
  fullAt: number;
  newest: string;
}

/** Rows and the newest save among them. */
interface ReadResult {
  rows: Rows;
  newest: string;
}

/** A list with this many rows is brought up to date with the changed rows only (M13.1) ... */
const LARGE = 1000;
/** ... but read whole again after this time: a row that someone else deleted is only noticed then. */
const FULL_MS = 15 * 60_000;
/** Changes are asked for from a little before the newest one known: saves may arrive out of order. */
const OVERLAP_MS = 2 * 60_000;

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

/** Ids counted up (SP-2026-00042) could be taken twice; the random ones cannot. */
const hasCountedId = (table: string) => !!(SCHEMA as Record<string, { idPrefix?: string }>)[table]?.idPrefix;

/** Written by the panel in Settings > Data: true = new files go to the library. */
export const LIBRARY_KEY = "_library";

/** Content to remove: pieces of one revision (null = of every one), or a file of the library. */
type Stale = { key: string; rev: number | null } | LibraryMarker;
/** Content written for a save that may still lose. */
type Added = { field: string; marker: FileMarker | { rev: number }; itemIds: string[] };

const sameFile = (a: Added["marker"], b: FileMarker | null | undefined) =>
  !!b && ("lib" in a ? inLibrary(b) && a.lib === b.lib : !inLibrary(b) && a.rev === b.rev);
const staleOf = (key: string, m: FileMarker): Stale => (inLibrary(m) ? m : { key, rev: m.rev });

const newMark = () => crypto.randomUUID();

const fileKey = (table: string, id: string, field: string) => `${table}/${id}/${field}`;

export class SharePointDriver implements StorageDriver {
  readonly kind = "sharepoint";
  private readonly cache = new Map<string, Cached>();
  /** reads of a whole list on their way, with the write count they started at */
  private readonly reading = new Map<string, { writes: number; rows: Promise<Rows> }>();
  /** lists SharePoint cannot search by the time of the change (column Modified not indexed) */
  private readonly noChanges = new Set<string>();
  /** finished writes per table: a read that started before one is not reused after it */
  private readonly writes = new Map<string, number>();
  private readonly cacheMs: number;
  private readonly referenceMs: number;
  private readonly clock: () => number;
  /** files that could not be read: a save of their record must not take the empty content for a deleted file */
  private readonly unread = new Map<string, string>();
  /** the last claim of each counter */
  private readonly counting = new Map<string, Promise<number>>();
  /** seen that SharePoint counts one version per save: only then a jump means that someone saved in between */
  private countsSaves = false;

  constructor(
    private readonly client: ListClient,
    opts: SharePointDriverOptions = {},
    private readonly files: LibraryFiles | null = null,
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
    const optional = new Set(ENTITY_NAMES.filter(isOptional).map((e) => listOf(e)));
    this.client.ensureLists(SharePointDriver.lists().filter((l) => !optional.has(l)));
  }

  /** false = an optional list that is not made yet: it reads as empty and cannot be written. */
  has(table: string) {
    return !isOptional(table) || this.client.has(listOf(table));
  }

  private mustHave(table: string) {
    if (!this.has(table)) throw new ListMissingError(listOf(table));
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
    if (!this.has(table)) return [];
    const reference = REFERENCE.has(table);
    const keep = reference && !fresh ? this.referenceMs : this.cacheMs;
    const c = this.cache.get(table);
    let rows = c && this.clock() - c.at <= keep ? c.rows : null;
    if (!rows) {
      // a reference list is read whole once and then kept: cheaper than asking for each value
      const filter = reference ? null : indexFilter(table, where);
      rows = filter ? (await this.readRows(table, filter)).rows : await this.readList(table);
    }
    return [...rows.values()].map((x) => structuredClone(x.row));
  }

  async newest(table: string, limit: number, before: string | null) {
    if (!this.has(table)) return { rows: [], before: null };
    const { items, more } = await this.client.newest(listOf(table), limit, before ? Number(before) : null);
    const rows = items.flatMap((it) => {
      const r = fromItem(it);
      return r ? [this.plain(table, withFlow(table, r, it))] : [];
    });
    return { rows, before: more && items.length ? String(items.at(-1)!.ID) : null };
  }

  private async readRows(table: string, filter?: Record<string, string>): Promise<ReadResult> {
    return this.toRows(table, await this.client.read(listOf(table), filter));
  }

  private toRows(table: string, items: ListItem[]): ReadResult {
    const rows: Rows = new Map();
    let newest = "";
    for (const it of items) {
      if (typeof it.Modified === "string" && it.Modified > newest) newest = it.Modified;
      const r = fromItem(it);
      if (r)
        rows.set(String(r.id), { itemId: String(it.ID), row: this.plain(table, withFlow(table, r, it)) });
    }
    return { rows, newest };
  }

  /** The rows known before with what changed since, or null: the whole list has to be read. */
  private async readChanges(table: string): Promise<Omit<Cached, "at"> | null> {
    const c = this.cache.get(table);
    const since = c ? Date.parse(c.newest) : NaN;
    if (!c || c.rows.size < LARGE || Number.isNaN(since) || this.noChanges.has(table)) return null;
    if (this.clock() - c.fullAt > FULL_MS) return null;
    try {
      const time = new Date(since - OVERLAP_MS).toISOString().replace(/\.\d+Z$/, "Z");
      const items = await this.client.changedSince(listOf(table), time);
      // a row changed by hand until it cannot be read any more is left out, as in a whole read
      const damaged = new Set(items.filter((it) => !fromItem(it)).map((it) => String(it.ID)));
      const { rows, newest } = this.toRows(table, items);
      const known = [...c.rows].filter(([, x]) => !damaged.has(x.itemId));
      return {
        rows: new Map([...known, ...rows]),
        fullAt: c.fullAt,
        newest: newest > c.newest ? newest : c.newest,
      };
    } catch (e) {
      if (!(e instanceof SharePointError) || e.transient) throw e;
      this.noChanges.add(table);
      return null;
    }
  }

  /** The whole list, kept for the next calls. A call while it is being read waits for the same read. */
  private readList(table: string): Promise<Rows> {
    const writes = this.writesOf(table);
    const running = this.reading.get(table);
    if (running?.writes === writes) return running.rows;
    const at = this.clock();
    const read = async () =>
      (await this.readChanges(table)) ?? { ...(await this.readRows(table)), fullAt: at };
    const rows = read()
      .then((r) => {
        // something was written meanwhile: this answer may miss it
        if (this.writesOf(table) === writes) this.cache.set(table, { at, ...r });
        return r.rows;
      })
      .finally(() => {
        if (this.reading.get(table)?.rows === rows) this.reading.delete(table);
      });
    this.reading.set(table, { writes, rows });
    return rows;
  }

  /** The stored item of an id, read fresh. The oldest one, should there be two. */
  private async item(table: string, id: string): Promise<Stored | null> {
    return this.pick(table, id, await this.client.read(listOf(table), { app_id: id }));
  }

  private pick(table: string, id: string, items: ListItem[]): Stored | null {
    for (const it of items.sort((a, b) => Number(a.ID) - Number(b.ID))) {
      const r = fromItem(it);
      if (r && r.id === id)
        return { itemId: String(it.ID), stored: withFlow(table, r, it), saves: savesOf(it) };
    }
    if (items.length) throw new DamagedRecordError(table, id, listOf(table));
    return null;
  }

  async get(table: string, id: string): Promise<Row | null> {
    if (!this.has(table)) return null;
    const writes = this.writesOf(table);
    const found = await this.item(table, id);
    if (!found) {
      this.cache.get(table)?.rows.delete(id);
      return null;
    }
    const row = { ...found.stored } as Row;
    for (const f of fileFields(table)) {
      const m = markerOf(row[f]);
      const key = fileKey(table, id, f);
      row[f] = m ? await this.readFile(key, m) : null;
      if (m && row[f] === null) this.unread.set(key, m.hash);
      else this.unread.delete(key);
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
    if (!inLibrary(m)) return this.readFilePieces(key, m);
    if (!this.files)
      throw new SharePointError("reading a file", null, "the library is not connected to the app");
    return this.files.read(m);
  }

  private async readFilePieces(key: string, m: PieceMarker): Promise<string | null> {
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
    const stale: Stale[] = [];
    const added: Added[] = [];
    for (const f of fileFields(table)) {
      const key = fileKey(table, row.id, f);
      const old = before ? markerOf(before[f]) : null;
      const v = row[f];
      if (typeof v !== "string" || !v) {
        const lost = !!old && this.unread.get(key) === old.hash;
        markers[f] = lost ? old : null;
        if (old && !lost) stale.push(staleOf(key, old));
        continue;
      }
      const hash = hashText(v);
      if (old && old.hash === hash && old.length === v.length) {
        markers[f] = old;
        continue;
      }
      if (old) stale.push(staleOf(key, old));
      const file = await this.toLibrary(table, row, v);
      if (file) {
        markers[f] = file;
        added.push({ field: f, marker: file, itemIds: [] });
        continue;
      }
      // two people saving the same file at once must not share a revision: after the time and the last one, and
      // a random step on top of both
      const last = old && !inLibrary(old) ? old.rev : 0;
      const rev = Math.max(last, this.clock()) + 1 + Math.floor(Math.random() * 10_000);
      const itemIds: string[] = [];
      added.push({ field: f, marker: { rev }, itemIds });
      const count = Math.max(1, Math.ceil(v.length / PART_CHARS));
      for (let i = 0; i < count; i++)
        itemIds.push(
          await this.client.create(FILES_LIST, {
            Title: `${key} r${rev} ${i + 1}/${count}`,
            file_key: key,
            rev,
            part_no: i + 1,
            part_count: count,
            content: v.slice(i * PART_CHARS, (i + 1) * PART_CHARS),
          }),
        );
      markers[f] = { rev, parts: count, length: v.length, hash };
    }
    return { markers, stale, added };
  }

  /** The file in the library, or null: it goes to SAP_Files (library not switched on, or not a file for it). */
  private async toLibrary(table: string, row: Row, content: string): Promise<LibraryMarker | null> {
    if (!this.files || !goesToLibrary(table) || !(await this.libraryOn())) return null;
    return this.files.save(table, String(row.file_name ?? ""), content);
  }

  private async removeFromLibrary(m: LibraryMarker) {
    if (!this.files)
      throw new SharePointError("deleting a file", null, "the library is not connected to the app");
    await this.files.remove(m);
  }

  /** Removes the revision that was replaced (null = all). Any other one may belong to a save that is running. */
  private async removeFiles(stale: Stale[]) {
    for (const s of stale)
      if ("lib" in s) await this.removeFromLibrary(s);
      else
        for (const p of await this.client.read(FILES_LIST, { file_key: s.key }))
          if (s.rev === null || Number(p.rev) === s.rev) await this.client.remove(FILES_LIST, String(p.ID));
  }

  /** The pieces of a save that did not win; not those the stored row points to (it won, but over another save). */
  private async dropAdded(table: string, id: string, added: Added[]) {
    if (!added.length) return;
    const now = await this.item(table, id);
    for (const a of added)
      if (!sameFile(a.marker, markerOf(now?.stored[a.field]))) {
        if ("lib" in a.marker) await this.removeFromLibrary(a.marker);
        for (const itemId of a.itemIds) await this.client.remove(FILES_LIST, itemId);
      }
  }

  private conflict(table: string, id: string, based: number, now: Stored | null) {
    this.cache.delete(table); // read the list again
    return new ConflictError(table, id, based, now ? this.plain(table, now.stored) : null);
  }

  async put(table: string, row: Row): Promise<void> {
    this.mustHave(table);
    const based = Number(row.version) - 1;
    const isNew = based <= 0;
    const read = async () => {
      const found = isNew && !hasCountedId(table) ? null : await this.item(table, row.id);
      if (isNew ? found : Number(found?.stored.version ?? -1) !== based)
        throw this.conflict(table, row.id, based, found);
      return found;
    };
    let found = await read();
    const files = await this.writeFiles(table, row, found?.stored ?? null);
    const mark = newMark();
    let itemId: string;
    try {
      // writing a file takes seconds: look again, right before the row itself is written
      if (files.added.length) found = await read();
      itemId = await this.writeItem(table, row, files.markers, mark, found);
      await this.readBack(table, row, based, mark, itemId, found);
    } catch (e) {
      if (e instanceof ConflictError) await this.dropAdded(table, row.id, files.added);
      throw e;
    }
    this.written(table);
    this.remember(table, itemId, row);
    await this.removeFiles(files.stale);
  }

  private async writeItem(
    table: string,
    row: Row,
    markers: Record<string, FileMarker | null>,
    mark: string,
    found: Pick<Stored, "itemId" | "stored"> | null,
  ): Promise<string> {
    const fields = toItem(table, row, markers, mark);
    if (!found) return this.client.create(listOf(table), fields);
    // what the robot flow wrote stays as it is when this save does not change it
    for (const c of flowFields(table))
      if (c.name in fields && fromColumn(c.def, fields[c.name]) === (found.stored[c.name] ?? null))
        delete fields[c.name];
    await this.client.update(listOf(table), found.itemId, fields);
    return found.itemId;
  }

  /** Is this very save stored now? ConflictError when another one won or was written over in the same moment. */
  private async readBack(
    table: string,
    row: Row,
    based: number,
    mark: string,
    itemId: string,
    before: Stored | null,
  ) {
    if (!before && !hasCountedId(table)) return;
    const items = (await this.client.read(listOf(table), { app_id: row.id })).sort(
      (a, b) => Number(a.ID) - Number(b.ID),
    );
    const now = items[0];
    if (!before) {
      if (String(now?.ID) === itemId) return;
      if (now) await this.client.remove(listOf(table), itemId); // two new records with one id: the first one stays
      throw this.conflict(table, row.id, based, now ? await this.item(table, row.id) : null);
    }
    const mine = items.find((i) => String(i.ID) === itemId);
    if (!mine || savedMark(mine) !== mark)
      throw this.conflict(table, row.id, based, mine ? await this.item(table, row.id) : null);
    const after = savesOf(mine);
    const more = after !== null && before.saves !== null ? after - before.saves : 0;
    if (more === 1) this.countsSaves = true;
    if (more > 1 && this.countsSaves)
      throw this.conflict(table, row.id, based, await this.item(table, row.id));
  }

  /** Many rows (restore, imports): one list read for the whole batch, no version check (new or replaced rows). */
  async putMany(table: string, rows: Row[], { added = false, anyOrder = false } = {}): Promise<void> {
    if (!rows.length) return;
    this.mustHave(table);
    const index = new Map<string, { itemId: string; stored: Record<string, unknown> }>();
    const items = added ? [] : await this.client.read(listOf(table));
    for (const it of items.sort((a, b) => Number(b.ID) - Number(a.ID))) {
      const r = fromItem(it);
      // a damaged row is found by its column, so a restore repairs it instead of adding a second one
      const id = r ? r.id : it.app_id;
      if (typeof id === "string" && id) index.set(id, { itemId: String(it.ID), stored: r ?? {} });
    }
    const mark = newMark();
    const replaced: string[] = [];
    // one after the other: quote lines go on after a stop by counting the lines that are there
    await inTurns(added && anyOrder ? AT_ONCE : 1, rows, async (row) => {
      const found = index.get(row.id) ?? null;
      const { markers, stale } = await this.writeFiles(table, row, found?.stored ?? null);
      const itemId = await this.writeItem(table, row, markers, mark, found);
      if (found) replaced.push(itemId);
      this.written(table);
      this.remember(table, itemId, row);
      await this.removeFiles(stale);
    });
    if (!replaced.length) return;
    const stored = new Map((await this.client.read(listOf(table))).map((i) => [String(i.ID), savedMark(i)]));
    const lost = replaced.filter((i) => stored.get(i) !== mark).length;
    if (!lost) return;
    this.cache.delete(table);
    throw new Error(
      `${lost} of ${rows.length} rows of ${listOf(table)} were changed by someone else while they were saved - ` +
        "please run it again.",
    );
  }

  /** File pieces first: when this stops on the way, the row is still there and it can be done again. */
  async delete(table: string, id: string, check?: (row: Row | null) => void): Promise<Row | null> {
    if (!this.has(table)) return null;
    const items = await this.client.read(listOf(table), { app_id: id });
    // without a check (restore) a damaged row goes too
    const found = check ? this.pick(table, id, items) : null;
    const row = found && this.plain(table, found.stored);
    check?.(row);
    await this.removeFiles([
      ...this.libraryFilesOf(table, items),
      ...[...fileFields(table), ...flowNotes(table)].map((f) => ({ key: fileKey(table, id, f), rev: null })),
    ]);
    for (const it of items) await this.client.remove(listOf(table), String(it.ID));
    this.written(table);
    this.cache.get(table)?.rows.delete(id);
    return row;
  }

  /**
   * File pieces that belong to no row any more (the app was closed while a file was saved). Pieces younger than an
   * hour may belong to a save that is running.
   */
  async cleanUp(): Promise<number> {
    const pieces = await this.client.read(FILES_LIST, undefined, ["ID", "file_key", "rev"]);
    const kept = new Set<string>();
    for (const table of ENTITY_NAMES) {
      const fields = fileFields(table);
      if ((!fields.length && !flowNotes(table).length) || !this.has(table)) continue;
      for (const it of await this.client.read(listOf(table))) {
        const r = fromItem(it);
        const id = r ? String(r.id) : String(it.app_id ?? "");
        // a damaged row may come back from its version history: its files stay
        for (const f of fields) {
          const m = r ? markerOf(r[f]) : null;
          const rev = m && !inLibrary(m) ? m.rev : "";
          kept.add(r ? `${fileKey(table, id, f)} ${rev}` : fileKey(table, id, f));
        }
        for (const f of flowNotes(table)) kept.add(fileKey(table, id, f));
      }
    }
    const young = this.clock() - 3_600_000;
    let n = 0;
    for (const p of pieces) {
      const key = String(p.file_key ?? "");
      if (kept.has(key) || kept.has(`${key} ${Number(p.rev)}`) || Number(p.rev) > young) continue;
      await this.client.remove(FILES_LIST, String(p.ID));
      n++;
    }
    return n;
  }

  private libraryFilesOf(table: string, items: readonly ListItem[]): LibraryMarker[] {
    return items.flatMap((it) => {
      const r = fromItem(it);
      return r
        ? fileFields(table)
            .flatMap((f) => markerOf(r[f]) ?? [])
            .filter(inLibrary)
        : [];
    });
  }

  private async libraryOn() {
    return (await this.getAll("settings")).some((r) => r.key === LIBRARY_KEY && r.value === true);
  }

  /** null = the library is not connected to this app. */
  get library(): StorageDriver["library"] {
    const files = this.files;
    if (!files) return undefined;
    return {
      client: files.client,
      isOn: () => this.libraryOn(),
      places: () => this.places(),
      move: (progress) => this.moveFiles(files, progress),
      link: async (table, id) => {
        const found = await this.item(table, id);
        const m = fileFields(table)
          .map((f) => markerOf(found?.stored[f]))
          .find(inLibrary);
        return m ? files.link(m) : null;
      },
    };
  }

  /** The records with a file that belongs into the library, and where it is now. */
  private async filesForLibrary() {
    const out: { table: string; id: string; inLibrary: boolean }[] = [];
    for (const table of ENTITY_NAMES) {
      if (!goesToLibrary(table) || !this.has(table)) continue;
      for (const it of await this.client.read(listOf(table))) {
        const r = fromItem(it);
        for (const f of fileFields(table)) {
          const m = r && markerOf(r[f]);
          if (m) out.push({ table, id: String(r.id), inLibrary: inLibrary(m) });
        }
      }
    }
    return out;
  }

  private async places(): Promise<FilePlaces> {
    const all = await this.filesForLibrary();
    const library = all.filter((x) => x.inLibrary).length;
    return { library, list: all.length - library };
  }

  /** Moves what is still in SAP_Files, one file after the other. It can stop at any point and be started again. */
  private async moveFiles(files: LibraryFiles, progress: (done: number, all: number) => void) {
    const out: MoveResult = { moved: 0, left: [] };
    const todo = (await this.filesForLibrary()).filter((x) => !x.inLibrary);
    for (const [i, { table, id }] of todo.entries()) {
      progress(i, todo.length);
      for (const f of fileFields(table)) {
        const left = await this.moveFile(files, table, id, f);
        if (left) out.left.push(left);
        else out.moved++;
      }
    }
    progress(todo.length, todo.length);
    return out;
  }

  /** "" = moved. The record keeps its version: for the app nothing has changed. */
  private async moveFile(files: LibraryFiles, table: string, id: string, f: string) {
    const before = await this.item(table, id);
    const old = markerOf(before?.stored[f]);
    if (!before || !old || inLibrary(old)) return "";
    const name = String(before.stored.file_name ?? "");
    const text = await this.readFile(fileKey(table, id, f), old);
    const file = text === null ? null : await files.save(table, name, text);
    if (!file) return name;
    if ((await files.read(file)) !== text) {
      await files.remove(file);
      return name;
    }
    const added: Added[] = [{ field: f, marker: file, itemIds: [] }];
    try {
      // the record as it is now, somebody may have saved it meanwhile
      const now = await this.item(table, id);
      if (!now || !sameFile(old, markerOf(now.stored[f]))) throw this.conflict(table, id, 0, now);
      const row = now.stored as Row;
      const markers = Object.fromEntries(fileFields(table).map((x) => [x, markerOf(row[x])]));
      const mark = newMark();
      await this.writeItem(table, row, { ...markers, [f]: file }, mark, now);
      await this.readBack(table, row, Number(row.version), mark, now.itemId, now);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      await this.dropAdded(table, id, added);
      return name;
    }
    this.written(table);
    await this.removeFiles([staleOf(fileKey(table, id, f), old)]);
    return "";
  }

  readonly flows = true;

  refresh() {
    this.cache.clear();
  }

  /** Rows that were changed in SharePoint itself (M12.4). */
  async checkOutside(): Promise<OutsideReport> {
    const report: OutsideReport = { rows: [], checked: 0, withoutChecksum: 0 };
    for (const table of ENTITY_NAMES) {
      if (!this.has(table)) continue;
      const title = SCHEMA[table].title;
      const ids = new Set<string>();
      for (const it of await this.client.read(listOf(table))) {
        report.checked++;
        const r = fromItem(it);
        const found = (kind: OutsideRow["kind"], columns: string[] = []) => {
          const editor = it.Editor as { DisplayName?: string; Email?: string } | undefined;
          const name = r?.[title] ?? it[title];
          report.rows.push({
            entity: table,
            name: typeof name === "string" ? name : "",
            kind,
            columns,
            by: editor?.DisplayName || editor?.Email || "",
            at: String(it.Modified ?? ""),
          });
        };
        if (!r) {
          found(it.app_id || it.data_json ? "damaged" : "added");
          continue;
        }
        const id = String(r.id);
        if (ids.has(id)) found("twice");
        ids.add(id);
        const same = sumMatches(it);
        if (same === null) report.withoutChecksum++;
        const columns = differingColumns(table, it, r);
        if (same === false) found("changed", columns);
        else if (columns.length) found("column", columns);
      }
    }
    return report;
  }

  /** A few at a time: thousands of rows one after the other would take an hour, all at once SharePoint refuses. */
  private async removeAll(list: string, ids: string[]) {
    const next = ids.values();
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (const id of next) await this.client.remove(list, id);
      }),
    );
  }

  async clear(table?: string): Promise<void> {
    const tables = (table ? [table] : ENTITY_NAMES).filter((t) => this.has(t));
    const withFiles = tables.filter((t) => fileFields(t).length || flowNotes(t).length);
    for (const t of withFiles)
      if (goesToLibrary(t)) await this.removeFiles(this.libraryFilesOf(t, await this.client.read(listOf(t))));
    if (withFiles.length) {
      const pieces = await this.client.read(FILES_LIST, undefined, ["ID", "file_key"]);
      const mine = pieces.filter((p) => withFiles.some((t) => String(p.file_key).startsWith(`${t}/`)));
      await this.removeAll(
        FILES_LIST,
        (table ? mine : pieces).map((p) => String(p.ID)),
      );
    }
    for (const t of tables) {
      const items = await this.client.read(listOf(t), undefined, ["ID"]);
      await this.removeAll(
        listOf(t),
        items.map((i) => String(i.ID)),
      );
      this.written(t);
      this.cache.delete(t);
    }
    if (!table) await this.resetCounters();
  }

  async resetCounters() {
    const items = await this.client.read(COUNTERS_LIST, undefined, ["ID"]);
    await this.removeAll(
      COUNTERS_LIST,
      items.map((i) => String(i.ID)),
    );
  }

  /** One after the other in this app: claims made at the same time would only get in each other's way. */
  nextCounter(name: string): Promise<number> {
    const mine = (this.counting.get(name) ?? Promise.resolve(0)).catch(() => 0).then(() => this.claim(name));
    this.counting.set(name, mine);
    return mine;
  }

  /** Next value of a counter: add a claim, the lowest SharePoint ID among equal claims wins. */
  private async claim(name: string): Promise<number> {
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
