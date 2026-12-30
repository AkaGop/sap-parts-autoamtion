/** Check against SAP (M15.1): drop the MB52 list, choose unknown columns, look at the lists, take them as Excel. */
import { expect, test } from "./sample-data";

const file = (rows: string[][]) => ({
  name: "MB52.txt",
  mimeType: "text/plain",
  buffer: Buffer.from(rows.map((r) => r.join("\t")).join("\r\n")),
});

test("a list from SAP is compared; the dashboard knows when", async ({ page }) => {
  await page.goto("/#/sap-monitor");
  await page.getByTestId("open-sap-check").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check against SAP");
  const input = page.locator("#sap-check-file");
  await input.setInputFiles(
    file([
      ["Artikel", "Bezeichnung", "Plant"],
      ["777001", "Made by hand in SAP", "0230"],
    ]),
  );
  const go = page.getByRole("button", { name: "Compare" });
  await expect(go).toBeDisabled();
  await page.getByLabel("SAP material number").selectOption({ label: "Artikel" });
  await page.getByLabel("Description", { exact: true }).selectOption({ label: "Bezeichnung" });
  await go.click();
  await expect(page.getByTestId("check-n-unknown")).toContainText("1");
  await expect(page.getByTestId("stats-check-unknown")).toContainText("Made by hand in SAP");
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Lists to Excel" }).click();
  expect((await saved).suggestedFilename()).toMatch(/^SAP_check_\d{4}-\d\d-\d\d\.xlsx$/);
  await expect(page.getByTestId("stats-check-runs").locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-|Q-\d{4}-|HO-\d{4}-/);

  await input.setInputFiles(file([["nothing"], ["here"]]));
  await expect(page.getByTestId("sap-check-error")).toContainText("cannot be read");

  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-sap-check")).toContainText("Last check against SAP: 0 day(s) ago");
});
