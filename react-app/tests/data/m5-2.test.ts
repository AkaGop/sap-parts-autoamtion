/** M5.2: Export for SAP - hand-over batch, the filled SP_input_template, compatibility with Python (decision 64). */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { defaultsRows, exportFileName, exportProblem, exportRow } from "../../src/domain/sap-export";
import { TEMPLATE_COLUMNS } from "../../src/domain/sap-template";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ValidationError } from "../../src/repositories/errors";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { readWorkbook } from "../../src/services/excel-read";
import {
  exportCandidates,
  exportForSap,
  handoverFile,
  listHandovers,
} from "../../src/services/sap-export-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";

const root = resolve(import.meta.dirname, "../..");
const seed = JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const templateBytes = readFileSync(resolve(root, "../samples/reference/SP_input_template.xlsx"));
const template = async () => new Uint8Array(templateBytes);
const SAMPLE = resolve(root, "tests/fixtures/export/SP_input_sample.xlsx");
const PY = resolve(root, "tests/fixtures/python/sap_export.json");
const today = new Date(2026, 11, 2, 12);
const all = () => true;
let ds: DataService;
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(seed));
});

async function exportP50() {
  const { parts } = await exportCandidates(ds, "P50");
  return exportForSap(ds, {
    system: "P50",
    partIds: parts.map((p) => p.id),
    user: "kelly@x.invalid",
    can: all,
    now: today,
    template,
  });
}

describe("export rules", () => {
  it("names the file from the setting", () => {
    const d = new Date("2026-12-02T10:00:00Z");
    expect(exportFileName("SP_input_{date}_{system}.xlsx", { date: d, system: "P50", batch: "HO-1" })).toBe(
      "SP_input_2026-12-02_P50.xlsx",
    );
    expect(exportFileName("{batch} {system}", { date: d, system: "C48", batch: "HO-2026-00001" })).toBe(
      "HO-2026-00001 C48.xlsx",
    );
    expect(exportFileName("", { date: d, system: "C48", batch: "x" })).toBe("SP_input_2026-12-02_C48.xlsx");
  });

  it("refuses parts of another status or system", () => {
    const p = { id: "SP-1", status: "ready_for_sap", sap_system: "P50" };
    expect(exportProblem(p, "P50", [])).toBe("");
    expect(exportProblem({ ...p, status: "to_fill" }, "P50", [])).toMatch(/not Ready for SAP/);
    expect(exportProblem(p, "C48", [])).toMatch(/is for P50, the batch is for C48/);
    expect(exportProblem(p, "P50", ["C48"])).toMatch(/P50 is not allowed for export/);
  });

  it("writes Defaults from the profile with the batch system as allowed_systems", () => {
    const rows = defaultsRows(
      { plant: { value: "0230", note: "Org" }, master_list_systems: { value: ["P50", "C48"] } },
      "C48",
    );
    expect(rows).toEqual([
      { setting: "plant", value: "0230", note: "Org" },
      { setting: "master_list_systems", value: "P50, C48", note: "" },
      { setting: "allowed_systems", value: "C48", note: "Set by Export for SAP (this batch)" },
    ]);
  });

  it("maps a part to the template headers", () => {
    const row = exportRow(
      {
        id: "SP-2026-00001",
        desc_en: "Sensor",
        material_group: "3607",
        price: 12.5,
        use_for: "DSM; ECP",
        military: false,
        create_anyway: true,
        extra_chars: { Colour: "red" },
      },
      (c) => (c === "3607" ? "Measur./control tech" : ""),
    );
    expect(row["Create (Y/N)"]).toBe("Y");
    expect(row["Material group (36..)"]).toBe("3607 - Measur./control tech");
    expect(row["Moving price"]).toBe(12.5);
    expect(row["Use for (lines), e.g. DSM; ECP; FET or HIRATA MAG or N/A"]).toBe("DSM; ECP");
    expect(row["Create even if found in SAP (Y)"]).toBe("Y");
    expect(row["Extra characteristics (Descr=Value; ...)"]).toBe("Colour=red");
    expect(row["Military good (Y/N)"]).toBeNull();
    expect(row["Source (quote / spare part list)"]).toBe("SP-2026-00001");
    expect(Object.keys(row)).not.toContain("SAP Material No");
  });
});

describe("Export for SAP", () => {
  it("creates a batch, keeps the file and moves the parts to In hand-over", async () => {
    const res = await exportP50();
    expect(res.fileName).toBe("SP_input_2026-12-02_P50.xlsx");
    expect(res.handover.part_ids).toHaveLength(2);
    expect(res.handover.exported_by).toBe("kelly@x.invalid");
    for (const id of res.handover.part_ids as string[]) {
      const p = (await ds.repo("parts").get(id))!;
      expect(p.status).toBe("in_handover");
      expect(p.handover_batch_id).toBe(res.handover.id);
    }
    const list = await listHandovers(ds);
    expect(list[0]!.id).toBe(res.handover.id);
    expect(list[0]!.content).toBeNull();
    const file = await handoverFile(ds, res.handover.id);
    expect(file.bytes).toEqual(res.bytes);
    const audit = await ds.repo("audit").all({ record_id: res.handover.part_ids[0] } as never);
    expect(audit.some((a) => a.action === "transition" && /In hand-over/.test(a.summary ?? ""))).toBe(true);
    expect((await exportCandidates(ds, "P50")).parts).toHaveLength(0);
  });

  it("fills the template: headers, rows, Defaults, sheets and dropdowns", async () => {
    const res = await exportP50();
    const wb = await readWorkbook(res.bytes);
    expect(Object.keys(wb)).toEqual([
      "How to use",
      "Parts",
      "Defaults",
      "CharMap",
      "Classes",
      "Material groups",
      "Use for list",
    ]);
    const tpl = await readWorkbook(templateBytes);
    expect(wb.Parts![0]).toEqual(tpl.Parts![0]);
    const header = wb.Parts![0]!.map(String);
    for (const c of TEMPLATE_COLUMNS) expect(header).toContain(c.header);
    const at = (h: string) => header.indexOf(h);
    const rows = wb
      .Parts!.slice(1)
      .filter((r) => r.some((v, i) => v !== null && i !== at("Class meaning (auto)")));
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r[at("Create (Y/N)")])).toEqual(["Y", "Y"]);
    expect(
      rows.every((r) => r[at("SAP Material No")] === null || r[at("SAP Material No")] === undefined),
    ).toBe(true);
    const defaults = Object.fromEntries(wb.Defaults!.slice(1).map((r) => [r[0], r[1]]));
    expect(defaults.plant).toBe("0230");
    expect(defaults.allowed_systems).toBe("P50");
    expect(wb.Classes!.length - 1).toBe(seed.entities.classes!.filter((c) => c.active !== false).length);
    expect(wb["Material groups"]![1]).toEqual(["3601 - Drive element", "3601", "Drive element"]);

    const x = new ExcelJS.Workbook();
    await x.xlsx.load(res.bytes as unknown as ArrayBuffer);
    expect(x.subject).toBe(res.handover.id);
    const ws = x.getWorksheet("Parts")!;
    expect(ws.views[0]).toMatchObject({ state: "frozen", xSplit: 2, ySplit: 1 });
    expect(ws.getCell("A1").fill).toMatchObject({ fgColor: { argb: "FFC00000" } });
    expect((ws.getCell("G2").value as { formula: string }).formula).toMatch(/VLOOKUP\(MID\(UPPER\(F2\)/);
    const dv = (ws as unknown as { dataValidations: { model: Record<string, { formulae: unknown[] }> } })
      .dataValidations.model;
    const lists = Object.values(dv).flatMap((v) => v.formulae.map(String));
    expect(lists).toContain("'Material groups'!$A$2:$A$9");
    expect(lists.some((f) => f.startsWith("'Use for list'!$A$2"))).toBe(true);
  });

  it("refuses without the right, a wrong system or a not allowed system", async () => {
    const { parts } = await exportCandidates(ds, "P50");
    const base = { system: "P50", partIds: parts.map((p) => p.id), user: "u", now: today, template };
    await expect(exportForSap(ds, { ...base, can: () => false })).rejects.toThrow(/cannot export/);
    await expect(exportForSap(ds, { ...base, system: "C48", can: all })).rejects.toThrow(
      /is for P50, the batch is for C48/,
    );
    await saveSetting(ds, "export.allowedSystems", ["C48"], await loadSettings(ds));
    const err = await exportForSap(ds, { ...base, can: all }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(String((err as Error).message)).toMatch(/P50 is not allowed/);
    expect((await exportCandidates(ds, "P50")).blocked).toMatch(/P50 is not allowed/);
    expect(await ds.repo("handovers").count()).toBe(0);
    expect((await ds.repo("parts").get(parts[0]!.id))!.status).toBe("ready_for_sap");
  });

  it("leaves nothing behind when the template cannot be read", async () => {
    const { parts } = await exportCandidates(ds, "P50");
    await expect(
      exportForSap(ds, {
        system: "P50",
        partIds: parts.map((p) => p.id),
        user: "u",
        can: all,
        now: today,
        template: async () => new Uint8Array([1, 2, 3]),
      }),
    ).rejects.toThrow();
    expect(await ds.repo("handovers").count()).toBe(0);
    expect((await ds.repo("parts").get(parts[0]!.id))!.status).toBe("ready_for_sap");
  });
});

describe("compatibility with the Python Spare_Part_Creator", () => {
  it("the committed sample is what the export writes today", async () => {
    const res = await exportP50();
    if (process.env.UPDATE_FIXTURES) {
      mkdirSync(dirname(SAMPLE), { recursive: true });
      writeFileSync(SAMPLE, res.bytes);
    }
    const now = await readWorkbook(res.bytes);
    const sample = await readWorkbook(readFileSync(SAMPLE));
    expect(now).toEqual(sample);
  });

  it("Python --validate accepts every exported row (tools/python-parity/gen_sap_export.py)", () => {
    expect(existsSync(PY)).toBe(true);
    const py = JSON.parse(readFileSync(PY, "utf8")) as {
      runs: {
        name: string;
        summary: { ready: number; invalid: number };
        rows: { status: string | null }[];
      }[];
      header_ok: boolean;
    };
    expect(py.header_ok).toBe(true);
    for (const run of py.runs) {
      expect(run.summary, run.name).toMatchObject({ ready: 2, invalid: 0 });
      expect(run.rows.map((r) => r.status)).toEqual([null, null]);
    }
  });
});
