/**
 * One SharePoint list as the app sees it (M7.2, decision 71; same client as abf-tracker): read items (all pages,
 * optionally filtered), create, update, delete. PowerAppsListClient goes through the Power Apps SharePoint
 * connector (getClient), RetryingListClient around it tries again when SharePoint is busy; MemoryListClient is the
 * in-memory list for the contract tests.
 */
import { getClient } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../../.power/schemas/appschemas/dataSourcesInfo";

const FILES = "SAP_Files";

export type ListItem = Record<string, unknown> & { ID?: number | string };

/** Equality filters on (indexed) columns: { app_id: "SP-2026-00001" }. */
export type ItemFilter = Record<string, string>;

export interface ListClient {
  /** Fails with a clear message when a list is not connected to the app. */
  ensureLists(listNames: string[]): void;
  /** `select`: only these columns (left out: all). */
  read(list: string, where?: ItemFilter, select?: string[]): Promise<ListItem[]>;
  create(list: string, fields: Record<string, unknown>): Promise<string>;
  update(list: string, itemId: string, fields: Record<string, unknown>): Promise<void>;
  remove(list: string, itemId: string): Promise<void>;
}

/** OData filter for an equality filter ('' quoted). */
export function odataFilter(where: ItemFilter): string {
  return Object.entries(where)
    .map(([k, v]) => `${k} eq '${v.replace(/'/g, "''")}'`)
    .join(" and ");
}

/** "SAP_Parts", "sap_parts", "SAP Parts" compare equal (pac and pa name data sources slightly differently). */
const loose = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The name the connected data source has for a list, or null when it is not connected. */
export function findSourceName(list: string, info: Record<string, unknown>): string | null {
  const exact = list.toLowerCase();
  if (exact in info) return exact;
  return Object.keys(info).find((k) => loose(k) === loose(list)) ?? null;
}

/** A call SharePoint answered with an error, or did not answer. `transient` = trying again may help. */
export class SharePointError extends Error {
  readonly transient: boolean;
  constructor(
    what: string,
    readonly status: number | null,
    detail?: string,
  ) {
    super(`SharePoint ${what} failed${detail ? `: ${detail}` : ""}`);
    this.name = "SharePointError";
    this.transient =
      status === null
        ? /network|timed? ?out|failed to fetch|throttl|too many requests|temporar|unavailable|gateway/i.test(
            detail ?? "",
          )
        : status === 408 || status === 429 || status >= 500;
  }
}

interface Answer<T> {
  success: boolean;
  data: T;
  error?: unknown;
}

const statusOf = (v: unknown): number | null => {
  const n = Number((v as { status?: unknown; statusCode?: unknown } | null | undefined)?.status ?? NaN);
  return Number.isInteger(n) && n >= 100 ? n : null;
};

function check<T>(result: Answer<T>, what: string): T {
  if (!result.success) {
    const e = result.error as { message?: string } | undefined;
    const status = statusOf(e) ?? Number(/\b(4\d\d|5\d\d)\b/.exec(e?.message ?? "")?.[1] ?? NaN);
    throw new SharePointError(what, Number.isNaN(status) ? null : status, e?.message);
  }
  return result.data;
}

/** Rows asked for in one call. File pieces hold up to 60,000 characters each: fewer. */
const PAGE = 1000;
const FILE_PAGE = 50;
/** A server may cut a page short on its own (100 is the connector's smallest default): fewer rows are the end. */
const SURE_END = 100;

export class PowerAppsListClient implements ListClient {
  private readonly info = dataSourcesInfo as Record<string, unknown>;
  private readonly client = getClient(dataSourcesInfo as never);
  private source(list: string) {
    return findSourceName(list, this.info) ?? list.toLowerCase();
  }

  ensureLists(listNames: string[]) {
    const missing = listNames.filter((l) => !findSourceName(l, this.info));
    if (missing.length)
      throw new Error(
        `These SharePoint lists are not connected to the app yet: ${missing.join(", ")}. ` +
          "Run sharepoint/connect-lists.ps1 (docs/GO_LIVE.md), then build and push again.",
      );
  }

  /**
   * All rows, page by page in the order of SharePoint's ID. The Power Apps SDK (1.6.0) ignores `maxPageSize` for
   * SharePoint and never says that there are more rows (no skipToken), so the next page is asked for by the last ID.
   */
  async read(list: string, where?: ItemFilter, select?: string[]) {
    const top = list === FILES && !select ? FILE_PAGE : PAGE;
    const out: ListItem[] = [];
    let last = 0;
    for (;;) {
      const filter = [where ? odataFilter(where) : "", last ? `ID gt ${last}` : ""]
        .filter(Boolean)
        .join(" and ");
      const rows = check(
        await this.client.retrieveMultipleRecordsAsync<ListItem>(this.source(list), {
          top,
          orderBy: ["ID asc"],
          ...(filter ? { filter } : {}),
          ...(select ? { select } : {}),
        }),
        `reading ${list}`,
      );
      // an error page instead of rows must never look like an empty list
      if (!Array.isArray(rows))
        throw new SharePointError(`reading ${list}`, statusOf(rows), "the answer holds no rows");
      out.push(...rows);
      if (rows.length < Math.min(top, SURE_END)) return out;
      const next = Math.max(...rows.map((r) => Number(r.ID)));
      if (!(next > last)) throw new SharePointError(`reading ${list}`, null, "the pages are not in order");
      last = next;
    }
  }

  async create(list: string, fields: Record<string, unknown>) {
    const what = `adding to ${list}`;
    const item = check(
      await this.client.createRecordAsync<Record<string, unknown>, ListItem>(this.source(list), fields),
      what,
    );
    const id = (item as ListItem | undefined)?.ID;
    if (id === undefined || id === null)
      throw new SharePointError(what, statusOf(item), "no answer with the new row");
    return String(id);
  }

  async update(list: string, itemId: string, fields: Record<string, unknown>) {
    check(
      await this.client.updateRecordAsync<Record<string, unknown>, ListItem>(
        this.source(list),
        itemId,
        fields,
      ),
      `updating ${list}`,
    );
  }

  async remove(list: string, itemId: string) {
    check(await this.client.deleteRecordAsync(this.source(list), itemId), `deleting from ${list}`);
  }
}

export interface RetryOptions {
  /** waits before the 2nd, 3rd ... try (ms) */
  waits?: number[];
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Tries again when SharePoint is busy (429, 503 ...) or the network drops, with growing waits (M11.6).
 * Reading, updating and deleting can be repeated as they are. A create cannot: the first try may have arrived. So it
 * looks for its own row first, and adds it again only when it is not there.
 */
export class RetryingListClient implements ListClient {
  private readonly waits: number[];
  private readonly sleep: (ms: number) => Promise<void>;
  constructor(
    private readonly client: ListClient,
    {
      waits = [500, 1_500, 4_000, 10_000],
      sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    }: RetryOptions = {},
  ) {
    this.waits = waits;
    this.sleep = sleep;
  }

  ensureLists(listNames: string[]) {
    this.client.ensureLists(listNames);
  }

  private async again<T>(run: (attempt: number) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await run(attempt);
      } catch (e) {
        const wait = this.waits[attempt];
        if (!(e instanceof SharePointError && e.transient) || wait === undefined) throw e;
        await this.sleep(wait);
      }
    }
  }

  read(list: string, where?: ItemFilter, select?: string[]) {
    return this.again(() => this.client.read(list, where, select));
  }

  update(list: string, itemId: string, fields: Record<string, unknown>) {
    return this.again(() => this.client.update(list, itemId, fields));
  }

  remove(list: string, itemId: string) {
    return this.again(async (attempt) => {
      try {
        await this.client.remove(list, itemId);
      } catch (e) {
        // gone already: the try before did it
        if (!(attempt && e instanceof SharePointError && e.status === 404)) throw e;
      }
    });
  }

  create(list: string, fields: Record<string, unknown>) {
    return this.again(async (attempt) => {
      const mine = attempt ? await this.mine(list, fields) : null;
      return mine ?? this.client.create(list, fields);
    });
  }

  /** The row an earlier try of the same create left, or null. */
  private async mine(list: string, fields: Record<string, unknown>): Promise<string | null> {
    // a second claim of a counter does no harm (a number is skipped), and cannot be told from another person's
    const key = ["app_id", "file_key"].find((k) => typeof fields[k] === "string" && fields[k]);
    if (!key) return null;
    const same = key === "app_id" ? ["data_json"] : ["rev", "part_no", "part_count"];
    const found = (await this.read(list, { [key]: String(fields[key]) })).find((i) =>
      same.every((k) => String(i[k]) === String(fields[k])),
    );
    return found ? String(found.ID) : null;
  }
}

/** In-memory lists: contract tests, and trying the SharePoint code path without a tenant. */
export class MemoryListClient implements ListClient {
  readonly lists = new Map<string, Map<string, ListItem>>();
  private nextId = 1;
  calls = { read: 0, create: 0, update: 0, remove: 0 };
  /** called before every operation (tests: fail or delay one) */
  hook?: (op: string, list: string) => void | Promise<void>;
  ensureLists() {
    /* all lists exist */
  }
  private list(name: string) {
    let l = this.lists.get(name);
    if (!l) this.lists.set(name, (l = new Map()));
    return l;
  }
  async read(list: string, where?: ItemFilter) {
    await this.hook?.("read", list);
    this.calls.read++;
    return [...this.list(list).values()]
      .filter((i) => !where || Object.entries(where).every(([k, v]) => String(i[k] ?? "") === v))
      .map((i) => structuredClone(i));
  }
  async create(list: string, fields: Record<string, unknown>) {
    await this.hook?.("create", list);
    const id = String(this.nextId++);
    this.list(list).set(id, { ...structuredClone(fields), ID: Number(id), "{VersionNumber}": "1.0" });
    this.calls.create++;
    return id;
  }
  async update(list: string, itemId: string, fields: Record<string, unknown>) {
    await this.hook?.("update", list);
    const l = this.list(list);
    const cur = l.get(itemId);
    if (!cur) throw new SharePointError(`updating ${list}`, 404, `item ${itemId} not found`);
    l.set(itemId, {
      ...cur,
      ...structuredClone(fields),
      "{VersionNumber}": `${Number(cur["{VersionNumber}"] ?? 1) + 1}.0`,
    });
    this.calls.update++;
  }
  async remove(list: string, itemId: string) {
    await this.hook?.("remove", list);
    this.list(list).delete(itemId);
    this.calls.remove++;
  }
}
