import { en } from "../../src/i18n/en";
import { t } from "../../src/i18n/t";
import { VIEWS } from "../../src/shell/routes";
import { THEMES } from "../../src/ui/themes";

describe("text catalog", () => {
  it("fills placeholders and leaves unknown ones", () => {
    expect(t("page.comingIn", { milestone: "M3.1" })).toBe("Coming in milestone M3.1");
    expect(t("page.comingIn")).toBe("Coming in milestone {milestone}");
  });
  it("has no empty texts", () => {
    for (const [k, v] of Object.entries(en)) expect(v.trim(), k).not.toBe("");
  });
  it("covers every view and theme label", () => {
    for (const v of VIEWS) {
      expect(en[v.label]).toBeTruthy();
      expect(en[v.sub]).toBeTruthy();
    }
    for (const th of THEMES) expect(en[th.label]).toBeTruthy();
  });
});
