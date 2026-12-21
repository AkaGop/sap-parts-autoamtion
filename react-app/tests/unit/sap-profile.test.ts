import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import {
  OLD_TOOL_KEYS,
  PROFILE_SECTIONS,
  REQUIRED_PROFILE_KEYS,
  needsCheck,
  normaliseProfileValue,
  unknownKeys,
  validateProfile,
  validateProfileValue,
  type ProfileValues,
} from "../../src/domain/sap-profile";
import { PROFILE_KEYS_IN_SETTINGS } from "../../src/domain/settings-registry";
import seed from "../../public/seed/seed.json";

const values = (seed as { entities: { sapProfiles: { values: ProfileValues }[] } }).entities.sapProfiles[0]!
  .values;

describe("SAP profile", () => {
  it("the seeded profile equals the Defaults sheet and is valid", () => {
    expect(Object.keys(values)).toHaveLength(81);
    expect(values.plant!.value).toBe("0230");
    expect(values.val_class_new!.value).toBe("3040");
    expect(validateProfile(values)).toEqual([]);
  });

  it("every Defaults key is in exactly one section, on the Settings tabs or only for the old tool", () => {
    const placed = [
      ...PROFILE_SECTIONS.flatMap((s) => s.keys),
      ...PROFILE_KEYS_IN_SETTINGS,
      ...OLD_TOOL_KEYS,
    ];
    expect(new Set(placed).size).toBe(placed.length);
    expect(Object.keys(values).filter((k) => !placed.includes(k))).toEqual([]);
    expect(unknownKeys(values)).toEqual([]);
    for (const s of PROFILE_SECTIONS) expect(en).toHaveProperty(`profile.section.${s.id}`);
  });

  it("required keys = the Python REQUIRED_DEFAULTS (47) and all exist in the sheet", () => {
    expect(REQUIRED_PROFILE_KEYS.size).toBe(47);
    for (const k of REQUIRED_PROFILE_KEYS) expect(values).toHaveProperty(k);
  });

  it("required SAP values cannot be emptied; optional ones can", () => {
    expect(validateProfileValue("plant", "  ")).toMatch(/cannot be empty/);
    expect(validateProfileValue("class_status_fallback", "")).toMatch(/cannot be empty/);
    expect(validateProfileValue("translate_ollama_url", "")).toBeNull();
    const rest = { ...values };
    delete rest.plant;
    expect(validateProfile(rest)).toEqual([{ key: "plant", message: expect.stringMatching(/missing/) }]);
  });

  it.each([
    ["plant", "230", /4 characters/],
    ["storage_type", "E2", /3 characters/],
    ["val_class_new", "30A0", /4 digits/],
    ["price_control", "X", /One of: S {2}V/],
    ["batch_managed", "J", /Y or N/],
    ["hist_periods", "1000", /0 to 999/],
    ["hist_periods", "1.5", /whole number/],
    ["rounding_value", "abc", /A number/],
    ["date_format", "DD/MM/YY", /One of/],
    ["profit_center", "12345678901", /At most 10/],
  ])("%s = %j is refused", (k, v, msg) => {
    expect(validateProfileValue(k, v)).toMatch(msg);
  });

  it("accepts SAP-style values and upper-cases codes", () => {
    expect(validateProfileValue("rounding_value", "0,5")).toBeNull();
    expect(validateProfileValue("decimal_separator", ".")).toBeNull();
    expect(normaliseProfileValue("storage_loc", " 023e ")).toBe("023E");
    expect(normaliseProfileValue("batch_managed", "y")).toBe("Y");
    expect(normaliseProfileValue("industry_sector", " Electronics industry ")).toBe("Electronics industry");
  });

  it("finds the value the sheet marks with check!; E23 is proven in C48, another value is not", () => {
    const flagged = Object.entries(values)
      .filter(([k, v]) => needsCheck(k, v as never))
      .map(([k]) => k)
      .sort();
    expect(flagged).toEqual(["unv_price_control"]);
    expect(needsCheck("storage_type", { value: "E20", note: "check!" })).toBe(true);
  });
});
