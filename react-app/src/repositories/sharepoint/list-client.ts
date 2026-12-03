/**
 * One SharePoint list as the app sees it (M7.2, decision 71; same client as abf-tracker): read items (all pages,
 * optionally filtered), create, update, delete. PowerAppsListClient goes through the Power Apps SharePoint
 * connector (getClient); MemoryListClient is the in-memory list for the contract tests.
 */
import { getClient } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../../.power/schemas/appschemas/dataSourcesInfo";

export type ListItem = Record<string, unknown> & { ID?: number | string };

/** Equality filters on (indexed) columns: { app_id: "SP-2026-00001" }. */
export type ItemFilter = Record<string, string>;

export interface ListClient {
  /** Fails with a clear message when a list is not connected to the app. */
  ensureLists(listNames: string[]): void;
  read(list: string, where?: ItemFilter): Promise<ListItem[]>;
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

function check<T>(result: { success: boolean; data: T; error?: unknown }, what: string): T {
  if (!result.success) {
    const e = result.error as { message?: string } | undefined;
    throw new Error(`SharePoint ${what} failed${e?.message ? `: ${e.message}` : ""}`);
  }
  return result.data;
}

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

  async read(list: string, where?: ItemFilter) {
    const out: ListItem[] = [];
    let skipToken: string | undefined;
    do {
      const r = await this.client.retrieveMultipleRecordsAsync<ListItem>(this.source(list), {
        maxPageSize: 500,
        ...(where ? { filter: odataFilter(where) } : {}),
        ...(skipToken ? { skipToken } : {}),
      });
      out.push(...check(r, `reading ${list}`));
      skipToken = r.skipToken;
    } while (skipToken);
    return out;
  }

  async create(list: string, fields: Record<string, unknown>) {
    const r = await this.client.createRecordAsync<Record<string, unknown>, ListItem>(
      this.source(list),
      fields,
    );
    return String(check(r, `adding to ${list}`).ID);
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
    this.list(list).set(id, { ...structuredClone(fields), ID: Number(id) });
    this.calls.create++;
    return id;
  }
  async update(list: string, itemId: string, fields: Record<string, unknown>) {
    await this.hook?.("update", list);
    const l = this.list(list);
    const cur = l.get(itemId);
    if (!cur) throw new Error(`SharePoint updating ${list} failed: item ${itemId} not found`);
    l.set(itemId, { ...cur, ...structuredClone(fields) });
    this.calls.update++;
  }
  async remove(list: string, itemId: string) {
    await this.hook?.("remove", list);
    this.list(list).delete(itemId);
    this.calls.remove++;
  }
}
