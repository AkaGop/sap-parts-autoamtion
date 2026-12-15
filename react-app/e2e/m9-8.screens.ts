/** M9.8 (decisions 92 to 94): from the empty app to the archived quote, every screen on the way. */
import { test } from "@playwright/test";
import { resolve } from "node:path";
import { fillExcel, HIRATA, openParts, pdfToExcel, saveFilled, STEPAN } from "./one-way";
import { fillResults } from "./sap-results";

const OUT = resolve(import.meta.dirname, "../../docs/screenshots/M9.8");

for (const [theme, width] of [
  ["dark", 1195],
  ["dark", 1856],
  ["light", 1440],
] as const)
  test(`M9.8 one way of working (${theme}, ${width} px)`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
    await page.setViewportSize({ width, height: 900 });
    const shot = async (name: string) => {
      await page.addStyleTag({ content: ".toast { display: none !important; }" });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${name}-${theme}-${width}.png`, animations: "disabled" });
    };
    await openParts(page);
    await page.getByRole("heading", { name: "No quote in work" }).waitFor();
    await shot("01-parts-empty");
    await page.goto("/#/sap-monitor");
    await page.getByRole("heading", { name: "No SAP run in work" }).waitFor();
    await shot("02-monitor-empty");

    const hirata = await pdfToExcel(page, HIRATA, { lines: 3 });
    await page.getByTestId("quote-board").waitFor();
    await shot("03-parts-waiting-for-excel");
    const filled = await fillExcel(hirata.path, { leave: { 2: ["reorder_point"] } });
    await page.locator("#to-fill-file").setInputFiles(filled);
    await page.getByTestId("to-fill-preview").waitFor({ timeout: 30_000 });
    await shot("04-preview-on-the-page");
    await page.getByRole("button", { name: "Close without saving" }).click();
    const text = await saveFilled(page, filled);
    await page.getByTestId("to-fill-result").waitFor();
    await shot("05-saved-and-text-file");

    const stepan = await pdfToExcel(page, STEPAN, { system: "C48" });
    const stepanText = await saveFilled(page, await fillExcel(stepan.path));
    await page.getByTestId("to-fill-result").waitFor();
    await openParts(page);
    await page.reload();
    await page.getByTestId("quote-board").waitFor();
    await shot("06-parts-quotes-in-work");

    await page.goto("/#/sap-monitor");
    await page.getByTestId("monitor-list").waitFor();
    await shot("07-monitor-waiting");
    let count = 0;
    const give = async (file: string) => {
      await page.locator("#monitor-result-file").setInputFiles(file);
      await page.getByTestId("run-created").nth(count).waitFor();
      count++;
    };
    await give(
      await fillResults(
        text.path,
        {
          2: {
            matnr: "2490001",
            status: "OK",
            seconds: "41.5",
            german: true,
            message:
              "class status 3 (mandatory empty: Connection type*; Material*; ) | With price control V, enter a moving average price",
          },
          3: { status: "ERROR", message: "[SP09] Vendor 1234567 is blocked for plant 0230", seconds: "18.2" },
        },
        true,
      ),
    );
    const list = page.getByTestId("monitor-list").filter({ hasText: "2490001" });
    await list.locator(".monitor-row").first().click();
    await page.getByTestId("monitor-detail").waitFor();
    await shot("08-monitor-run-details");
    await give(
      await fillResults(stepanText.path, { 2: { matnr: "2490002", status: "OK", seconds: "39" } }, true),
    );
    await page.getByTestId("quotes-finished").waitFor();
    await shot("09-monitor-quote-finished");
    await page.getByTestId("monitor-run").first().getByRole("button", { name: "Archive" }).click();
    await page.getByRole("radio", { name: /^Archived/ }).check({ force: true });
    await page.getByTestId("monitor-run").waitFor();
    await shot("09b-monitor-archived");

    await openParts(page);
    await page.getByTestId("quote-board").waitFor();
    await shot("10-parts-done");
    await page.goto("/#/quotes");
    await page.getByTestId("quotes-table").waitFor();
    await shot("11-quotes-in-work");
    await page
      .getByTestId("quotes-table")
      .getByRole("link", { name: /Hirata/ })
      .first()
      .click();
    await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
    await shot("12-quote-page");
    await openParts(page);
    const done = page.getByTestId("quote-board").locator("tbody tr").filter({ hasText: "Stepan" });
    await done.getByRole("button", { name: "Archive" }).click();
    await done.waitFor({ state: "detached" });
    await page.goto("/#/quotes");
    await page.getByRole("radio", { name: /^Archived/ }).check({ force: true });
    await page.getByTestId("quotes-table").waitFor();
    await shot("13-quotes-archived");
    await page
      .getByTestId("quotes-table")
      .getByRole("link", { name: /Stepan/ })
      .first()
      .click();
    await page.getByTestId("quote-lines").waitFor({ timeout: 30_000 });
    await shot("14-archived-quote-page");
    await page.goto("/#/dashboard");
    await page.getByTestId("dash-kpis").waitFor();
    await shot("15-dashboard");
  });
