/**
 * M11.4 Repeatable steps: SharePoint has no transactions. Each step that writes many rows is stopped before its 1st,
 * 2nd, 3rd ... write (the browser is closed there: nothing more gets through); doing it again must finish the job.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryListClient, SharePointError } from "../../src/repositories/sharepoint/list-client";
import { FILES_LIST } from "../../src/repositories/sharepoint/mapping";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { applyImport, previewImport } from "../../src/services/import-service";
import { deleteQuote } from "../../src/services/quote-service";
import { exportForSap, repairRuns } from "../../src/services/sap-export-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { renameRole } from "../../src/services/users-service";
import { startFresh } from "../../src/services/start-fresh-service";
import { cleanUpParts } from "../../src/services/work-data-service";
import { readyParts, sampleSeed } from "../sample/sample-db";

const NOW = new Date("2026-12-23T11:00:00Z");
const LATER = new Date("2026-12-23T13:00:00Z");
const me = "kelly@x.invalid";
const open = (client: MemoryListClient) =>
  createSharePointDataService(client, { now: () => NOW, user: () => me });
const input = { user: me, can: () => true, now: NOW };

/** Only what these steps need: the big reference lists would only make the test slow. */
let start: [string, [string, Record<string, unknown>][]][];
beforeAll(async () => {
  const client = new MemoryListClient();
  const ds = open(client);
  const seed = sampleSeed();
  const used = JSON.stringify(seed.entities.parts);
  for (const e of ["suppliers", "classes", "glossary", "supplierAliases", "charMap"] as const)
    seed.entities[e] = (seed.entities[e] ?? []).filter(
      (r, i) =>
        i < 5 ||
        Object.entries(r).some(([k, v]) => /^(class_name|supplier_no)$/.test(k) && used.includes(`"${v}"`)),
    ) as never;
  await ensureSeeded(ds, async () => seed);
  const q = await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content: "PDF1" });
  const base = { status: "to_fill", plant: "0230", sap_system: "C48", de_state: "empty", quote_id: q.id };
  for (const n of [1, 2]) {
    const p = await ds.repo("parts").create({ ...base, desc_en: `Quote part ${n}` } as never);
    await ds.repo("quoteLines").create({ quote_id: q.id, check: "OK", part_id: p.id } as never);
    await ds
      .repo("attachments")
      .create({ part_id: p.id, file_name: "x.png", kind: "photo", size: 3, content: "PNG" } as never);
  }
  for (const [i, p] of (await ds.repo("parts").all({ status: "to_fill" })).entries())
    if (i < 2 && p.quote_id !== q.id) await ds.repo("parts").update(p.id, { quote_id: "Q-gone" }, p.version);
  start = [...client.lists].map(([k, v]) => [k, [...v] as never]);
}, 30_000);

function copy(): MemoryListClient {
  const client = new MemoryListClient();
  for (const [list, items] of structuredClone(start)) client.lists.set(list, new Map(items as never));
  (client as unknown as { nextId: number }).nextId = 1_000_000;
  return client;
}

/** Runs `step` stopped at every write; then `again` with a new browser; then `check`. */
async function stopEverywhere(
  step: (ds: DataService) => Promise<unknown>,
  again: (ds: DataService) => Promise<unknown>,
  check: (ds: DataService, client: MemoryListClient, stoppedAt: number) => Promise<void>,
) {
  const whole = copy();
  let writes = 0;
  whole.hook = (op) => {
    if (op !== "read") writes++;
  };
  await step(open(whole));
  whole.hook = undefined;
  await check(open(whole), whole, 0);
  expect(writes).toBeGreaterThan(2);
  for (let at = 1; at <= writes; at++) {
    const client = copy();
    let n = 0;
    client.hook = (op) => {
      if (op !== "read") n++;
      if (n >= at) throw new SharePointError("x", 403, "closed");
    };
    await expect(step(open(client)), `stopped at write ${at}`).rejects.toThrow();
    client.hook = undefined;
    await again(open(client));
    await check(open(client), client, at);
  }
}

/** No file piece without its row, no two rows with the same id. */
async function tidy(client: MemoryListClient) {
  const later = new SharePointDriver(client, { clock: () => Date.now() + 2 * 3_600_000 });
  await later.cleanUp();
  for (const p of await client.read(FILES_LIST)) {
    const [table, id] = String(p.file_key).split("/");
    expect(await later.get(table!, id!), String(p.file_key)).not.toBeNull();
  }
  for (const [list, items] of client.lists) {
    const ids = [...items.values()].map((i) => i.app_id).filter(Boolean);
    expect(new Set(ids).size, list).toBe(ids.length);
  }
}

describe("stopped at every write, then done again", () => {
  it("text file for SAP: a part is never in a file and Ready for SAP at the same time", async () => {
    const send = async (ds: DataService) => {
      const parts = (await readyParts(ds, "P50")).slice(0, 2);
      return exportForSap(ds, { ...input, system: "P50", partIds: parts.map((p) => p.id) });
    };
    await stopEverywhere(
      send,
      async (ds) => {
        // before the repair already: a run with a file has all its parts
        for (const h of await ds.repo("handovers").all())
          if (h.size)
            for (const id of h.part_ids as string[])
              expect((await ds.repo("parts").get(id))!.status).toBe("in_handover");
        await repairRuns(ds, { can: () => true, now: LATER });
        // (some sample parts were sent before, their run is not in the sample)
        const waiting = (await ds.repo("parts").all({ status: "in_handover" })).filter(
          (p) => p.modified_by === me && p.version > 1 && p.handover_batch_id,
        );
        for (const p of waiting)
          expect((await ds.repo("handovers").get(p.handover_batch_id!))!.content).toBeTruthy();
        if (!waiting.length)
          await exportForSap(ds, {
            ...input,
            now: LATER,
            system: "P50",
            partIds: (await readyParts(ds, "P50")).slice(0, 2).map((p) => p.id),
          });
      },
      async (ds, client) => {
        const runs = await ds.repo("handovers").all();
        expect(runs).toHaveLength(1);
        expect(await ds.repo("parts").count({ handover_batch_id: runs[0]!.id })).toBe(2);
        await tidy(client);
      },
    );
  });

  it("a run that is being made now is left alone", async () => {
    const ds = open(copy());
    const [p] = await readyParts(ds, "P50");
    const h = await ds.repo("handovers").create({
      sap_system: "P50",
      part_ids: [p!.id],
      file_name: "x.txt",
      exported_by: me,
      exported_at: NOW.toISOString(),
    });
    await ds.repo("parts").update(p!.id, { status: "in_handover", handover_batch_id: h.id }, p!.version);
    expect(await repairRuns(ds, { can: () => true, now: new Date(NOW.getTime() + 60_000) })).toBe(0);
    expect(await repairRuns(ds, { can: () => false, now: LATER })).toBe(0);
    expect(await repairRuns(ds, { can: () => true, now: LATER })).toBe(1);
    expect((await ds.repo("parts").get(p!.id))!.status).toBe("ready_for_sap");
  });

  it("delete a quote", async () => {
    const del = async (ds: DataService) => {
      for (const q of await ds.repo("quotes").all()) await deleteQuote(ds, q, input);
    };
    await stopEverywhere(del, del, async (ds, client) => {
      for (const e of ["quotes", "quoteLines", "attachments"] as const)
        expect(await ds.repo(e).all(), e).toEqual([]);
      expect((await ds.repo("parts").all()).filter((p) => p.desc_en?.startsWith("Quote part"))).toEqual([]);
      await tidy(client);
    });
  });

  it("clean up, and start fresh", async () => {
    const clean = (ds: DataService) => cleanUpParts(ds, () => true);
    await stopEverywhere(clean, clean, async (ds, client) => {
      const known = new Set((await ds.repo("quotes").all()).map((q) => q.id));
      for (const p of await ds.repo("parts").all())
        expect(p.status === "created" || p.status === "cancelled" || known.has(p.quote_id ?? "")).toBe(true);
      await tidy(client);
    });
    // no part in P50 yet (the sample has some), otherwise it is refused
    const parts = start.find(([list]) => list === "SAP_Parts")![1];
    for (const [, item] of parts)
      item.data_json = String(item.data_json).replace('"sap_system":"P50"', '"sap_system":"C48"');
    const all = async (ds: DataService) =>
      startFresh(ds, { typed: "START FRESH", backup: await buildBackup(ds, me), user: me, now: NOW });
    await stopEverywhere(all, all, async (ds, client) => {
      expect(await client.read(FILES_LIST)).toEqual([]);
      expect(await ds.repo("audit").count()).toBe(1);
      for (const e of ["parts", "quotes", "quoteLines", "attachments", "handovers"] as const)
        expect(await ds.repo(e).count(), e).toBe(0);
    });
  }, 60_000);

  it("import a reference list", async () => {
    const file = {
      name: "rates.txt",
      bytes: new TextEncoder().encode("USD=0.95\nGBP=1.2\nCHF=1.1\nJPY=0.006"),
    };
    const imp = async (ds: DataService) =>
      applyImport(ds, await previewImport(ds, "exchangeRates", file), { deleteMissing: true });
    await stopEverywhere(imp, imp, async (ds, client) => {
      const rates = await ds.repo("exchangeRates").all();
      expect(rates.map((r) => r.currency).sort()).toEqual(["CHF", "GBP", "JPY", "USD"]);
      await tidy(client);
    });
  });

  it("rename a role: nobody is ever without their role", async () => {
    const rename = async (ds: DataService) => {
      const role = (await ds.repo("roles").all()).find((r) => r.name === "Requester");
      if (role) await renameRole(ds, role, "Buyer");
    };
    const rolesOf = async (ds: DataService) => {
      const names = new Set((await ds.repo("roles").all()).map((r) => r.name));
      const users = await ds.repo("users").all();
      return users.map((u) => u.roles.filter((r) => names.has(r)).length);
    };
    const before = await rolesOf(open(copy()));
    await stopEverywhere(
      rename,
      async (ds) => {
        expect((await rolesOf(ds)).every((n, i) => n >= before[i]!)).toBe(true);
        await rename(ds);
      },
      async (ds) => {
        expect((await ds.repo("roles").all()).map((r) => r.name)).toContain("Buyer");
        expect(await rolesOf(ds)).toEqual(before);
      },
    );
  });
});

it("restore: stopped on the way, the same backup again gives exactly the backup", async () => {
  const source = open(copy());
  const backup = await buildBackup(source, me, NOW);
  for (const e of Object.keys(backup.entities) as (keyof typeof backup.entities)[])
    if (!["parts", "quotes", "users", "roles"].includes(e)) backup.entities[e] = [];
  const target = () => {
    const client = copy();
    return client;
  };
  for (const at of [1, 2, 7, 20, 45]) {
    const client = target();
    let n = 0;
    client.hook = (op) => {
      if (op !== "read" && ++n >= at) throw new SharePointError("x", 403, "closed");
      if (n >= at) throw new SharePointError("x", 403, "closed");
    };
    await expect(restoreBackup(open(client), backup)).rejects.toThrow();
    client.hook = undefined;
    await restoreBackup(open(client), backup);
    const got = await buildBackup(open(client), me, NOW);
    for (const e of ["parts", "quotes", "users", "roles", "quoteLines"] as const)
      expect(got.entities[e], `${e}, stopped at ${at}`).toEqual(backup.entities[e]);
    await tidy(client);
  }
}, 30_000);
