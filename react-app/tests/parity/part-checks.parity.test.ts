/** TypeScript part checks = Python validate_row on the real class list, tool lines and supplier master
 *  (fixture: what the Python tool answered, frozen). Same checks in the same order with the
 *  same messages; only "'X' is empty" and "longer than 40" use the app field label. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { closeMatches, ratio } from "../../src/domain/difflib";
import { checkPart, ClassIndex, type PartRules } from "../../src/domain/part-checks";
import { SupplierIndex } from "../../src/domain/supplier-match";
import { buildToolLines } from "../../src/domain/use-for";
import type { SeedFile } from "../../src/seed/seed-format";

interface Row {
  row: Record<string, string>;
  strict?: boolean;
  errors: string[];
  clean: Record<string, string>;
  supplier_note: string;
}
interface Fixture {
  rows: Row[];
  close: { word: string; possibilities: string[]; n: number; cutoff: number; out: string[] }[];
  ratios: { a: string; b: string; ratio: number }[];
}
/** Not in the app any more (decision 96): part numbers may have Japanese, Chinese or Korean characters. */
const DROPPED = /contains non-Latin characters/;
const fx = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../fixtures/python/validate_row.json"), "utf8"),
) as Fixture;
const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const E = seed.entities as Record<string, never[]>;
const base: PartRules = {
  classes: new ClassIndex(E.classes!),
  toolLines: buildToolLines(E.toolLines!),
  suppliers: new SupplierIndex(E.suppliers!),
  supplierStrict: true,
  materialGroups: null,
  useForRequired: true,
  useForMax: 30,
};

/** Python message -> the check it comes from (to compare "is empty" / "longer than" across labels). */
function kind(msg: string): string {
  if (/' is empty$/.test(msg)) return "required";
  if (/longer than 40 characters/.test(msg)) return "too_long";
  return msg;
}
const toApp = (r: Record<string, string>) => {
  const { lines, ...rest } = r;
  delete rest.create;
  return { ...rest, use_for: lines };
};

describe("difflib port", () => {
  it.each(fx.ratios.map((r) => [r.a, r.b, r.ratio] as const))("ratio(%j, %j)", (a, b, want) => {
    expect(ratio(a, b)).toBeCloseTo(want, 12);
  });
  it.each(fx.close.map((c) => [c.word, c.cutoff, c] as const))("close matches %j @%d", (_w, _c, c) => {
    expect(closeMatches(c.word, c.possibilities, c.n, c.cutoff)).toEqual(c.out);
  });
});

describe("part checks = Python validate_row", () => {
  it("reads the same 289 classes as Python", () => {
    expect(base.classes!.size).toBe(289);
  });
  it.each(fx.rows.map((r, i) => [i, JSON.stringify(r.errors).slice(0, 80), r] as const))(
    "row %i %s",
    (_i, _l, r) => {
      const res = checkPart(toApp(r.row), { ...base, supplierStrict: r.strict ?? true });
      const errors = res.issues.filter((x) => x.level === "error");
      expect(errors.map((x) => kind(x.message))).toEqual(r.errors.filter((m) => !DROPPED.test(m)).map(kind));
      const supNote = res.notes.find((n) => n.field === "manufacturer_no")?.text ?? "";
      if (r.supplier_note) expect(supNote).toBe(r.supplier_note);
      if (!errors.some((x) => x.code === "class_multi") && !r.errors.some((m) => DROPPED.test(m))) {
        const want: Record<string, string> = { ...r.clean };
        if (want.lines) want.use_for = want.lines.split("; ").join(", ");
        delete want.lines;
        const got = { ...res.clean };
        delete got.country_origin;
        if (got.use_for && !r.clean.lines && got.use_for.replace(/, /g, "; ") === r.row.lines)
          delete got.use_for;
        expect(got).toEqual(want);
      }
    },
  );
});
