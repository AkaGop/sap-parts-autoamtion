import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import {
  SETTINGS,
  decodeProfile,
  encodeProfile,
  settingDef,
  validateSetting,
} from "../../src/domain/settings-registry";
import { LONG_DELIVERY_DAYS } from "../../src/domain/list-stats";
import { FIXED_PROFILE } from "../../src/domain/fixed-values";
import seed from "../../public/seed/seed.json";

const profile = (seed as { entities: { sapProfiles: { values: Record<string, { value: string }> }[] } })
  .entities.sapProfiles[0]!.values;

describe("settings registry", () => {
  it("5 settings are left (decision 123), the way of the robot (126) and the long delivery (130)", () => {
    expect(SETTINGS.map((s) => s.key)).toEqual([
      "workflow.fillIn",
      "workflow.robot",
      "workflow.robotWay",
      "checks.supplierStrict",
      "export.allowedSystems",
      "masterList.systems",
      "dashboard.longDelivery",
    ]);
    expect(settingDef("dashboard.longDelivery").default).toBe(String(LONG_DELIVERY_DAYS));
  });

  it("the fixed values are what the settings had, but for Korean (decision 123)", () => {
    const now = Object.entries(FIXED_PROFILE).filter(([k, v]) => v !== profile[k]?.value);
    expect(now.map(([k]) => k)).toEqual(["extra_desc_languages"]);
    expect(profile.extra_desc_languages!.value).toBe("KO");
  });

  it.each(SETTINGS.map((s) => [s.key, s] as const))("%s: default is valid and texts exist", (key, def) => {
    expect(validateSetting(def, def.default)).toBeNull();
    expect(en).toHaveProperty(`setting.${key}.label`);
    expect(en).toHaveProperty(`setting.${key}.help`);
    if (def.kind !== "bool") for (const o of def.options) expect(en).toHaveProperty(`option.${o}`);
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
    expect(decodeProfile(settingDef("masterList.systems"), "c48, p50").value).toEqual(["C48", "P50"]);
  });

  describe("validation refuses invalid values", () => {
    const cases: [string, unknown, RegExp][] = [
      ["workflow.robot", "yes", /on or off/],
      ["workflow.fillIn", "PAPER", /one of/],
      ["masterList.systems", "P50", /Enter a list/],
      ["masterList.systems", [], /at least one/],
      ["masterList.systems", ["X99"], /not valid/],
      ["masterList.systems", ["P50", "P50"], /twice/],
    ];
    it.each(cases)("%s = %j", (key, value, msg) => {
      expect(validateSetting(settingDef(key), value)).toMatch(msg);
    });
  });

  it("none ticked is allowed where it means all systems", () => {
    expect(validateSetting(settingDef("export.allowedSystems"), [])).toBeNull();
  });

  it("unknown keys throw", () => {
    expect(() => settingDef("nope")).toThrow(/Unknown setting/);
  });
});
