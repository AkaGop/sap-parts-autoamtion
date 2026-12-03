import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M3.4");
const open = async (page: Page, id: string, theme: string, actAs?: string) => {
  await page.addInitScript(
    ([th, who]) => {
      localStorage.setItem("sap.theme", th!);
      if (who) sessionStorage.setItem("sap.actAs", who);
    },
    [theme, actAs ?? ""],
  );
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.goto(`/#/parts/${id}`);
  await page.locator(".part-form").waitFor({ timeout: 30_000 });
};
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });

test("M3.4 To fill: submit blocked by check errors (dark)", async ({ page }) => {
  await open(page, "SP-2026-00002", "dark");
  await shot(page, "01-to-fill-blocked");
});

test("M3.4 Ready for check as Manager: approve / send back / cancel (light)", async ({ page }) => {
  await open(page, "SP-2026-00006", "light", "manager@example.invalid");
  await shot(page, "02-ready-for-check-manager");
});

test("M3.4 cancel dialog (copper)", async ({ page }) => {
  await open(page, "SP-2026-00006", "copper");
  await page.getByTestId("part-actions").getByText("More", { exact: true }).click();
  await page.getByRole("button", { name: "Cancel part" }).click();
  await page.getByRole("dialog").getByLabel("Reason *").fill("Duplicate of SP-2026-00009");
  await shot(page, "03-cancel-dialog");
});

test("M3.4 cancelled part with reason and reopen (dark)", async ({ page }) => {
  await open(page, "SP-2026-00016", "dark");
  await shot(page, "04-cancelled");
});

test("M3.4 created part: admin correction (light)", async ({ page }) => {
  await open(page, "SP-2026-00013", "light");
  await page.getByRole("button", { name: "Correct (admin)" }).click();
  await shot(page, "05-admin-correction");
});
