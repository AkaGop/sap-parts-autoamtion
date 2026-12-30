/** M15.1 the check against SAP (decision 122): MB52 list next to the parts. It finds, it never changes. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Rows } from "../../src/domain/reference-parsers";
import {
  compareWithSap,
  daysSince,
  findTable,
  KEPT_RUNS,
  matnrKey,
  readSapList,
  sapNumber,
  type CheckPart,
  type SapMaterial,
} from "../../src/domain/sap-check";
import type { Permission } from "../../src/domain/permissions";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { writeExport } from "../../src/services/export-service";
import { openSapList, runSapCheck, SAP_CHECK_KEY, sapChecks } from "../../src/services/sap-check-service";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { sampleSeed } from "../sample/sample-db";

const HEAD = [
  "Material",
  "Plant",
  "Storage Location",
  "Material Description",
  "Unrestricted",
  "In Quality Insp.",
  "Blocked",
  "Value Unrestricted",
  "Currency",
  "Material Group",
];
const row = (
  matnr: string,
  text: string,
  qty = 0,
  value = 0,
  loc = "023E",
  plant = "0230",
  group = "3602",
) => [matnr, plant, loc, text, qty, 0, 0, value, "EUR", group];
const list = (rows: Rows) => readSapList(rows, findTable(rows)!, "0230");
const part = (id: string, status: string, more: Partial<CheckPart> = {}): CheckPart => ({
  id,
  status,
  sap_system: "P50",
  ...more,
});
const material = (matnr: string, description: string, more: Partial<SapMaterial> = {}): SapMaterial => ({
  matnr,
  description,
  group: "",
  locations: ["023E"],
  stock: 0,
  value: 0,
  currency: "EUR",
  price: null,
  deleted: false,
  ...more,
});

describe("reading the list", () => {
  it("finds the header below a title, in English and in German", () => {
    expect(findTable([["Stock list"], [], HEAD])).toMatchObject({
      headerRow: 2,
      map: { matnr: 0, plant: 1, location: 2, description: 3, value: 7, currency: 8, group: 9 },
    });
    expect(findTable([["Material", "Werk", "LOrt", "Materialkurztext", "Frei verwendbar"]])!.map).toEqual({
      matnr: 0,
      plant: 1,
      location: 2,
      description: 3,
      unrestricted: 4,
    });
    expect(
      findTable([
        ["a", "b"],
        [1, 2],
      ]),
    ).toBeNull();
  });

  it("reads numbers as SAP and Excel write them", () => {
    const seen = [12.5, "1,234.50", "1.234,50", "1,5", "12,345", "3.00-", "-4", "", null, "x"].map(sapNumber);
    expect(seen).toEqual([12.5, 1234.5, 1234.5, 1.5, 12345, -3, -4, 0, 0, 0]);
    expect(["000000006022790", 6022790, " 6022790 ", "0"].map(matnrKey)).toEqual([
      "6022790",
      "6022790",
      "6022790",
      "0",
    ]);
  });

  it("adds up the storage locations; totals and other plants are left out", () => {
    const got = list([
      HEAD,
      row("000000000100", "Valve", 2, 20),
      row("100", "Valve", 3, 30, "0001"),
      row("200", "Pump", 0, 0),
      row("300", "Belt", 1, 1, "0001", "0100"),
      ["", "", "", "", 5, 0, 0, 50, "EUR", ""],
      ["Total", "", "", "", 5, 0, 0, 50, "EUR", ""],
    ]);
    expect(got.otherPlants).toBe(1);
    expect(got.materials).toMatchObject([
      { matnr: "100", stock: 5, value: 50, price: 10, locations: ["023E", "0001"], deleted: false },
      { matnr: "200", stock: 0, price: null },
    ]);
  });

  it("a material is deleted only when every storage location says so", () => {
    const head = ["Material", "Material Description", "DF stor. loc. level"];
    const got = list([head, ["1", "a", "X"], ["1", "a", ""], ["2", "b", "X"]]);
    expect(got.materials.map((m) => m.deleted)).toEqual([false, true]);
  });
});

describe("comparing", () => {
  const parts = [
    part("ok", "created", {
      sap_matnr: "0100",
      desc_en: "Valve 5/2, G1/8",
      material_group: "3602 - Pneumatics",
    }),
    part("gone", "created", { sap_matnr: "101", desc_en: "Pump" }),
    part("deleted", "created", { sap_matnr: "102", desc_en: "Belt" }),
    part("other", "created", { sap_matnr: "103", desc_en: "Motor", material_group: "3601" }),
    part("german", "created", { sap_matnr: "104", desc_en: "Filter", desc_de: "Filtereinsatz" }),
    part("sent", "in_handover", { desc_en: "Gripper  10 mm" }),
    part("refused", "ready_for_sap", { desc_en: "Sensor", handover_batch_id: "HO-1" }),
    part("new", "ready_for_sap", { desc_en: "Spring" }),
    part("test", "created", { sap_matnr: "999", sap_system: "C48" }),
  ];
  const r = compareWithSap(
    [
      material("100", "VALVE 5/2 G1/8", { group: "3602" }),
      material("102", "Belt", { deleted: true }),
      material("103", "Gear motor", { group: "3605" }),
      material("104", "Filtereinsatz"),
      material("200", "GRIPPER 10 MM"),
      material("201", "Sensor"),
      material("202", "Spring"),
      material("203", "Known from the master list"),
    ],
    parts,
    ["000203", null],
  );

  it("created here, but not in SAP or marked for deletion", () => {
    expect(r.missing.map((x) => [x.part.id, x.deleted])).toEqual([
      ["gone", false],
      ["deleted", true],
    ]);
  });
  it("different, field by field; capitals, signs and the language of the list do not count", () => {
    expect(r.different.map((x) => [x.part.id, x.field, x.app, x.sap])).toEqual([
      ["other", "description", "Motor", "Gear motor"],
      ["other", "group", "3601", "3605"],
    ]);
  });
  it("sent or refused, but SAP has it; a part that never went to SAP is not named", () => {
    expect(r.waiting.map((x) => [x.part.id, x.material.matnr])).toEqual([
      ["sent", "200"],
      ["refused", "201"],
    ]);
  });
  it("only in SAP: not a part, not in the master list, not deleted", () => {
    expect(r.unknown.map((m) => m.matnr)).toEqual(["200", "201", "202"]);
    expect(r.stock.map((x) => x.part.id)).toEqual(["ok", "other", "german"]);
    expect(r.incomplete).toBe(false);
  });
  it("says so when the list was probably cut", () => {
    expect(compareWithSap([material("1", "x")], parts, []).incomplete).toBe(true);
  });
});

describe("the service", () => {
  let ds: DataService;
  const driver = () => new MemoryDriver();
  let store = driver();
  const now = new Date("2026-12-23T10:00:00Z");
  const input = { user: "k@x.invalid", now };
  const as = (can: (p: Permission) => boolean) =>
    createLocalDataService(store, { now: () => now, user: () => input.user, can });
  const xlsx = (rows: (string | number)[][]) =>
    writeExport({
      kind: "xlsx",
      fileName: "x.xlsx",
      sheets: [
        { name: "Sheet1", header: rows[0] as string[], widths: rows[0]!.map(() => 10), rows: rows.slice(1) },
      ],
    });
  const tabs = (rows: (string | number)[][]) =>
    new TextEncoder().encode(rows.map((r) => r.join("\t")).join("\r\n"));

  beforeEach(async () => {
    store = driver();
    ds = as(() => true);
    await ensureSeeded(ds, async () => sampleSeed());
  });

  it("reads Excel and text, keeps the figures and changes no part", async () => {
    const before = await ds.repo("parts").all();
    const rows = [HEAD, row("77", "Only in SAP", 2, 10)];
    for (const bytes of [await xlsx(rows), tabs(rows)]) {
      const opened = await openSapList(ds, "mb52.xlsx", bytes);
      expect(opened.open).toEqual([]);
      const report = await runSapCheck(ds, opened, {}, input);
      expect(report.run).toMatchObject({ materials: 1, unknown: 1, file: "mb52.xlsx", by: input.user });
      expect(report.run.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(await sapChecks(ds)).toHaveLength(2);
    expect(await ds.repo("parts").all()).toEqual(before);
  });

  it("unknown headers: the chosen columns are remembered", async () => {
    const bytes = tabs([
      ["Artikel", "Bezeichnung"],
      ["77", "Valve"],
    ]);
    const opened = await openSapList(ds, "a.txt", bytes);
    expect(opened.open).toEqual(["matnr", "description"]);
    await expect(runSapCheck(ds, opened, { matnr: 0 }, input)).rejects.toThrow(/Choose the columns/);
    await runSapCheck(ds, opened, { matnr: 0, description: 1 }, input);
    expect((await openSapList(ds, "b.txt", bytes)).open).toEqual([]);
  });

  it("refuses what is no list, and says why", async () => {
    const no = (bytes: Uint8Array) => expect(openSapList(ds, "x", bytes)).rejects;
    await no(new TextEncoder().encode("hello")).toThrow(/cannot be read/);
    await no(new Uint8Array([0xd0, 0xcf, 0x11])).toThrow(/old Excel file/);
    await no(new Uint8Array(50 * 1024 * 1024 + 1)).toThrow(/larger than 50 MB/);
    const open = (rows: (string | number)[][]) => openSapList(ds, "x", tabs(rows));
    await expect(
      runSapCheck(ds, await open([HEAD, row("1", "a", 0, 0, "1", "0100")]), {}, input),
    ).rejects.toThrow(/no material of plant 0230/);
    await expect(runSapCheck(ds, await open([HEAD]), {}, input)).rejects.toThrow(/no material numbers/);
    expect(await sapChecks(ds)).toEqual([]);
  });

  it("reads the text files of SAP with umlauts, in both encodings", async () => {
    const text = "Material\tMaterialkurztext\r\n1\tHülse";
    const ansi = Uint8Array.from(text, (c) => c.charCodeAt(0));
    const wide = new Uint8Array([
      0xff,
      0xfe,
      ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]),
    ]);
    for (const bytes of [ansi, wide])
      expect((await openSapList(ds, "x", bytes)).rows[1]).toEqual(["1", "Hülse"]);
  });

  it("needs its own right and keeps the last 60 checks", async () => {
    const opened = await openSapList(ds, "a", tabs([HEAD, row("1", "a")]));
    await expect(
      runSapCheck(
        as((p) => p !== "sap.check"),
        opened,
        {},
        input,
      ),
    ).rejects.toThrow(/right/);
    const only = as((p) => p === "sap.check");
    const { run } = await runSapCheck(only, opened, {}, input);
    const [kept] = await ds.repo("settings").all({ key: SAP_CHECK_KEY });
    await ds
      .repo("settings")
      .update(kept!.id, { value: { runs: Array(KEPT_RUNS).fill(run), columns: {} } }, kept!.version);
    await runSapCheck(ds, { ...opened, file: { ...opened.file, name: "newest" } }, {}, input);
    const runs = await sapChecks(ds);
    expect(runs).toHaveLength(KEPT_RUNS);
    expect(runs[0]!.file).toBe("newest");
    expect(daysSince(run.at, new Date("2027-01-26T11:00:00Z"))).toBe(34);
  });

  it("two people at the same moment (SharePoint): both checks are kept", async () => {
    const client = new MemoryListClient();
    const person = () =>
      createSharePointDataService(client, { now: () => now, user: () => input.user, can: () => true });
    const [one, two] = [person(), person()];
    const opened = await openSapList(one, "a", tabs([HEAD, row("1", "a")]));
    await runSapCheck(one, opened, {}, input);
    // the other one saves after this one read the row
    const settings = one.repo("settings");
    const update = settings.update.bind(settings);
    let tries = 0;
    const slow = { ...one, repo: (e: "settings") => (e === "settings" ? late : one.repo(e)) } as DataService;
    const late = {
      all: settings.all.bind(settings),
      update: async (...args: Parameters<typeof update>) => {
        if (!tries++) await runSapCheck(two, opened, {}, input);
        return update(...args);
      },
    };
    await runSapCheck(slow, opened, {}, input);
    one.refresh();
    expect(await sapChecks(one)).toHaveLength(3);
    expect(tries).toBe(2);
  });
});
