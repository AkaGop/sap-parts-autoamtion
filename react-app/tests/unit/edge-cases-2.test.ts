/** M13.3: classes, material groups, numbers and the import comparison with empty and unusual values. */
import { describe, expect, it } from "vitest";
import { buildEntry, manufacturerFromUseFor, masterNum, recordToRow } from "../../src/domain/master-list";
import { allowedMaterialGroups, ClassIndex, toFloat } from "../../src/domain/part-checks";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { attachmentBytes, cleanFileName, removeAttachment } from "../../src/services/attachment-service";
import { compareImport, previewImport } from "../../src/services/import-service";
import { deleteRef, refUsage } from "../../src/services/reference-service";
import { createAppDataService, createLocalDataService } from "../../src/services/service-factory";
import { cleanUpParts, removeParts } from "../../src/services/work-data-service";

const now = new Date("2026-12-23T11:00:00Z");
const make = () => createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "k@x.invalid" });
const part = { status: "to_fill", plant: "0230", sap_system: "P50", de_state: "empty" };

describe("classes", () => {
  const idx = new ClassIndex([
    { class_name: "ECL_B_27010101", keyword: "MOTOR" },
    { class_name: "ECL_B_27010102", keyword: "VALVE" },
    { class_name: "ECL_B_27010103" },
    { class_name: "ECL_B_99999999", keyword: "OLD", active: false },
    { class_name: "no code" },
  ]);
  it("a code, 8 digits, a keyword or both together", () => {
    expect(idx.size).toBe(3);
    expect(idx.resolve("27010101")).toEqual(["ECL_B_27010101", ""]);
    expect(idx.resolve("motor")).toEqual(["ECL_B_27010101", ""]);
    expect(idx.resolve("MOTOR | ECL_B_27010101")).toEqual(["ECL_B_27010101", ""]);
    expect(idx.resolve("ECL_B_27010101 something")).toEqual(["ECL_B_27010101", ""]);
  });
  it("refused: empty, two classes in one cell, switched off, unknown", () => {
    expect(idx.resolve("  ")).toEqual([null, "Class is empty"]);
    expect(idx.resolve("ECL_B_27010101 VALVE")[1]).toContain("mixes two classes");
    expect(idx.resolve("99999999")[1]).toContain("not in the class list");
    expect(idx.resolve("xy")[1]).not.toContain("Did you mean");
    expect(idx.resolve("27010109")[1]).toContain("Did you mean");
    expect([idx.keyword("ECL_B_27010103"), idx.keyword("gone")]).toEqual(["", ""]);
  });
});

describe("material groups and numbers", () => {
  it("a range, single groups, groups switched off", () => {
    const rows = [{ code: "3602", active: false }, { code: "9000" }];
    expect([...allowedMaterialGroups("3601-3603; 9000", rows).keys()]).toEqual(["3601", "3603", "9000"]);
    expect(allowedMaterialGroups("3602, 7777", rows, true).get("7777")).toBe("");
    expect(allowedMaterialGroups(" ", rows).has("3602")).toBe(false);
  });
  it("numbers as people and Excel write them", () => {
    expect(["1.234,56", "1,5", "", "-inf", "inf"].map(toFloat)).toEqual([
      1234.56,
      1.5,
      null,
      -Infinity,
      Infinity,
    ]);
    expect(toFloat("nan")).toBeNaN();
    expect(() => toFloat("abc")).toThrow("not a number");
    expect(["1,234.5", "1.234,5", "x", "inf", null, "1.00001"].map(masterNum)).toEqual([
      1234.5,
      1234.5,
      null,
      null,
      null,
      1,
    ]);
  });
  it("the machine manufacturer from 'Use for'", () => {
    const names = "HIRATA=Hirata; HIRATA MAG=Hirata Mag; broken; =x";
    expect(manufacturerFromUseFor("hirata mag 2", "HIRATA; other; HIRATA 1", names)).toBe(
      "Hirata Mag, Hirata",
    );
    expect(manufacturerFromUseFor("", "", "")).toBe("");
  });
  it("a master list row of a part without anything", () => {
    const e = buildEntry({}, "6000001", { today: now } as never);
    expect(Object.values(e)).toContain("6000001");
    expect(recordToRow({ lead_time: "4 weeks" })).toContain("4 weeks");
    expect(recordToRow({ lead_time: "20" })).toContain(20);
  });
});

describe("import of a list", () => {
  it("a key twice, a changed, an equal and a missing row", () => {
    const old = [
      { id: "1", version: 1, supplier_no: "1", name: "One" },
      { id: "2", version: 1, supplier_no: "2", name: "Two" },
      { id: "3", version: 1, supplier_no: "3", name: "Three" },
    ];
    const r = compareImport(
      "suppliers",
      [
        { supplier_no: "1", name: "Uno" },
        { supplier_no: "4", name: "Four" },
        { supplier_no: "4", name: "Four again" },
      ],
      old as never,
    );
    expect(r.changed[0]!.fields.name).toEqual(["One", "Uno"]);
    expect(r.removed.map((x) => x.id)).toEqual(["2", "3"]);
    expect(r.problems.map((p) => p.message).join(" ")).toContain("“4” is also in row 3");
    const alias = compareImport("supplierAliases", [{ alias: "x", supplier_no: "9" }], [], new Set(["1"]));
    expect(alias.problems.map((p) => p.message)).toContain("Supplier 9 is not in the master list");
  });
  it("a file that cannot be read is said, not thrown", async () => {
    const r = await previewImport(make(), "classes", { name: "a.xlsx", bytes: new Uint8Array([1, 2]) }).then(
      (x) => JSON.stringify(x),
      (e: Error) => e.message,
    );
    expect(r.length).toBeGreaterThan(5);
  });
});

describe("rows and files that belong together", () => {
  it("a group is no line; a line of a group is not deleted", async () => {
    const ds = make();
    const line = await ds.repo("toolLines").create({ code: "DSM", kind: "line", active: true } as never);
    await ds
      .repo("toolLines")
      .create({ code: "ALL", kind: "group", members: ["dsm"], active: true } as never);
    await ds.repo("parts").create({ ...part, use_for: "DSM, ECP" } as never);
    await ds.repo("parts").create(part as never);
    expect(await refUsage(ds, "toolLines", line as never)).toBe(1);
    expect(await refUsage(ds, "toolLines", { code: "ALL", kind: "group" })).toBe(0);
    await expect(deleteRef(ds, "toolLines", line)).rejects.toMatchObject({
      issues: [{ message: "DSM is used by the group(s) ALL" }],
    });
  });

  it("a file of another part is not removed; names are cleaned", async () => {
    const ds = make();
    const [a, b] = [
      await ds.repo("parts").create(part as never),
      await ds.repo("parts").create(part as never),
    ];
    const f = await ds
      .repo("attachments")
      .create({ part_id: a.id, file_name: "x.pdf", kind: "datasheet", size: 1, content: "eA==" } as never);
    await expect(removeAttachment(ds, b, f, () => true)).rejects.toThrow("another part");
    expect((await attachmentBytes(ds, f.id)).mime).toBe("application/octet-stream");
    expect(cleanFileName("a".repeat(300))).toHaveLength(200);
    expect(cleanFileName(`${"a".repeat(300)}.pdf`)).toMatch(/^a{196}\.pdf$/);
    expect(cleanFileName("C:\\x\\..a<1>.pdf")).toBe("a_1_.pdf");
  });

  it("deleting a part takes it out of its runs; the run keeps its other parts and results", async () => {
    const ds = make();
    const [a, b] = [
      await ds.repo("parts").create(part as never),
      await ds.repo("parts").create(part as never),
    ];
    const run = (part_ids: string[], result_rows?: object[]) =>
      ds.repo("handovers").create({
        file_name: "r.txt",
        sap_system: "P50",
        part_ids,
        exported_by: "k",
        exported_at: now.toISOString(),
        result_rows,
      } as never);
    const both = await run([a.id, b.id], [{ part_id: a.id }, { part_id: b.id }, { part_id: null }]);
    const plain = await run([a.id, b.id]);
    const only = await run([a.id]);
    expect(await removeParts(ds, [a])).toBe(1);
    expect((await ds.repo("handovers").get(both.id))!.result_rows).toEqual([
      { part_id: b.id },
      { part_id: null },
    ]);
    expect((await ds.repo("handovers").get(plain.id))!.part_ids).toEqual([b.id]);
    expect(await ds.repo("handovers").get(only.id)).toBeNull();
    await expect(cleanUpParts(ds, () => false)).rejects.toMatchObject({ name: "ValidationError" });
    expect(await cleanUpParts(ds, () => true)).toBe(1);
  });
});

it("the app takes the storage it was built for", () => {
  const who = { user: () => "k", can: () => true };
  expect(createAppDataService({ backend: "local" } as never, who).flows).toBeFalsy();
  expect(createAppDataService({ backend: "sharepoint" } as never, who).flows).toBeTruthy();
});
