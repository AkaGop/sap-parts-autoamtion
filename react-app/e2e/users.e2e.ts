import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";

const usersReady = (page: Page) => page.locator("tr[data-user]").first().waitFor({ timeout: 30_000 });
const userMenu = (page: Page) => page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) });

test("add a user with a role; it appears in the act-as list", async ({ page }) => {
  await page.goto("/#/settings/users");
  await usersReady(page);
  await page.getByRole("button", { name: en["users.add"] }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(en["users.name"]).fill("Eva Engineer");
  await dlg.getByLabel(en["users.email"]).fill("Eva@Example.invalid");
  await dlg.getByRole("checkbox", { name: "Key user" }).check();
  await dlg.getByRole("button", { name: en["common.add"] }).click();
  await expect(page.locator('tr[data-user="eva@example.invalid"]')).toContainText("Key user");
  await userMenu(page).click();
  await expect(page.getByRole("menuitemradio", { name: /Eva Engineer/ })).toBeVisible();
});

test("the last admin cannot remove their own admin role", async ({ page }) => {
  await page.goto("/#/settings/users");
  await usersReady(page);
  await page.getByRole("button", { name: /Edit Local Admin/ }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("checkbox", { name: "Admin" }).uncheck();
  await dlg.getByRole("button", { name: en["common.saveShort"] }).click();
  await expect(dlg.getByRole("alert")).toContainText("nobody who can manage users");
});

test("the role Admin has all rights, fixed", async ({ page }) => {
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  const boxes = page.getByRole("checkbox", { name: / - Admin$/ });
  expect(await boxes.count()).toBeGreaterThan(10);
  for (const box of await boxes.all()) {
    await expect(box).toBeChecked();
    await expect(box).toBeDisabled();
  }
  await expect(page.getByRole("columnheader", { name: /Admin/ })).toContainText("always all rights");
  await expect(page.getByRole("button", { name: "Edit Admin" })).toHaveCount(0);
});

test("rights matrix: give Requester the settings right; acting as Requester can now edit settings", async ({
  page,
}) => {
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  await page.getByRole("checkbox", { name: "Change settings and the SAP profile - Requester" }).check();
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Rights saved for 1 role(s)")).toBeVisible();
  await userMenu(page).click();
  await page.getByRole("menuitemradio", { name: /Test Requester/ }).click();
  await page.keyboard.press("Escape");
  await page.goto("/#/settings/workflow");
  await page.locator(".setting-row").first().waitFor();
  await expect(page.getByText(en["common.readOnly"])).toHaveCount(0);
  await expect(page.getByLabel(en["setting.workflow.cancelReasonMin.label"])).toBeEnabled();
});

test("role switch changes visible buttons: Requester cannot add users or roles", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.goto("/#/settings/users");
  await usersReady(page);
  await expect(page.getByRole("button", { name: en["users.add"] })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor();
  await expect(page.getByRole("button", { name: en["roles.add"] })).toHaveCount(0);
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
});

test("add, rename and delete a role", async ({ page }) => {
  await page.goto("/#/settings/roles");
  await page.locator("table.rights-grid").waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: en["roles.add"] }).click();
  await page.getByRole("dialog").getByLabel(en["roles.name"]).fill("Approver");
  await page.getByRole("dialog").getByLabel(en["roles.copyFrom"]).selectOption("Manager");
  await page.getByRole("dialog").getByRole("button", { name: en["common.add"] }).click();
  await expect(page.getByRole("checkbox", { name: "Cancel parts - Approver" })).toBeChecked();
  await page.getByRole("button", { name: "Edit Approver" }).click();
  await page.getByRole("dialog").getByLabel(en["roles.name"]).fill("Checker");
  await page.getByRole("dialog").getByRole("button", { name: en["common.saveShort"] }).click();
  await expect(page.getByRole("columnheader", { name: /Checker/ })).toBeVisible();
  await page.getByRole("button", { name: "Edit Checker" }).click();
  await page.getByRole("button", { name: en["roles.deleteRole"] }).click();
  await confirmWith(page, "Delete");
  await expect(page.getByRole("columnheader", { name: /Checker/ })).toHaveCount(0);
});

for (const theme of ["dark", "light"]) {
  test(`roles and users have no serious accessibility issues (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    for (const tab of ["roles", "users"]) {
      await page.goto(`/#/settings/${tab}`);
      await page.locator("table.grid").first().waitFor({ timeout: 30_000 });
      const r = await new AxeBuilder({ page }).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${tab}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
