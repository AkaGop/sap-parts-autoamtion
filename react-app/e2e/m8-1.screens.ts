/** M8.1 SAP hand-over without hand-over numbers (decision 76): tabs, drop box, import preview, copy view. */
import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults, openSapTab } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M8.1");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const dismiss = async (page: Page) => {
  await page.addStyleTag({ content: ".toast { display: none !important; }" });
  for (const b of await page.getByRole("button", { name: "Dismiss" }).all())
    await b.click({ timeout: 2000 }).catch(() => {});
};
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });

test("M8.1 To export tab (light)", async ({ page }) => {
  await setup(page, "light", 760);
  await openSapTab(page, "To export");
  await page.getByTestId("sap-export").waitFor({ timeout: 30_000 });
  await shot(page, "01-to-export");
});

test("M8.1 Waiting tab with the drop box and the import preview", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "dark", 760);
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { status: "ERROR", message: "Basic data 1: material group 3602 not allowed for this material type" },
  });
  await dismiss(page);
  await shot(page, "02-waiting-dark");
  await page.locator("#result-file").setInputFiles(file);
  await page.getByTestId("import-preview").waitFor();
  await shot(page, "03-import-preview-dark");
  await page.getByRole("button", { name: /^Take \d result/ }).click();
  await page.getByRole("tab", { name: /^To export \(2\)/ }).waitFor(); // the failed part is back
  await page.getByRole("tab", { name: /^Done/ }).click();
  await page.getByTestId("sap-done").waitFor();
  await shot(page, "04-done-dark");
});

test("M8.1 copy view: Copy all and the SAP number box, then Already created (light)", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "light", 900);
  await openSapTab(page, "To export");
  await page.getByTestId("sap-export").locator(".row-title").first().click();
  await page.getByTestId("copy-view").waitFor({ timeout: 30_000 });
  await page.locator("#sap-matnr").fill("6024242");
  await shot(page, "05-copy-view");
  await page.getByTestId("sap-number-bar").getByRole("button", { name: "Save" }).click();
  await page.getByTestId("sap-done").waitFor();
  await dismiss(page);
  await shot(page, "06-already-created");
});
