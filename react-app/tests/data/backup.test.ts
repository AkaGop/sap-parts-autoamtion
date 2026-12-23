import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { BACKUP_FORMAT, buildBackup, parseBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { ensureSeeded } from "../../src/seed/load-seed";
import { SMALL_SEED } from "../helpers/render-app";

let ds: DataService;
let clock = 0;
beforeEach(async () => {
  clock = 0;
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date(Date.UTC(2026, 11, 2, 10, 0, clock++)),
    user: () => "a@x.invalid",
  });
  await ensureSeeded(ds, async () => SMALL_SEED);
});

const withoutRestoreEntry = (b: Awaited<ReturnType<typeof buildBackup>>) => ({
  ...b.entities,
  audit: (b.entities.audit ?? []).filter((a) => a.action !== "restore"),
});

describe("backup and restore", () => {
  it("round trip: restore gives back exactly the data of the backup", async () => {
    await ds.repo("classes").create({ class_name: "ECL_B_99999999", keyword: "TEST", active: true });
    const backup = await buildBackup(ds, "a@x.invalid");
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);

    const cls = (await ds.repo("classes").all())[0]!;
    await ds.repo("classes").update(cls.id, { keyword: "CHANGED" }, cls.version);
    await ds.repo("users").create({ email: "late@x.invalid", name: "Late", roles: [], active: true });

    await restoreBackup(ds, (parsed as { ok: true; backup: typeof backup }).backup);
    const again = await buildBackup(ds, "a@x.invalid");
    expect(withoutRestoreEntry(again)).toEqual(backup.entities);
    const [entry] = await ds.repo("audit").all({ action: "restore" });
    expect(entry!.summary).toMatch(/Restored backup .* records/);
  });

  it("a backup of one storage restores in the other, both ways, with the files", async () => {
    const ctx = { now: () => new Date("2026-12-23T11:00:00Z"), user: () => "a@x.invalid" };
    const content = "PDF".repeat(50_000); // more than one piece in SharePoint
    await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", content });
    const read = (text: string) => {
      const r = parseBackup(text);
      if (!r.ok) throw new Error(r.issues.join());
      return r.backup;
    };
    const fromLocal = JSON.stringify(await buildBackup(ds, "a"));
    const lists = createSharePointDataService(new MemoryListClient(), ctx);
    await restoreBackup(lists, read(fromLocal));
    const fromLists = await buildBackup(lists, "a");
    expect(withoutRestoreEntry(fromLists)).toEqual(read(fromLocal).entities);
    expect(fromLists.entities.quotes![0]!.content).toBe(content);

    const back = createLocalDataService(new MemoryDriver(), ctx);
    await restoreBackup(back, read(JSON.stringify(fromLists)));
    expect(withoutRestoreEntry(await buildBackup(back, "a"))).toEqual(read(fromLocal).entities);
  });

  it.each([
    ["not JSON", "{oops", /not valid JSON/],
    ["wrong format", JSON.stringify({ format: "x" }), /not a backup of this app/],
    ["wrong version", JSON.stringify({ format: BACKUP_FORMAT, version: 9 }), /version 9/],
    [
      "no entities",
      JSON.stringify({ format: BACKUP_FORMAT, version: 1, created_at: "2026-01-01" }),
      /no data/,
    ],
  ])("refuses a file that is %s", (_n, text, msg) => {
    const r = parseBackup(text);
    expect(r.ok).toBe(false);
    expect((r as { issues: string[] }).issues.join(" ")).toMatch(msg);
  });

  it("refuses unknown lists, broken rows, duplicate ids and invalid values - with row numbers", async () => {
    const b = await buildBackup(ds, "a@x.invalid");
    const cls = b.entities.classes!;
    const bad = {
      ...b,
      entities: {
        ...b.entities,
        widgets: [],
        classes: [
          { ...cls[0]!, version: 0 },
          { ...cls[0]! },
          { ...cls[0]!, id: "x2", created_at: "yesterday" },
          { ...cls[0]!, id: "x3", class_name: null },
          "nope",
        ],
      },
    };
    const r = parseBackup(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    const text = (r as { issues: string[] }).issues.join("\n");
    expect(text).toMatch(/Unknown list "widgets"/);
    expect(text).toMatch(/row 1: version/);
    expect(text).toMatch(/row 2: id .* appears twice/);
    expect(text).toMatch(/row 3: created_at is not a date/);
    expect(text).toMatch(/row 4: .*required/i);
    expect(text).toMatch(/row 5: not a record/);
  });

  it("a backup from before a field was taken out is restored, and its records can be saved again", async () => {
    const quote = await ds.repo("quotes").create({ file_name: "old.pdf", kind: "pdf" } as never);
    const backup = JSON.parse(JSON.stringify(await buildBackup(ds, "a@x.invalid"))) as {
      entities: Record<string, Record<string, unknown>[]>;
    };
    backup.entities.quotes![0]!.file_ref = null;
    backup.entities.quotes![0]!.contact_person = "Somebody";
    backup.entities.roles![0]!.field_groups = [];
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed).toMatchObject({ ok: true });
    await restoreBackup(ds, (parsed as Extract<typeof parsed, { ok: true }>).backup);
    const back = (await ds.repo("quotes").get(quote.id))!;
    expect(back).not.toHaveProperty("contact_person");
    expect((await ds.repo("quotes").update(back.id, { quote_no: "A-1" }, back.version)).quote_no).toBe("A-1");
  });

  it("a failed check changes nothing", async () => {
    const before = await buildBackup(ds, "a@x.invalid");
    expect(parseBackup("{}").ok).toBe(false);
    expect((await buildBackup(ds, "a@x.invalid")).entities).toEqual(before.entities);
  });
});

describe("readable ids after restore", () => {
  it("skip ids that already exist", async () => {
    const { makeIdGenerator } = await import("../../src/services/ids");
    const driver = new MemoryDriver();
    await driver.putMany("parts", [{ id: "SP-2026-00001" }, { id: "SP-2026-00002" }]);
    const next = makeIdGenerator(driver, () => new Date("2026-05-01"));
    expect(await next("parts")).toBe("SP-2026-00003");
    expect(await next("parts")).toBe("SP-2026-00004");
  });
});
