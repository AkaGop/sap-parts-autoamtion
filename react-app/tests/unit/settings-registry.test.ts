import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import {
  PO_TEMPLATE_TOKENS,
  SETTINGS,
  SETTING_GROUPS,
  checkMaterialGroupSpec,
  decodeProfile,
  encodeProfile,
  settingDef,
  validateSetting,
} from "../../src/domain/settings-registry";
import seed from "../../public/seed/seed.json";

const profile = (seed as { entities: { sapProfiles: { values: Record<string, { value: string }> }[] } })
  .entities.sapProfiles[0]!.values;

describe("settings registry", () => {
  it("has unique keys, known groups, and every group has settings", () => {
    expect(new Set(SETTINGS.map((s) => s.key)).size).toBe(SETTINGS.length);
    for (const s of SETTINGS) expect(SETTING_GROUPS).toContain(s.group);
    for (const g of SETTING_GROUPS) expect(SETTINGS.some((s) => s.group === g)).toBe(true);
  });

  it.each(SETTINGS.map((s) => [s.key, s] as const))("%s: default is valid and texts exist", (key, def) => {
    expect(validateSetting(def, def.default)).toBeNull();
    expect(en).toHaveProperty(`setting.${key}.label`);
    expect(en).toHaveProperty(`setting.${key}.help`);
    if (def.kind === "choice" || (def.kind === "list" && def.options))
      for (const o of def.options ?? []) expect(en).toHaveProperty(`option.${o}`);
    expect(def.store === "profile").toBe(Boolean(def.profileKey));
  });

  it("profile settings exist in the real Defaults sheet and decode without problems", () => {
    for (const def of SETTINGS.filter((s) => s.store === "profile")) {
      expect(profile, def.profileKey).toHaveProperty(def.profileKey!);
      const { invalid } = decodeProfile(def, profile[def.profileKey!]!.value);
      expect(invalid, def.key).toBe(false);
    }
  });

  it("decode -> encode gives back the Defaults text (round trip)", () => {
    for (const def of SETTINGS.filter((s) => s.store === "profile")) {
      const raw = profile[def.profileKey!]!.value;
      expect(encodeProfile(def, decodeProfile(def, raw).value), def.key).toBe(raw);
    }
  });

  it("decodes Y/N variants and falls back to the default for nonsense", () => {
    const d = settingDef("checks.supplierStrict");
    expect(decodeProfile(d, "ja").value).toBe(true);
    expect(decodeProfile(d, "N").value).toBe(false);
    expect(decodeProfile(d, "maybe")).toEqual({ value: true, invalid: true });
    expect(decodeProfile(settingDef("texts.moqUse"), "po text").value).toBe("PO_TEXT");
    expect(decodeProfile(settingDef("checks.useForMaxLength"), "")).toEqual({ value: null, invalid: false });
    expect(decodeProfile(settingDef("checks.useForMaxLength"), "abc").invalid).toBe(true);
  });

  describe("validation refuses invalid values", () => {
    const cases: [string, unknown, RegExp][] = [
      ["workflow.approval", "Y", /on or off/],
      ["workflow.cancelReasonMin", 2.5, /whole number/],
      ["workflow.cancelReasonMin", 201, /0 to 200/],
      ["workflow.cancelReasonMin", null, /Enter a number/],
      ["checks.duplicatePartNo", "STOP", /one of/],
      ["checks.allowedMaterialGroups", "36x1", /4-digit/],
      ["checks.allowedMaterialGroups", "3608-3601", /backwards/],
      ["checks.allowedMaterialGroups", "", /empty/],
      ["texts.poTextEn", "{mfr_part_no}\\n{desc}", /Unknown placeholder: \{desc\}/],
      ["texts.poTextEn", "{mfr_part_no\\n", /pairs/],
      ["texts.poTextEn", "", /empty/],
      ["texts.extraLanguages", ["KOR"], /not valid/],
      ["texts.extraLanguages", ["KO", "KO"], /twice/],
      ["masterList.systems", [], /at least one/],
      ["masterList.systems", ["X99"], /not valid/],
      ["masterList.machineNames", "HIRATA", /NAME=Value/],
      ["export.fileName", "a/b.xlsx", /cannot contain/],
      ["export.fileName", "export.csv", /\.xlsx/],
    ];
    it.each(cases)("%s = %j", (key, value, msg) => {
      expect(validateSetting(settingDef(key), value)).toMatch(msg);
    });
  });

  it("accepts good values", () => {
    expect(validateSetting(settingDef("checks.useForMaxLength"), null)).toBeNull();
    expect(validateSetting(settingDef("export.allowedSystems"), [])).toBeNull();
    expect(checkMaterialGroupSpec("3601;3602 3605-3608")).toBeNull();
    expect(
      validateSetting(settingDef("texts.poTextDe"), PO_TEMPLATE_TOKENS.map((x) => `{${x}}`).join(" ")),
    ).toBeNull();
  });

  it("unknown keys throw", () => {
    expect(() => settingDef("nope")).toThrow(/Unknown setting/);
  });
});
