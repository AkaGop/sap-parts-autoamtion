import { test } from "@playwright/test";
import { resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M0.1");
const STEPAN = resolve(import.meta.dirname, "../tests/fixtures/stepan-16621-1.pdf");

for (const scheme of ["light", "dark"] as const) {
  test(`M0.1 screens (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await page.screenshot({ path: `${OUT}/01-start-${scheme}.png`, fullPage: true });
    await page.getByTestId("pdf-input").setInputFiles(STEPAN);
    await page.getByTestId("pdf-result").waitFor();
    await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download test Excel" }).click(),
    ]);
    await page.getByTestId("excel-result").waitFor();
    await page.screenshot({ path: `${OUT}/02-checks-done-${scheme}.png`, fullPage: true });
  });
}
