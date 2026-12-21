import { actAs } from "./act-as";
import { test } from "./start-data";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../test-results/screenshots/M0.4");

test("M0.4 user menu with roles, act-as and reset", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "dark"));
  await page.goto("/#/dashboard");
  await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: /user menu/i }).click();
  await page.screenshot({ path: `${OUT}/01-user-menu-admin.png`, animations: "disabled" });
  await actAs(page, "requester@example.invalid");
  await page.getByRole("button", { name: /user menu/i }).click();
  await page.screenshot({ path: `${OUT}/02-acting-as-requester.png`, animations: "disabled" });
});

test("M0.4 start screen while the start data loads", async ({ page }) => {
  await page.route("**/seed/seed.json", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/");
  await page.getByText("Loading the start data").waitFor();
  await page.screenshot({ path: `${OUT}/03-start-loading.png`, animations: "disabled" });
});
