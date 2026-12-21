/** M9.10: part numbers with Japanese, Chinese or Korean characters go to SAP as they are (decision 96). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { alnum, checkDuplicates, chunks, duplicateFlags, type DupModes } from "../../src/domain/duplicates";
import { checkPart } from "../../src/domain/part-checks";
import type { RecordOf } from "../../src/domain/types";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { loadPartRules } from "../../src/services/part-rules";
import { quoteLineIndex, quoteLines } from "../../src/services/quote-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { applyToFill, buildToFillWorkbook, previewToFill } from "../../src/services/to-fill-service";
import { sampleSeed } from "../sample/sample-db";

const now = new Date(2026, 11, 15, 9, 30);
const can = () => true;
const GROMMET = "C-30-SG-30x90A導電仕様";
const MAGNET = "C-185-B黒受板セット品帯電防止仕様";
let ds: DataService;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "kelly@x.invalid" });
  await ensureSeeded(ds, async () => structuredClone(sampleSeed()));
});

describe("part numbers in other scripts", () => {
  it.each([GROMMET, MAGNET, "부품-123", "零件-456"])("%s: no error and no warning", async (no) => {
    const part = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
    const rules = await loadPartRules(ds);
    const res = checkPart({ ...part, mfr_part_no: no } as never, rules.rules);
    expect(res.issues.filter((i) => i.field === "mfr_part_no")).toEqual([]);
  });

  it.each(["C48", "P50"])("%s: the same filled Excel dropped again gives the text file", async (system) => {
    const ready = (await ds.repo("parts").all({ status: "ready_for_sap" } as never))[0]!;
    const part = await ds
      .repo("parts")
      .update(
        ready.id,
        { status: "to_fill", mfr_part_no: GROMMET, sap_system: system } as never,
        ready.version,
      );
    const { bytes } = await buildToFillWorkbook(ds, [part as RecordOf<"parts">], true);
    const lists = await loadPartRules(ds);
    const pv = await previewToFill(ds, bytes, "To_fill.xlsx", lists, "kelly", now);
    expect(pv.rows[0]!.outcome, pv.rows[0]!.detail.join(" / ")).toBe("submit");
    const res = await applyToFill(ds, pv, new Set(), { can, user: "kelly", lists });
    expect(res.submitted.map((p) => p.id)).toEqual([part.id]);
    const sent = await requestFilesFor(ds, [part.id], { user: "kelly@x.invalid", can, now });
    expect(sent.files).toHaveLength(1);
    const text = new TextDecoder().decode(sent.files[0]!.bytes);
    expect(text).toContain(`info\tmfr_part_no\t${GROMMET}`);
    expect(text).toMatch(new RegExp(`^field\t.*MFRPN.*\t${GROMMET}\r?$`, "m"));
  });

  it("another version is similar, never the same part", () => {
    const modes: DupModes = { partNo: "STOP", description: "OFF", similarDescription: "OFF" };
    const sap = [{ matnr: "6020001", partNo: "C-185-B", supplier: "", desc: "Magnet" }];
    expect(checkDuplicates({ mfr_part_no: MAGNET }, sap, modes).stop).toEqual([]);
    const jp = [{ ...sap[0]!, partNo: MAGNET }];
    expect(checkDuplicates({ mfr_part_no: "C-185-B" }, jp, modes).stop).toEqual([]);
    expect(checkDuplicates({ mfr_part_no: MAGNET }, jp, modes).stop).toHaveLength(1);
    expect(duplicateFlags([{ id: "a", ...sap[0]!, matnr: "a" }], jp, modes).size).toBe(0);
    expect(alnum("C-185-B")).not.toBe(alnum(MAGNET));
    expect(chunks("C-30導電")).toEqual(["C", "30", "導電"]);
  });

  it("the SAP script uses the same ranges", () => {
    const vbs = readFileSync(
      resolve(import.meta.dirname, "../../public/sap-script/create_in_sap.vbs"),
      "latin1",
    );
    const ranges = "\\u3005-\\u30FF\\u3400-\\u9FFF\\uAC00-\\uD7AF\\uFF66-\\uFF9F";
    expect(vbs).toContain(`"[^0-9A-Z${ranges}]"`);
    expect(vbs).toContain(`"[0-9]+|[A-Za-z]+|[${ranges}]+"`);
  });

  it("a quote read before: the old finding is gone from its lines and from the count", async () => {
    const quote = await ds
      .repo("quotes")
      .create({ file_name: "h.pdf", kind: "pdf", line_count: 2, check_count: 2 } as never);
    const old = { level: "check", code: "japanese", message: "Model number has Japanese characters" };
    const line = { quote_id: quote.id, check: "CHECK", notes: [], price_per: 1 };
    await ds.repo("quoteLines").bulkCreate([
      { ...line, pos: "1", issues: [old] },
      { ...line, pos: "2", issues: [old, { level: "check", code: "kit", message: "kit" }] },
    ] as never);
    expect((await quoteLines(ds, quote.id)).map((l) => [l.check, (l.issues as []).length])).toEqual([
      ["OK", 0],
      ["CHECK", 1],
    ]);
    expect((await quoteLineIndex(ds)).get(quote.id)!.toCheck).toBe(1);
  });
});
