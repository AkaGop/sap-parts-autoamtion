/** EN -> DE suggestions = Python de_translator (glossary part) on the real Glossary_EN_DE.xlsx
 *  (fixture: what the Python tool answered, frozen). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isCode, Translator, type GlossaryRow } from "../../src/domain/translator";
import type { SeedFile } from "../../src/seed/seed-format";

interface Fixture {
  glossary: Record<string, string>;
  learned: Record<string, string>;
  is_code: { tok: string; code: boolean }[];
  cases: { en: string; text: string; source: string; note: string; unknown: string[] }[];
}
const fx = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../fixtures/python/translate.json"), "utf8"),
) as Fixture;
const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const seedRows = seed.entities.glossary as unknown as GlossaryRow[];

const pyRows: GlossaryRow[] = [
  ...Object.entries(fx.glossary).map(([en, de]) => ({ en, de, source: "seed" })),
  ...Object.entries(fx.learned).map(([en, de]) => ({ en, de, source: "learned" })),
];
const tr = new Translator(pyRows);

describe("EN -> DE = Python de_translator", () => {
  it.each(fx.is_code.map((c) => [c.tok, c.code] as const))("is_code(%j) = %s", (tok, code) => {
    expect(isCode(tok)).toBe(code);
  });
  it.each(fx.cases.map((c) => [c.en, c] as const))("translate %j", (_en, c) => {
    expect(tr.translate(c.en)).toEqual({ text: c.text, source: c.source, note: c.note, unknown: c.unknown });
  });
});

describe("seed glossary", () => {
  it("holds every Python term (built-in starter terms + Excel) with the same German", () => {
    const own = new Translator(seedRows);
    for (const [en, de] of Object.entries(fx.glossary)) expect([en, own.glossary.get(en)]).toEqual([en, de]);
    expect(Object.fromEntries(own.learned)).toEqual(fx.learned);
  });
  it("gives the Python result for every case with the app's own glossary, too", () => {
    const own = new Translator(seedRows);
    for (const c of fx.cases) expect([c.en, own.translate(c.en).text]).toEqual([c.en, c.text]);
  });
});
