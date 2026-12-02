/**
 * Smoke test on the production build: one quick pass through the main flow.
 * It grows with every phase (see docs/PLAN.md); each block names the phase it covers.
 */
import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";
import { VIEWS } from "../src/shell/routes";

test("phase 0: app starts, loads test data, every page opens, act-as works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.dashboard"], { timeout: 30_000 });

  for (const v of VIEWS.filter((x) => x.inMenu)) {
    await page.goto(`/#/${v.key}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en[v.label]);
  }

  await page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) }).click();
  await page.getByRole("menuitemradio", { name: /Test Manager/ }).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Manager");

  expect(errors).toEqual([]);
});
