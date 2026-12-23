/** DE -> EN suggestions (glossary reversed, decision 38 / 55) - app only, no Python original. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { suggestionIssues } from "../../src/domain/part-checks";
import { Translator, type GlossaryRow } from "../../src/domain/translator";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as {
  entities: { glossary: GlossaryRow[] };
};
const tr = new Translator(seed.entities.glossary);
const en = (de: string) => tr.toEnglish(de).text;

describe("DE -> EN", () => {
  it("Stepan quote text: compound with hyphen, codes kept, 40 characters", () => {
    const r = tr.toEnglish("Edelstahl-Einschraubwinkel 360° schwenkbar");
    expect(r).toEqual({
      text: "Stainless steel male elbow 360° swivel",
      source: "glossary",
      note: "",
      unknown: [],
    });
    expect([...r.text].length).toBeLessThanOrEqual(40);
  });
  it.each([
    ["Pneumatikzylinder DSBC-32-100", "Pneumatic cylinder DSBC-32-100"],
    ["GREIFER LINKS", "LEFT GRIPPER"],
    ["Abdeckplatte oben rechts", "Upper right cover plate"],
    ["Lüftergehäuse", "Fan housing"],
    ["Schrauben M6x20", "Screw M6x20"],
    ["Membran-Pumpe PD-25", "Diaphragm pump PD-25"],
    ["Temperaturfühler/MAZ/SS", "Temperature probe/MAZ/SS"],
    ["Schlauch (PU) 8mm", "Hose (PU) 8mm"],
  ])("%s -> %s", (de, want) => {
    expect(en(de)).toBe(want);
  });
  it("a confirmed (learned) pair is reused the other way round", () => {
    expect(tr.toEnglish("magazin  fuehrungsrolle")).toMatchObject({
      text: "Magazine guide roller",
      source: "learned",
    });
  });
  it("unknown words stay German and are listed; too long is noted", () => {
    expect(tr.toEnglish("unbekanntes Teil")).toMatchObject({
      text: "unbekanntes Teil",
      source: "glossary+partial",
      unknown: ["unbekanntes", "Teil"],
    });
    expect(tr.toEnglish("Gewinde R1/4, komplett aus Edelstahl Schlauch").note).toMatch(/TOO LONG/);
    expect(tr.toEnglish(" ")).toMatchObject({ text: "", source: "none" });
  });
  it("round trip EN -> DE -> EN for glossary phrases", () => {
    for (const s of ["Ball bearing 6205", "Solenoid valve 24V", "Timing belt HTD 5M-450"])
      expect(en(tr.translate(s).text)).toBe(s);
  });
});

describe("suggestion state", () => {
  it("an unconfirmed German or English suggestion is an error (Python: pending suggestion stops the row)", () => {
    expect(suggestionIssues({ desc_de: "Sensor", de_state: "suggested" }).map((i) => i.code)).toEqual([
      "de_suggested",
    ]);
    expect(suggestionIssues({ desc_en: "Sensor", desc_en_suggested: true }).map((i) => i.code)).toEqual([
      "en_suggested",
    ]);
    expect(suggestionIssues({ desc_de: "Sensor", de_state: "confirmed", desc_en_suggested: false })).toEqual(
      [],
    );
    expect(suggestionIssues({ desc_de: "", de_state: "suggested" })).toEqual([]);
  });
});
