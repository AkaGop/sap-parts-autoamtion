import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { actAs } from "./act-as";
import { test } from "./start-data";
import { en } from "../src/i18n/en";

const ready = (page: Page) => page.locator(".setting-row").first().waitFor({ timeout: 30_000 });

test("change settings, save, and they survive a reload; a link to an old tab opens General", async ({
  page,
}) => {
  await page.goto("/#/settings/checks");
  await ready(page);
  await expect(page.locator(".setting-row")).toHaveCount(5);
  await expect(page.getByRole("tab", { name: en["settings.general"] })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const strict = page.getByRole("switch", { name: en["setting.checks.supplierStrict.label"] });
  const systems = page.getByRole("group", { name: en["setting.masterList.systems.label"] });
  await strict.click();
  await systems.getByRole("checkbox", { name: en["option.C48"] }).check();
  await expect(page.getByText("2 unsaved change(s)").first()).toBeVisible();
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Settings saved (2)")).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(strict).not.toBeChecked();
  await expect(systems.getByRole("checkbox", { name: en["option.C48"] })).toBeChecked();
  // the choice of the supplier check is made together with the list it checks
  await page.getByRole("link", { name: en["settings.toSuppliers"] }).click();
  await expect(page.locator('table[data-entity="suppliers"]')).toBeVisible();
});

test("invalid values show an error and cannot be saved; discard restores", async ({ page }) => {
  await page.goto("/#/settings");
  await ready(page);
  const systems = page.getByRole("group", { name: en["setting.masterList.systems.label"] });
  await systems.getByRole("checkbox", { name: en["option.P50"] }).uncheck();
  await expect(page.getByText("Enter at least one value")).toBeVisible();
  await expect(page.getByRole("button", { name: en["common.save"] })).toBeDisabled();
  await page.getByRole("button", { name: en["common.discard"] }).click();
  await expect(systems.getByRole("checkbox", { name: en["option.P50"] })).toBeChecked();
});

test("machine manufacturers: the names used until now are taken over once, then edited like any list", async ({
  page,
}) => {
  await page.goto("/#/settings/reference/machineNames");
  await page.getByRole("button", { name: en["ref.takeOver"] }).click();
  await expect(page.getByText("5 name(s) added")).toBeVisible();
  await expect(page.locator('tr[data-row="HIRATA MAG"]')).toContainText("Hirata");
  await expect(page.getByRole("button", { name: en["ref.takeOver"] })).toHaveCount(0);
});

test("without the settings right the page is read-only", async ({ page }) => {
  await page.goto("/#/settings/general");
  await ready(page);
  await actAs(page, "requester@example.invalid");
  await expect(page.getByText(en["common.readOnly"])).toBeVisible();
  await expect(page.getByRole("switch", { name: en["setting.checks.supplierStrict.label"] })).toBeDisabled();
});

for (const theme of ["dark", "light"]) {
  test(`settings have no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.goto("/#/settings/general");
    await ready(page);
    const r = await new AxeBuilder({ page }).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  });
}
