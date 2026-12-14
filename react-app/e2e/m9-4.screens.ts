/** M9.4 (decision 87): the SAP note "NEW was already in SAP, not changed" on the Done tab and on the created part. */
import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { exportP50, fillResults } from "./sap-results";

test.setTimeout(120_000);
const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.4");

test("M9.4 SAP note: results preview, Done tab, part page (light)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("sap.theme", "light"));
  await page.setViewportSize({ width: 1440, height: 900 });
  const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
  const note = "NEW was already in SAP, not changed";
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK", message: note },
    3: { matnr: "6023102", status: "OK" },
  });
  await page.locator("#result-file").setInputFiles(file);
  await expect(page.getByTestId("import-preview")).toContainText(note);
  await shot("01-results-preview");
  await page.getByRole("button", { name: "Take 2 result(s)" }).click();
  await page.getByRole("tab", { name: /^Done/ }).click();
  const row = page.getByTestId("sap-done").locator("tbody tr", { hasText: "6023101" });
  await expect(row).toContainText(`SAP note: ${note}`);
  await shot("02-done-tab");
  await page.goto(`/#/parts/${await row.getAttribute("data-row")}`);
  await expect(page.getByTestId("workflow")).toContainText(`SAP note: ${note}`);
  await shot("03-part-page");
});
