/** M3.5: remarks and attachments (decision 57). */
import { beforeEach, describe, expect, it } from "vitest";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import {
  addAttachment,
  attachmentBytes,
  cleanFileName,
  listAttachments,
  MAX_FILES_PER_PART,
  removeAttachment,
} from "../../src/services/attachment-service";
import type { DataService } from "../../src/services/data-service";
import { addRemark, canRemark, parseRemarks } from "../../src/services/remarks-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { newPart as samplePart } from "../sample/new-part";

let ds: DataService;
const all = () => true;
const NOW = new Date("2026-12-02T10:00:00Z");
beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => NOW, user: () => "kelly@x.invalid" });
  await ds.repo("sapProfiles").create({ name: "HTB3 / 0230", plant: "0230", values: {} } as never);
});
const newPart = (d = "Sensor") => samplePart(ds, { desc_en: d, sap_system: "P50" });
const setStatus = async (p: RecordOf<"parts">, status: string) =>
  ds.repo("parts").update(p.id, { status } as never, p.version);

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
    await expect(addAttachment(ds, p, pdf(), "nonsense" as never, all)).rejects.toThrow(/Choose/);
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
