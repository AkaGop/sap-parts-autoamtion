import { test, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M5.3");
const setup = async (page: Page, theme: string, height = 900) => {
  await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
  await page.setViewportSize({ width: 1440, height });
};
const dismiss = async (page: Page) => {
  await page.addStyleTag({ content: ".toast { display: none !important; }" });
  for (const b of await page.getByRole("button", { name: "Dismiss" }).all())
    await b.click({ timeout: 2000 }).catch(() => {});
};

test("M5.3 import preview of the filled file (light)", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "light", 900);
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK", message: "Use for: AOI (3 characters)" },
    3: { status: "ERROR", message: "Basic data 1: material group 3602 not allowed for this material type" },
  });
  await dismiss(page);
  await page.locator("#result-file").setInputFiles(file);
  await page.getByTestId("import-preview").waitFor();
  await page.screenshot({ path: `${OUT}/01-import-preview.png`, animations: "disabled" });
});

test("M5.3 hand-over with SAP results (dark)", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "dark", 1250);
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { status: "ERROR", message: "Basic data 1: material group 3602 not allowed for this material type" },
  });
  await page.locator("#result-file").setInputFiles(file);
  await page.getByRole("button", { name: /^Take \d result/ }).click();
  await page.getByText("1 part(s) created, 1 not created").waitFor();
  await dismiss(page);
  await page.screenshot({
    path: `${OUT}/02-handover-results-dark.png`,
    animations: "disabled",
  });
});

test("M5.3 SAP number by hand (light)", async ({ page }) => {
  test.setTimeout(120_000);
  await setup(page, "light", 760);
  await exportP50(page);
  await dismiss(page);
  await page
    .getByTestId("handover-parts")
    .locator("tbody tr")
    .first()
    .getByRole("button", { name: "Enter SAP number" })
    .click();
  await page.locator("#sap-matnr").fill("6023201");
  await page.screenshot({ path: `${OUT}/03-enter-number.png`, animations: "disabled" });
});
