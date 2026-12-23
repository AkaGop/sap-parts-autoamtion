/** M11.3 No lost changes and M11.6 Retries: read back after a save, damaged rows, all pages, busy SharePoint. */
import { describe, expect, it, vi } from "vitest";
import { convertOptionsToQueryString } from "../../node_modules/@microsoft/power-apps/dist/internal/data/core/data/executors/shared/stringQueryOptions.js";
import { ConflictError, DamagedRecordError } from "../../src/repositories/errors";
import {
  MemoryListClient,
  PowerAppsListClient,
  RetryingListClient,
  SharePointError,
} from "../../src/repositories/sharepoint/list-client";
import { FILES_LIST, PART_CHARS } from "../../src/repositories/sharepoint/mapping";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { createSharePointDataService } from "../../src/services/service-factory";

/** What the Power Apps SDK would talk to: set per test. */
const sdk = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@microsoft/power-apps/data", () => ({ getClient: () => sdk.client }));

const ctx = (user = "kelly@x.invalid") => ({ now: () => new Date("2026-12-23T11:00:00Z"), user: () => user });
const part = { status: "to_fill", plant: "0230", sap_system: "C48", de_state: "empty" } as const;

/** Runs `then` once, right after the next matching operation of the client. */
function after(
  client: MemoryListClient,
  op: "read" | "update" | "create",
  list: string,
  then: () => Promise<void>,
) {
  const original = client[op].bind(client) as (...a: unknown[]) => Promise<unknown>;
  let done = false;
  (client as unknown as Record<string, unknown>)[op] = async (...args: unknown[]) => {
    const answer = await original(...args);
    if (!done && args[0] === list) {
      done = true;
      await then();
    }
    return answer;
  };
}

describe("two people save the same record in the same moment", () => {
  async function setup() {
    const client = new MemoryListClient();
    const kelly = createSharePointDataService(client, ctx("kelly@x.invalid"));
    const p = await kelly.repo("parts").create({ ...part, desc_en: "Valve" } as never);
    const [item] = await client.read("SAP_Parts");
    const tom = new SharePointDriver(client);
    return { client, kelly, p, itemId: String(item!.ID), tom };
  }

  it("the other save lands after mine: I am told, nothing says 'saved'", async () => {
    const { client, kelly, p, itemId } = await setup();
    after(client, "update", "SAP_Parts", async () => {
      const [it] = await client.read("SAP_Parts");
      const theirs = { ...JSON.parse(String(it!.data_json)), desc_en: "Tom's text", $save: "tom" };
      await client.update("SAP_Parts", itemId, { data_json: JSON.stringify(theirs) });
    });
    await expect(kelly.repo("parts").update(p.id, { desc_en: "Kelly's text" }, 1)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect((await kelly.repo("parts").get(p.id))!.desc_en).toBe("Tom's text");
  });

  it("my save goes over theirs: SharePoint's own version count shows it", async () => {
    const { client, kelly, p, itemId } = await setup();
    await kelly.repo("parts").update(p.id, { desc_en: "Valve 2" }, 1); // one save = one version
    let reads = 0;
    client.hook = async (op, list) => {
      // the third read of the part list is the last look before the write
      if (op === "update" && list === "SAP_Parts" && !reads++) {
        client.hook = undefined;
        await client.update("SAP_Parts", itemId, { price: 7 });
      }
    };
    await expect(kelly.repo("parts").update(p.id, { desc_en: "Valve 3" }, 2)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("the file of the save that won stays, the other one leaves no pieces", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const q = await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content: "A".repeat(9) });
    const row = (await ds.repo("quotes").get(q.id))!;
    const one = new SharePointDriver(client);
    const two = new SharePointDriver(client);
    const all = await Promise.allSettled([
      one.put("quotes", { ...row, version: 2, content: "1".repeat(PART_CHARS + 1) } as never),
      two.put("quotes", { ...row, version: 2, content: "2".repeat(PART_CHARS + 1) } as never),
    ]);
    expect(all.some((r) => r.status === "rejected")).toBe(true);
    const content = (await ds.repo("quotes").get(q.id))!.content!;
    expect(content).toHaveLength(PART_CHARS + 1);
    expect(new Set(content).size).toBe(1);
    expect(await client.read(FILES_LIST)).toHaveLength(2);
  });

  it("a new record never replaces one with the same id", async () => {
    const { client, p, tom } = await setup();
    await expect(tom.put("parts", { ...p, desc_en: "Other", version: 1 } as never)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(await client.read("SAP_Parts")).toHaveLength(1);
  });

  it("a save that does not change the robot's fields leaves them as the robot wrote them", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const h = await ds.repo("handovers").create({
      sap_system: "C48",
      file_name: "x.txt",
      part_ids: ["SP-1"],
      exported_by: "kelly@x.invalid",
      exported_at: "2026-12-23T11:00:00Z",
    } as never);
    const [it0] = await client.read("SAP_Handovers");
    client.hook = async (op, list) => {
      if (op !== "update" || list !== "SAP_Handovers") return;
      client.hook = undefined;
      await client.update("SAP_Handovers", String(it0!.ID), { robot_result: "done by the robot" });
    };
    await ds
      .repo("handovers")
      .update(h.id, { archived_by: "kelly@x.invalid" } as never, 1)
      // whoever saved meanwhile: said or not, the robot's text stays
      .catch((e: unknown) => expect(e).toBeInstanceOf(ConflictError));
    expect((await ds.repo("handovers").get(h.id))!.robot_result).toBe("done by the robot");
  });
});

describe("a row damaged in SharePoint", () => {
  it("is not written over and not added a second time; a restore repairs it", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx());
    const p = await ds.repo("parts").create({ ...part, desc_en: "Valve" } as never);
    const [item] = await client.read("SAP_Parts");
    await client.update("SAP_Parts", String(item!.ID), { data_json: '{"id": "SP-' });
    await expect(ds.repo("parts").update(p.id, { desc_en: "X" }, 1)).rejects.toBeInstanceOf(
      DamagedRecordError,
    );
    expect(await client.read("SAP_Parts")).toHaveLength(1);
    await new SharePointDriver(client).putMany("parts", [p as never]);
    expect(await client.read("SAP_Parts")).toHaveLength(1);
    expect((await ds.repo("parts").get(p.id))!.desc_en).toBe("Valve");
  });
});

describe("reading a list through the Power Apps SDK", () => {
  /** As SDK 1.6.0 does for SharePoint: only `top`, `filter` and `orderBy` count, no word about more rows. */
  function sharePoint(rows: number, cap = 5000) {
    const calls: string[] = [];
    sdk.client = {
      retrieveMultipleRecordsAsync: async (_source: string, options: object) => {
        const url = new URLSearchParams(convertOptionsToQueryString(options as never));
        calls.push(url.toString());
        const from = Number(/ID gt (\d+)/.exec(url.get("$filter") ?? "")?.[1] ?? 0);
        const top = Math.min(Number(url.get("$top") ?? 100), cap);
        const all = Array.from({ length: rows }, (_, i) => ({ ID: i + 1, app_id: `x${i + 1}` }));
        return { success: true, data: all.filter((r) => r.ID > from).slice(0, top) };
      },
    };
    return { calls, client: new PowerAppsListClient() };
  }

  it("gets every row, not only the first page", async () => {
    const { client, calls } = sharePoint(3552);
    const rows = await client.read("SAP_Suppliers");
    expect(new Set(rows.map((r) => r.ID)).size).toBe(3552);
    expect(calls).toHaveLength(5); // the last one makes sure that nothing follows
    expect(calls[0]).toContain("orderby=ID+asc");
  });

  it("also when SharePoint cuts the pages short on its own", async () => {
    expect(await sharePoint(3552, 100).client.read("SAP_Suppliers")).toHaveLength(3552);
    expect(await sharePoint(200, 100).client.read("SAP_Suppliers")).toHaveLength(200);
  });

  it("one record is one call", async () => {
    const { client, calls } = sharePoint(1);
    await client.read("SAP_Parts", { app_id: "SP-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("app_id+eq+%27SP-1%27");
  });

  it("an error page is an error, never an empty list", async () => {
    sdk.client = {
      retrieveMultipleRecordsAsync: async () => ({ success: true, data: { status: 429, message: "slow" } }),
    };
    await expect(new PowerAppsListClient().read("SAP_Parts")).rejects.toMatchObject({
      status: 429,
      transient: true,
    });
    sdk.client = {
      retrieveMultipleRecordsAsync: async () => ({ success: false, error: { status: 403, message: "no" } }),
    };
    await expect(new PowerAppsListClient().read("SAP_Parts")).rejects.toMatchObject({
      status: 403,
      transient: false,
    });
  });
});

describe("SharePoint is busy or the network drops", () => {
  const busy = () => new SharePointError("x", 503, "busy");
  function setup() {
    const inner = new MemoryListClient();
    const slept: number[] = [];
    const client = new RetryingListClient(inner, {
      waits: [1, 2, 3],
      sleep: async (ms) => {
        slept.push(ms);
      },
    });
    return { inner, client, slept };
  }

  it("a whole save goes through when every third call fails", async () => {
    const { inner, client, slept } = setup();
    let n = 0;
    inner.hook = () => {
      if (n++ % 3 === 0) throw busy();
    };
    const ds = createSharePointDataService(client, ctx());
    const p = await ds.repo("parts").create({ ...part, desc_en: "Valve" } as never);
    await ds.repo("parts").update(p.id, { desc_en: "Valve 2" }, 1);
    inner.hook = undefined;
    expect(slept.length).toBeGreaterThan(3);
    expect(await inner.read("SAP_Parts")).toHaveLength(1);
    expect(await inner.read("SAP_AuditLog")).toHaveLength(2);
  });

  it("an answer that got lost: the row is not added twice", async () => {
    const { inner, client } = setup();
    after(inner, "create", "SAP_Parts", async () => {
      throw busy(); // it was stored, only the answer did not arrive
    });
    after(inner, "create", FILES_LIST, async () => {
      throw busy();
    });
    const ds = createSharePointDataService(client, ctx());
    await ds.repo("parts").create(part as never);
    await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content: "AAAA" });
    expect(await inner.read("SAP_Parts")).toHaveLength(1);
    expect(await inner.read(FILES_LIST)).toHaveLength(1);
  });

  it("gives up after the last try, and does not repeat what cannot work", async () => {
    const { inner, client, slept } = setup();
    inner.hook = () => {
      throw busy();
    };
    await expect(client.read("SAP_Parts")).rejects.toThrow(/busy/);
    expect(slept).toEqual([1, 2, 3]);
    inner.hook = () => {
      throw new SharePointError("x", 403, "no rights");
    };
    await expect(client.read("SAP_Parts")).rejects.toThrow(/no rights/);
    expect(slept).toHaveLength(3);
  });

  it("deleting a row that the lost first try deleted is done", async () => {
    const { inner, client } = setup();
    const id = await inner.create("SAP_Parts", {});
    let n = 0;
    inner.remove = async () => {
      if (n++) throw new SharePointError("deleting", 404, "not found");
      throw busy();
    };
    await expect(client.remove("SAP_Parts", id)).resolves.toBeUndefined();
  });
});
