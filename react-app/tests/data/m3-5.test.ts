/** M3.5: bulk edit, remarks, attachments (decision 57). */
import { beforeEach, describe, expect, it } from "vitest";
import { NO_RULES, ClassIndex } from "../../src/domain/part-checks";
import type { RecordOf } from "../../src/domain/types";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import {
  addAttachment,
  attachmentBytes,
  cleanFileName,
  listAttachments,
  MAX_FILES_PER_PART,
  removeAttachment,
} from "../../src/services/attachment-service";
import { bulkEditParts } from "../../src/services/bulk-edit-service";
import type { DataService } from "../../src/services/data-service";
import { createPart } from "../../src/services/parts-service";
import { addRemark, canRemark, parseRemarks } from "../../src/services/remarks-service";
import { createLocalDataService } from "../../src/services/service-factory";

let ds: DataService;
const all = () => true;
const NOW = new Date("2026-12-02T10:00:00Z");
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => NOW, user: () => "kelly@x.invalid" });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values: {} } as never);
});
const newPart = (d = "Sensor") => createPart(ds, { desc_en: d, sap_system: "P50" });
const setStatus = async (p: RecordOf<"parts">, status: string) =>
  ds.repo("parts").update(p.id, { status } as never, p.version);

describe("bulk edit", () => {
  it("changes only the selected, editable parts, cleans values, audits each part + one summary", async () => {
    const a = await newPart("A");
    const b = await newPart("B");
    const c = await newPart("C");
    const d = await setStatus(await newPart("D"), "created");
    const rules = {
      ...NO_RULES,
      classes: new ClassIndex([{ class_name: "ECL_B_12345678", keyword: "SENSOR" }]),
    };
    const res = await bulkEditParts(ds, [a.id, b.id, d.id], "class_name", "sensor", { can: all, rules });
    expect(res).toEqual({
      changed: [a.id, b.id],
      unchanged: [],
      skipped: [{ id: d.id, reason: "status created" }],
    });
    expect((await ds.repo("parts").get(a.id))!.class_name).toBe("ECL_B_12345678"); // cleaned like the form
    expect((await ds.repo("parts").get(c.id))!.class_name ?? null).toBeNull(); // not selected
    const audit = await ds.repo("audit").all({ entity: "parts", action: "update" } as never);
    expect(audit.filter((x) => x.record_id === a.id || x.record_id === b.id)).toHaveLength(2);
    expect(audit.find((x) => x.record_id === "*")!.summary).toBe("Bulk edit: Class = sensor on 2 part(s)");
  });

  it("numbers like the form; text in a number field changes nothing; same value = unchanged", async () => {
    const a = await newPart();
    expect(
      (await bulkEditParts(ds, [a.id], "price", "1.234,5", { can: all, rules: NO_RULES })).changed,
    ).toEqual([a.id]);
    expect((await ds.repo("parts").get(a.id))!.price).toBe(1234.5);
    await expect(bulkEditParts(ds, [a.id], "price", "abc", { can: all, rules: NO_RULES })).rejects.toThrow(
      /not a number/,
    );
    expect(
      (await bulkEditParts(ds, [a.id], "price", "1234,5", { can: all, rules: NO_RULES })).unchanged,
    ).toEqual([a.id]);
    expect(
      (await bulkEditParts(ds, [a.id], "military", true, { can: all, rules: NO_RULES })).changed,
    ).toEqual([a.id]);
  });

  it("needs the right, a known field and a selection", async () => {
    const a = await newPart();
    await expect(
      bulkEditParts(ds, [a.id], "price", "1", { can: () => false, rules: NO_RULES }),
    ).rejects.toThrow(/bulk_edit/);
    await expect(
      bulkEditParts(ds, [a.id], "desc_en" as never, "x", { can: all, rules: NO_RULES }),
    ).rejects.toThrow(ValidationError);
    await expect(bulkEditParts(ds, [], "price", "1", { can: all, rules: NO_RULES })).rejects.toThrow(
      /Select/,
    );
  });
});

describe("remarks", () => {
  it("are appended with date and name, in any status; old lines stay", async () => {
    let p = await setStatus(await newPart(), "created");
    p = await addRemark(ds, p, "  datasheet   asked from supplier ", {
      user: "kelly@x.invalid",
      can: all,
      now: NOW,
    });
    p = await addRemark(ds, p, "received", { user: "manager@x.invalid", can: all, now: NOW });
    expect(parseRemarks(p.remarks)).toEqual([
      { date: "2026-12-02", by: "kelly@x.invalid", text: "datasheet asked from supplier" },
      { date: "2026-12-02", by: "manager@x.invalid", text: "received" },
    ]);
    expect(parseRemarks("old free text")).toEqual([{ date: "", by: "", text: "old free text" }]);
  });
  it("refuse empty, too long, or a person without part rights", async () => {
    const p = await newPart();
    const input = { user: "u", can: all };
    await expect(addRemark(ds, p, "  ", input)).rejects.toThrow(/Write a remark/);
    await expect(addRemark(ds, p, "x".repeat(501), input)).rejects.toThrow(/500/);
    expect(canRemark((x) => x === "audit.view")).toBe(false);
    await expect(addRemark(ds, p, "hi", { user: "u", can: (x) => x === "audit.view" })).rejects.toThrow();
  });
});

describe("attachments", () => {
  const pdf = (n = 10) => ({ name: "C:\\fakepath\\Data sheet<1>.PDF", bytes: new Uint8Array(n).fill(65) });

  it("add, list without content, read back, remove - audit has name and size, not the file", async () => {
    const p = await newPart();
    const a = await addAttachment(ds, p, pdf(), "datasheet", all);
    expect(a).toMatchObject({
      file_name: "Data sheet_1_.PDF",
      mime: "application/pdf",
      size: 10,
      content: null,
    });
    const list = await listAttachments(ds, p.id);
    expect(list.map((x) => [x.file_name, x.content])).toEqual([["Data sheet_1_.PDF", null]]);
    expect(await attachmentBytes(ds, a.id)).toEqual({
      name: "Data sheet_1_.PDF",
      mime: "application/pdf",
      bytes: new Uint8Array(10).fill(65),
    });
    const created = (await ds.repo("audit").all({ entity: "attachments", action: "create" } as never))[0]!;
    expect(JSON.stringify(created.changes)).toContain("(file, 16 characters)");
    expect(JSON.stringify(created.changes)).not.toContain("QUFB");
    await removeAttachment(ds, p, list[0]!, all);
    expect(await listAttachments(ds, p.id)).toEqual([]);
    expect(await ds.repo("audit").count({ entity: "attachments", action: "delete" } as never)).toBe(1);
  });

  it("refuses wrong types, empty and too big files, too many files, missing right, cancelled parts", async () => {
    const p = await newPart();
    await expect(
      addAttachment(ds, p, { name: "run.exe", bytes: new Uint8Array(1) }, "other", all),
    ).rejects.toThrow(/\.exe files are not allowed/);
    await expect(
      addAttachment(ds, p, { name: "x.pdf", bytes: new Uint8Array(0) }, "other", all),
    ).rejects.toThrow(/empty/);
    await expect(
      addAttachment(ds, p, { name: "x.pdf", bytes: new Uint8Array(10 * 1024 * 1024 + 1) }, "other", all),
    ).rejects.toThrow(/max\. 10 MB/);
    await expect(addAttachment(ds, p, pdf(), "nonsense", all)).rejects.toThrow(/Choose/);
    await expect(addAttachment(ds, p, pdf(), "photo", () => false)).rejects.toThrow(/parts\.edit/);
    for (let i = 0; i < MAX_FILES_PER_PART; i++) await addAttachment(ds, p, pdf(1), "photo", all);
    await expect(addAttachment(ds, p, pdf(1), "photo", all)).rejects.toThrow(/at most 20/);
    const c = await setStatus(await newPart(), "cancelled");
    await expect(addAttachment(ds, c, pdf(), "photo", all)).rejects.toThrow(/cancelled/);
  });

  it("cleans file names", () => {
    expect(cleanFileName("/a/b/..hidden.pdf")).toBe("hidden.pdf");
    expect(cleanFileName('x:y*z?"#%.png')).toBe("x_y_z____.png");
    expect(cleanFileName("a".repeat(300) + ".pdf")).toHaveLength(200);
    expect(cleanFileName("a".repeat(300) + ".pdf").endsWith(".pdf")).toBe(true);
  });
});
