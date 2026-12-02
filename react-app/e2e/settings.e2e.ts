import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";
import { SETTING_GROUPS } from "../src/domain/settings-registry";

const ready = (page: Page) => page.locator(".setting-row").first().waitFor({ timeout: 30_000 });

test("change settings, save, and they survive a reload", async ({ page }) => {
  await page.goto("/#/settings/workflow");
  await ready(page);
  const approval = page.getByRole("switch", { name: en["setting.workflow.approval.label"] });
  await expect(approval).not.toBeChecked();
  await approval.click();
  await page.getByLabel(en["setting.workflow.cancelReasonMin.label"]).fill("12");
  await expect(page.getByText("2 unsaved change(s)").first()).toBeVisible();
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Settings saved (2)")).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(page.getByRole("switch", { name: en["setting.workflow.approval.label"] })).toBeChecked();
  await expect(page.getByLabel(en["setting.workflow.cancelReasonMin.label"])).toHaveValue("12");
});

test("a profile setting is saved into the SAP profile", async ({ page }) => {
  await page.goto("/#/settings/texts");
  await ready(page);
  await page.getByRole("radio", { name: en["option.PO_TEXT"] }).check();
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();
  const moq = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => {
      const r = indexedDB.open("sap-parts-automation");
      r.onsuccess = () => res(r.result);
    });
    const rows = await new Promise<{ values: Record<string, { value: string }> }[]>((res) => {
      const r = db.transaction("sapProfiles").objectStore("sapProfiles").getAll();
      r.onsuccess = () => res(r.result);
    });
    return rows[0]!.values.moq_use!.value;
  });
  expect(moq).toBe("PO_TEXT");
});

test("invalid values show an error and cannot be saved; discard restores", async ({ page }) => {
  await page.goto("/#/settings/checks");
  await ready(page);
  const groups = page.getByLabel(en["setting.checks.allowedMaterialGroups.label"]);
  await groups.fill("3608-3601");
  await expect(page.getByText("Range 3608-3601 goes backwards")).toBeVisible();
  await expect(page.getByRole("button", { name: en["common.save"] })).toBeDisabled();
  await page.getByRole("button", { name: en["common.discard"] }).click();
  await expect(groups).toHaveValue("3601-3608");
});

test("PO text template: placeholder chips and live preview", async ({ page }) => {
  await page.goto("/#/settings/texts");
  await ready(page);
  const row = page.locator('[data-setting="texts.poTextEn"]');
  await row.getByRole("button", { name: "{moq}" }).click();
  await expect(row.locator("pre")).toContainText("PUMP, DIAPHRAGM2");
  await row.getByRole("textbox").fill("{mfr_part_no} {nope}");
  await expect(row.getByText("Unknown placeholder: {nope}")).toBeVisible();
});

test("without the settings right the page is read-only", async ({ page }) => {
  await page.goto("/#/settings/workflow");
  await ready(page);
  await page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) }).click();
  await page.getByRole("menuitemradio", { name: /Test Requester/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText(en["common.readOnly"])).toBeVisible();
  await expect(page.getByRole("switch", { name: en["setting.workflow.approval.label"] })).toBeDisabled();
});

for (const theme of ["dark", "light"]) {
  test(`settings tabs have no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    for (const g of SETTING_GROUPS) {
      await page.goto(`/#/settings/${g}`);
      await ready(page);
      const r = await new AxeBuilder({ page }).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${g}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
