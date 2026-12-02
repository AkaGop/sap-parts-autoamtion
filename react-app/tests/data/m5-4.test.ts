/** M5.4: master spare part list - Python build_entry parity, automatic row on Created, export (decision 66). */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildEntry,
  manufacturerFromUseFor,
  MASTER_LAYOUT,
  masterNum,
  type MasterEntry,
} from "../../src/domain/master-list";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { readWorkbook } from "../../src/services/excel-read";
import {
  buildMasterWorkbook,
  exportMasterList,
  listMaster,
  updatePeopleFields,
} from "../../src/services/masterlist-service";
import { exportCandidates } from "../../src/services/sap-export-service";
import { enterSapNumber } from "../../src/services/sap-results-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";

const root = resolve(import.meta.dirname, "../..");
const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const py = JSON.parse(readFileSync(resolve(root, "tests/fixtures/python/master_list.json"), "utf8")) as {
  parts: Record<string, unknown>[];
  cases: { ctx: string; part: number; entry: MasterEntry }[];
  nums: [unknown, number | null][];
  use_for: [string, string, string, string][];
  compat: null | {
    first: string;
    again: string;
    rows: number;
    last_item: number;
    last_sap: string;
    layout: boolean;
  };
};
const SAMPLE = resolve(root, "tests/fixtures/export/master_list_sample.xlsx");
const today = new Date(2026, 11, 3, 12);
const all = () => true;
let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

function toRow(p: Record<string, unknown>): Record<string, unknown> {
  const s = (k: string) => (p[k] === null || p[k] === undefined ? "" : p[k]);
  return {
    desc_en: s("desc_en"),
    desc_de: s("desc_de"),
    base_uom: s("base_uom"),
    material_group: s("material_group"),
    class_name: s("class_name"),
    manufacturer_name: s("manufacturer_name"),
    mfr_part_no: s("mfr_part_no"),
    manufacturer_no: s("manufacturer_no"),
    country_origin: s("country_origin"),
    reorder_point: s("reorder_point"),
    planned_deliv_time: s("planned_deliv_time"),
    part_category: s("part_category"),
    price: s("price"),
    moq: s("moq"),
    lines: s("use_for"),
    machine: s("machine"),
    src_desc: s("src_desc"),
    src_mfr_part: s("src_mfr_part"),
    src_qty: s("src_qty"),
    mnt_engineer: s("mnt_engineer"),
    src_ref: s("src_ref"),
  };
}

describe("parity with Python master_list.py", () => {
  const suppliers = new Map(seed.entities.suppliers!.map((s) => [s.supplier_no, s.name]));
  const ctxs = {
    default: {
      sapUser: "SAPUSER1",
      system: "P50",
      useFor: "DSM",
      version: "app",
      windowsUser: "winuser",
      today: "2026-12-02",
    },
    names: {
      machineNames: "TCM=TCM Corp;HIRATA=Hirata;MIRLE=Mirle",
      sapUser: "",
      system: "C48",
      useFor: "",
      version: "",
      windowsUser: "",
      today: "2026-01-05",
    },
  };

  it.each(py.cases.map((c) => [`${c.ctx} part ${c.part}`, c] as const))("build_entry %s", (_n, c) => {
    const ctx = ctxs[c.ctx as keyof typeof ctxs];
    const got = buildEntry(toRow(py.parts[c.part]!), `60230${String(c.part).padStart(2, "0")}`, {
      ...ctx,
      supplierName: (no) => suppliers.get(no) ?? "",
    });
    expect(got).toEqual(c.entry);
  });

  it("_num", () => {
    for (const [v, want] of py.nums) expect([v, masterNum(v)]).toEqual([v, want]);
  });

  it("manufacturer_from_use_for", () => {
    for (const [m, l, s, want] of py.use_for)
      expect(
        manufacturerFromUseFor(
          m,
          l,
          s || "HIRATA MAG=Hirata;HIRATA=Hirata;TECHSENSE=Techsense;TCM=TCM;MIRLE=Mirle",
        ),
      ).toBe(want);
  });
});

describe("automatic row when a part is created", () => {
  it("adds P50 parts with the next item number, once", async () => {
    const [a, b] = (await exportCandidates(ds, "P50")).parts;
    await enterSapNumber(ds, a!.id, "6023001", { user: "kelly@x.invalid", can: all, now: today });
    await enterSapNumber(ds, b!.id, "6023002", { user: "kelly@x.invalid", can: all, now: today });
    const rows = await listMaster(ds);
    expect(rows.map((r) => [r.item_no, r.sap_matnr, r.part_id])).toEqual([
      [1, "6023001", a!.id],
      [2, "6023002", b!.id],
    ]);
    expect(rows[0]).toMatchObject({
      supplier_description: a!.desc_en,
      supplier_part_no: a!.mfr_part_no,
      currency: "EUR",
      date: "2026-12-03",
      sap_created_by: "kelly@x.invalid",
      sap_system: "P50",
    });
    const audit = await ds.repo("audit").all({ record_id: a!.id } as never);
    expect(audit.some((x) => /master list: added \(item 1\)/.test(x.summary ?? ""))).toBe(true);
  });

  it("only for the systems in the setting", async () => {
    const c48 = (await exportCandidates(ds, "C48")).parts[0]!;
    await enterSapNumber(ds, c48.id, "6023003", { user: "u", can: all, now: today });
    expect(await listMaster(ds)).toHaveLength(0);
    const audit = await ds.repo("audit").all({ record_id: c48.id } as never);
    expect(audit.some((x) => /system C48 is not in master_list_systems/.test(x.summary ?? ""))).toBe(true);
    await saveSetting(ds, "masterList.systems", ["P50", "C48"], await loadSettings(ds));
    const p50 = (await exportCandidates(ds, "P50")).parts[0]!;
    await enterSapNumber(ds, p50.id, "6023004", { user: "u", can: all, now: today });
    expect((await listMaster(ds)).map((r) => r.sap_matnr)).toEqual(["6023004"]);
  });

  it("people fill their columns (right masterlist.edit)", async () => {
    const p = (await exportCandidates(ds, "P50")).parts[0]!;
    await enterSapNumber(ds, p.id, "6023005", { user: "u", can: all, now: today });
    const [row] = await listMaster(ds);
    await expect(updatePeopleFields(ds, row!, { comments: "x" }, () => false)).rejects.toThrow(/cannot edit/);
    const saved = await updatePeopleFields(ds, row!, { comments: " Keep dry ", sap_matnr: "1" }, all);
    expect(saved.comments).toBe("Keep dry");
    expect(saved.sap_matnr).toBe("6023005");
  });
});

describe("Export to Excel", () => {
  it("writes the master layout with a versioned name", async () => {
    for (const [i, p] of (await exportCandidates(ds, "P50")).parts.entries())
      await enterSapNumber(ds, p.id, `602300${i + 6}`, { user: "u", can: all, now: today });
    const first = await exportMasterList(ds, today);
    expect(first.fileName).toBe("Spare_Part_Master_List_HTB3_2026-12-03_v1.xlsx");
    expect((await exportMasterList(ds, today)).fileName).toMatch(/_v2\.xlsx$/);
    const wb = await readWorkbook(first.bytes);
    expect(Object.keys(wb)).toEqual(["Spare Parts List", "Columns (tool)"]);
    expect(wb["Spare Parts List"]![0]).toEqual(MASTER_LAYOUT.map(([h]) => h));
    expect(wb["Spare Parts List"]!.slice(1).map((r) => r[0])).toEqual([1, 2]);
    expect(wb["Spare Parts List"]![1]![17]).toBe("2026-12-03");
    if (process.env.UPDATE_FIXTURES) {
      mkdirSync(dirname(SAMPLE), { recursive: true });
      writeFileSync(SAMPLE, first.bytes);
    }
    expect(await readWorkbook(readFileSync(SAMPLE))).toEqual(wb);
  });

  it("Python append_to_excel keeps adding to the exported file (tools/python-parity/gen_master_list.py)", async () => {
    expect(existsSync(SAMPLE)).toBe(true);
    expect(py.compat).toMatchObject({
      first: "added to the master list (row 4)",
      again: "already in the master list (row 4)",
      rows: 4,
      last_item: 3,
      last_sap: "6029999",
      layout: true,
    });
    expect((await buildMasterWorkbook([])).length).toBeGreaterThan(0);
  });
});
