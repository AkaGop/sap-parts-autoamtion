/** M9.14: the fill table (decision 102) - rows from the quote, only the open cells, saving and the text file. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeEach, describe, expect, it } from "vitest";
import { checkForm, fillFields, openFields } from "../../src/domain/fill-table";
import { setField, toForm, type FormValues } from "../../src/domain/part-form";
import { ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import type { DataService } from "../../src/services/data-service";
import { fillSources, saveFillRows, type FillSource } from "../../src/services/fill-service";
import { loadPartRules, type PartLists } from "../../src/services/part-rules";
import type { PdfJsLike } from "../../src/services/pdf-reader";
import { quoteLines, readQuoteFile, takeQuotes, type Quote } from "../../src/services/quote-service";
import { requestFilesFor } from "../../src/services/sap-export-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { getSetting } from "../../src/services/settings-service";
import { submitMany } from "../../src/services/workflow-service";
import { startData } from "../sample/sample-db";

const today = new Date("2026-12-21T00:00:00Z");
const user = "kelly@x.invalid";
const all = () => true;
const HIRATA = "synthetic/Hirata Quote for Magazine Parts List.pdf";

let ds: DataService;
let lists: PartLists;
let quote: Quote;

const sources = async (only?: ReadonlySet<string>) =>
  fillSources(ds, quote, await quoteLines(ds, quote.id), { can: all, user, now: today }, only);
const row = (s: FillSource, change: (f: FormValues) => FormValues = (f) => f) => ({
  key: s.key,
  line: s.line,
  part: s.part,
  form: change(toForm(s.values)),
});
const input = () => ({ lists, can: all, user, now: today, sapSystem: "C48" });

/** everything a person fills in for a line of this quote */
function complete(form: FormValues): FormValues {
  let f = form;
  const values: Record<string, string> = {
    desc_en: String(f.desc_en || "Guide Roller"),
    desc_de: String(f.desc_de || "Führungsrolle"),
    base_uom: "PCS",
    manufacturer_no: [...lists.rules.suppliers!.find(String(f.manufacturer_name))][0]!.rec.no,
    material_group: "3602",
    class_name: [...lists.rules.classes!.entries.keys()][0]!,
    use_for: "N/A",
    moq: String(f.moq || "2"),
    part_category: "New part",
    planned_deliv_time: "30",
    country_origin: "JP",
    price: String(f.price || "12,5"),
  };
  for (const [k, v] of Object.entries(values)) f = setField(f, k, v);
  return f;
}

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => today, user: () => user });
  await ensureSeeded(ds, async () => structuredClone(startData()));
  const bytes = new Uint8Array(readFileSync(resolve(import.meta.dirname, "../../../samples/quotes", HIRATA)));
  const read = await readQuoteFile(
    { name: "Hirata.pdf", bytes },
    { pdfjs: pdfjs as unknown as PdfJsLike, today },
  );
  quote = (await takeQuotes(ds, read, all, today)).quotes[0]!;
  lists = await loadPartRules(ds);
});

it("fills in the app unless the setting says Excel", async () => {
  expect(await getSetting(ds, "workflow.fillIn")).toBe("APP");
});

describe("rows", () => {
  it("has a row per line and saves nothing yet", async () => {
    const s = await sources();
    expect(s.rows.length).toBeGreaterThan(1);
    expect(s.rows.every((r) => r.part === null && r.values.mfr_part_no)).toBe(true);
    expect(await ds.repo("parts").all()).toHaveLength(0);
  });

  it("takes only the lines asked for, and none without the right to create parts", async () => {
    const [first] = (await sources()).rows;
    expect((await sources(new Set([first!.key]))).rows.map((r) => r.key)).toEqual([first!.key]);
    const lines = await quoteLines(ds, quote.id);
    const s = await fillSources(ds, quote, lines, { can: (p) => p !== "parts.create", user });
    expect(s.rows).toEqual([]);
  });
});

describe("open cells", () => {
  it("asks for what is empty or only suggested, not for what was read", async () => {
    const form = toForm((await sources()).rows[0]!.values);
    const open = openFields(checkForm(form, lists.rules));
    expect([...open]).toEqual(expect.arrayContaining(["desc_de", "class_name", "use_for"]));
    expect(open.has("price")).toBe(false);
    expect(open.has("mfr_part_no")).toBe(false);
    expect(fillFields([{ open }], false)).not.toContain("price");
    expect(fillFields([{ open }], true)).toContain("price");
  });

  it("keeps a cell open after it is filled, and opens one that became wrong", async () => {
    const form = toForm((await sources()).rows[0]!.values);
    const open = openFields(checkForm(form, lists.rules));
    const filled = setField(form, "use_for", "N/A");
    const after = openFields(checkForm(filled, lists.rules), open);
    expect(after).toBe(open);
    const wrong = openFields(checkForm(setField(filled, "price", "abc"), lists.rules), after);
    expect(wrong.has("price")).toBe(true);
  });
});

describe("saving", () => {
  it("keeps unfinished parts, and opens them again without a second part", async () => {
    const [a] = (await sources()).rows;
    const r = await saveFillRows(ds, quote.id, [row(a!, (f) => setField(f, "use_for", "N/A"))], input());
    expect(r.failed).toEqual([]);
    expect(r.saved.get(a!.key)).toMatchObject({ status: "to_fill", sap_system: "C48", use_for: "N/A" });
    const again = (await sources()).rows.find((x) => x.key === a!.key)!;
    expect(again.part?.use_for).toBe("N/A");
    const second = await saveFillRows(
      ds,
      quote.id,
      [row(again, (f) => setField(f, "use_for", "N/A"))],
      input(),
    );
    expect(second.saved.size).toBe(1);
    expect(await ds.repo("parts").all()).toHaveLength(1);
  });

  it("puts only complete parts into the text file", async () => {
    const [a, b] = (await sources()).rows;
    const r = await saveFillRows(ds, quote.id, [row(a!, complete), row(b!)], input());
    const parts = [...r.saved.values()];
    const sent = await submitMany(ds, parts, { can: all, user, rules: lists.rules });
    expect(sent.kept.map((k) => k.part.id)).toEqual([r.saved.get(b!.key)!.id]);
    const ids = sent.submitted.map((p) => p.id);
    expect(ids).toEqual([r.saved.get(a!.key)!.id]);
    const files = await requestFilesFor(ds, ids, { can: all, user, now: today });
    expect(files.files).toHaveLength(1);
    expect(files.files[0]!.fileName).toContain("C48");
    // the one that is sent is not offered again
    const s = await sources();
    expect(s.rows.some((x) => x.key === a!.key)).toBe(false);
    expect(s.left).toContainEqual({ pos: a!.line!.pos, status: "in_handover" });
  });

  it("writes nothing when one value cannot be saved, and names the part", async () => {
    const [a, b] = (await sources()).rows;
    const bad = row(b!, (f) => setField(f, "price", "abc"));
    const err = await saveFillRows(ds, quote.id, [row(a!), bad], input()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues[0]!.message).toContain(String(b!.values.desc_en));
    expect(await ds.repo("parts").all()).toHaveLength(0);
  });

  it("keeps the other rows when someone else changed one part in the meantime", async () => {
    const [a, b] = (await sources()).rows;
    await saveFillRows(ds, quote.id, [row(a!)], input());
    const old = (await sources()).rows.find((x) => x.key === a!.key)!;
    await ds.repo("parts").update(old.part!.id, { moq: 5 } as never, old.part!.version);
    const r = await saveFillRows(
      ds,
      quote.id,
      [row(old, (f) => setField(f, "use_for", "N/A")), row(b!)],
      input(),
    );
    expect(r.failed.map((f) => f.key)).toEqual([a!.key]);
    expect([...r.saved.keys()]).toEqual([b!.key]);
  });

  it("does not make a second part when someone else took the line", async () => {
    const [a] = (await sources()).rows;
    await saveFillRows(ds, quote.id, [row(a!)], input());
    const r = await saveFillRows(ds, quote.id, [row(a!)], input());
    expect(r.failed).toEqual([{ key: a!.key, reason: "a part for it exists already" }]);
    expect(await ds.repo("parts").all()).toHaveLength(1);
  });

  it("needs the right to edit parts", async () => {
    const [a] = (await sources()).rows;
    const no = { ...input(), can: () => false };
    await expect(saveFillRows(ds, quote.id, [row(a!)], no)).rejects.toThrow("parts.edit");
  });
});
