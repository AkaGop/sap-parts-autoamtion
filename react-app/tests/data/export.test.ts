import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REF_TABLES, type RefEntity } from "../../src/domain/reference-config";
import { buildExport } from "../../src/domain/reference-export";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { readWorkbook } from "../../src/services/excel-read";
import { exportList, HEADER_FILL } from "../../src/services/export-service";
import { applyImport, previewImport } from "../../src/services/import-service";
import { saveRef } from "../../src/services/reference-service";
import { createLocalDataService } from "../../src/services/service-factory";
import ExcelJS from "exceljs";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const ctx = { now: () => new Date("2026-12-02T10:00:00Z"), user: () => "export@test" };
/** Lists that were an Excel file before; the machine manufacturers are in m14.test.ts. */
const entities = REF_TABLES.map((r) => r.entity).filter((e) => e !== "machineNames");

async function seeded(): Promise<DataService> {
  const ds = createLocalDataService(new MemoryDriver(), ctx);
  await ensureSeeded(ds, async () => structuredClone(seed));
  return ds;
}
async function roundTrip(ds: DataService, e: RefEntity) {
  const out = await exportList(ds, e);
  return previewImport(ds, e, { name: out.fileName, bytes: out.bytes });
}
const noChange = (p: Awaited<ReturnType<typeof roundTrip>>) => ({
  problems: p.problems,
  added: p.added.length,
  changed: p.changed.map((c) => [c.key, c.fields]),
  removed: p.removed.length,
});
const NONE = { problems: [], added: 0, changed: [], removed: 0 };

describe("Export to Excel: round trip", () => {
  it.each(entities)(
    "%s: export and import again = no changes",
    async (e) => {
      const ds = await seeded();
      const p = await roundTrip(ds, e);
      expect(noChange(p)).toEqual(NONE);
      expect(p.unchanged).toBe(seed.entities[e]!.length);
    },
    30_000,
  );

  it("carries app-only fields: inactive rows, a line's kind, glossary note / SAP no., valid-from", async () => {
    const ds = await seeded();
    const first = async <E extends RefEntity>(e: E, where: Record<string, unknown>) =>
      (await ds.repo(e).all(where as never))[0]!;
    await saveRef(ds, "classes", { active: false }, await first("classes", {}));
    await saveRef(ds, "materialGroups", { active: false }, await first("materialGroups", { code: "3608" }));
    await saveRef(
      ds,
      "toolLines",
      { kind: "name", active: false },
      await first("toolLines", { code: "DSM" }),
    );
    await saveRef(ds, "toolLines", { active: false }, await first("toolLines", { code: "Buffer (DFX,UBY)" }));
    await saveRef(
      ds,
      "glossary",
      { note: "checked", sap_matnr: "123" },
      await first("glossary", { source: "seed" }),
    );
    await saveRef(ds, "glossary", { note: "from quote" }, await first("glossary", { source: "learned" }));
    await saveRef(
      ds,
      "exchangeRates",
      { valid_from: "2026-01-01" },
      await first("exchangeRates", { currency: "USD" }),
    );
    await saveRef(ds, "supplierAliases", {
      quote_name: "Ä, ö; (special) “quotes”",
      supplier_no: null,
      country: null,
      manufacturer_name: null,
      note: null,
    });
    for (const e of [
      "classes",
      "materialGroups",
      "toolLines",
      "glossary",
      "exchangeRates",
      "supplierAliases",
    ] as const)
      expect(noChange(await roundTrip(ds, e)), e).toEqual(NONE);
  }, 30_000);

  it("a file edited in Excel imports the edits", async () => {
    const ds = await seeded();
    const out = await exportList(ds, "materialGroups");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(out.bytes as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Material groups")!;
    ws.getCell("B2").value = "Drive element (edited)";
    ws.spliceRows(9, 1); // delete 3608
    ws.addRow(["3609", "New group", "Y"]);
    const p = await previewImport(ds, "materialGroups", {
      name: out.fileName,
      bytes: new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer),
    });
    expect(noChange(p)).toEqual({
      problems: [],
      added: 1,
      changed: [["3601", { meaning: ["Drive element", "Drive element (edited)"] }]],
      removed: 1,
    });
    await applyImport(ds, p, { deleteMissing: true });
    expect((await ds.repo("materialGroups").all()).map((m) => m.code).sort()).toContain("3609");
  });

  it("styled header, frozen row, filter; texts stay texts (leading zeros)", async () => {
    const ds = await seeded();
    const out = await exportList(ds, "suppliers");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(out.bytes as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Supplier_Master_Clean")!;
    expect((ws.getCell("A1").fill as ExcelJS.FillPattern).fgColor?.argb).toBe(HEADER_FILL);
    expect(ws.getCell("A1").font?.bold).toBe(true);
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(ws.autoFilter).toBeTruthy();
    expect(ws.rowCount).toBe(3553);
    const sheets = await readWorkbook(out.bytes);
    expect(sheets.Supplier_Master_Clean![1]![6]).toBe("0200"); // POr keeps its leading zero
    expect(await ds.repo("audit").count({ action: "export", entity: "suppliers" })).toBe(1);
  }, 30_000);

  it("exchange rates as text; tool line groups written as (codes) + name", () => {
    const rates = buildExport("exchangeRates", [
      { currency: "USD", rate_to_eur: 0.92, valid_from: null },
      { currency: "CHF", rate_to_eur: 1.06, valid_from: "2026-01-01" },
    ]);
    expect(rates.kind === "text" && rates.text.split("\n").slice(2)).toEqual([
      "CHF=1.06 @2026-01-01",
      "USD=0.92",
      "",
    ]);
    const tl = buildExport("toolLines", [
      { code: "Loaders", kind: "group", members: ["DSM", "ECP"], active: true },
      { code: "DSM", meaning: "Desmear", kind: "line", active: true },
    ]);
    expect(tl.kind === "xlsx" && tl.sheets[0]!.rows).toEqual([
      ["DSM", "Desmear", "line", "Y"],
      ["(DSM, ECP)", "Loaders", "group", "Y"],
    ]);
  });
});
