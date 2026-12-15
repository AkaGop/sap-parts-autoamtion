/** M9.7 SAP Monitor (decision 90): drop the results file, tiles, reasons, files; waiting parts by hand; rights. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fillResults } from "./sap-results";

async function switchOn(page: Page) {
  await page.goto("/#/settings/workflow");
  await page.getByRole("switch", { name: "To-fill Excel" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();
}

/** The sample data has one part that is waiting already (sent before, its file is not kept). */
const SAMPLE_WAITING = 1;

/** Parts, step 3: the SAP file for the two P50 parts that are Ready for SAP. */
async function sendP50(page: Page): Promise<string> {
  await page.goto("/#/parts");
  await page.getByRole("button", { name: /^Create SAP file/ }).click({ timeout: 30_000 });
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  // two of them; the sample parts that were in Ready for check are in the list too (decision 91)
  const boxes = dlg.getByTestId("export-parts").getByRole("checkbox");
  await expect(boxes).toHaveCount(5);
  for (const i of [2, 3, 4]) await boxes.nth(i).uncheck();
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Create 2 part(s) in SAP" }).click();
  const path = join(tmpdir(), `SAP_request_${Date.now()}_${Math.random().toString(36).slice(2)}_P50.txt`);
  await (await download).saveAs(path);
  await expect(page.getByTestId("open-monitor")).toContainText(
    `${2 + SAMPLE_WAITING} part(s) waiting for results`,
  );
  return path;
}

const tile = (page: Page, o: string) => page.getByTestId(`monitor-${o}`);

test("SAP Monitor: results file in, every tile opens its list, the reason shows its parts", async ({
  page,
}) => {
  await switchOn(page);
  const request = await sendP50(page);
  await page.getByTestId("open-monitor").click();
  await expect(tile(page, "waiting").locator(".kpi-tile-value")).toHaveText(String(2 + SAMPLE_WAITING));
  const created = Number(await tile(page, "created").locator(".kpi-tile-value").textContent());
  // the SAP file can be downloaded again on a waiting part
  const again = page.waitForEvent("download");
  await page.getByTestId("monitor-list").getByRole("button", { name: "Download again" }).first().click();
  expect((await again).suggestedFilename()).toMatch(/^SAP_request_.*_P50\.txt$/);

  const file = await fillResults(request, {
    2: { matnr: "2490001", status: "OK", seconds: "40.0" },
    3: { status: "ERROR", message: "[SP09] Vendor 1234567 is blocked", seconds: "20.0" },
  });
  await page.locator("#monitor-result-file").setInputFiles(file);
  await page.getByRole("button", { name: "Take 2 result(s)" }).click();
  // a failed part: its list opens by itself
  await expect(page).toHaveURL(/#\/sap-monitor\/failed$/);
  await expect(tile(page, "failed").locator(".kpi-tile-value")).toHaveText("1");
  await expect(tile(page, "waiting").locator(".kpi-tile-value")).toHaveText(String(SAMPLE_WAITING));
  await expect(tile(page, "created").locator(".kpi-tile-value")).toHaveText(String(created + 1));
  await expect(page.getByTestId("monitor-list")).toContainText("Vendor 1234567 is blocked");

  await tile(page, "created").click();
  await expect(page.getByTestId("monitor-list")).toContainText("2490001");
  await expect(page.getByTestId("monitor-list")).toContainText("OK / OK / OK");
  await tile(page, "duplicate").click();
  await expect(page.getByRole("heading", { name: "No parts here" })).toBeVisible();

  await page.getByRole("button", { name: "[SP09] Vendor … is blocked" }).click();
  await expect(page).toHaveURL(/#\/sap-monitor\/failed$/);
  await expect(page.getByTestId("monitor-list").locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Show all failed parts" }).click();
  await expect(page.getByRole("button", { name: "Show all failed parts" })).toHaveCount(0);

  const run = page.getByTestId("monitor-runs").locator("tbody tr").first();
  await expect(run.locator("td.num")).toHaveText(["2", "0", "1", "0", "1", "30.0"]);
  await run.getByRole("button", { name: "Show", exact: true }).click();
  await expect(tile(page, "created").locator(".kpi-tile-value")).toHaveText("1");
  await page.getByRole("radio", { name: "C48" }).check({ force: true });
  await expect(page.getByRole("combobox", { name: "SAP file" })).toHaveValue("");
});

test("SAP Monitor: a waiting part without a results file - SAP number or Not created by hand", async ({
  page,
}) => {
  await switchOn(page);
  await sendP50(page);
  await page.goto("/#/sap-monitor/waiting");
  const rows = page.getByTestId("monitor-list").locator("tbody tr").filter({ hasText: "Download again" });
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole("button", { name: "Enter SAP number" }).click();
  await page.getByLabel("SAP material no.").fill("2490002");
  await page.getByRole("button", { name: "Save - part is created" }).click();
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("button", { name: "Not created" }).click();
  await page.getByLabel("Why was it not created?").fill("Wrong supplier");
  await page.getByRole("button", { name: "Move back to Ready for SAP" }).click();
  await expect(tile(page, "failed").locator(".kpi-tile-value")).toHaveText("1");
  await tile(page, "failed").click();
  await expect(page.getByTestId("monitor-list")).toContainText("Wrong supplier");
  await expect(page.getByTestId("monitor-list")).toContainText("entered by hand");
});

test("SAP Monitor: the dashboard tiles open it; a file that is no results file says so", async ({ page }) => {
  await switchOn(page);
  await page.goto("/#/dashboard");
  await page.getByTestId("dash-kpis").getByText("Waiting for SAP").click();
  await expect(page).toHaveURL(/#\/sap-monitor\/waiting$/);
  await page
    .locator("#monitor-result-file")
    .setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("import-problem")).toBeVisible();
});

for (const theme of ["dark", "light", "hc"])
  for (const width of [1195, 1856])
    test(`SAP Monitor: nothing cut off or wider than the page, accessible (${theme}, ${width} px)`, async ({
      page,
    }) => {
      await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
      await page.setViewportSize({ width, height: 900 });
      await switchOn(page);
      const request = await sendP50(page);
      const file = await fillResults(request, {
        2: { matnr: "2490003", status: "PARTIAL", message: "UNV not reached", seconds: "40.0" },
        3: { status: "ERROR", message: `[SP09] ${"A long message from SAP ".repeat(7)}`, seconds: "20.0" },
      });
      await page.goto("/#/sap-monitor");
      await page.locator("#monitor-result-file").setInputFiles(file);
      await page.getByRole("button", { name: "Take 2 result(s)" }).click();
      await expect(page.getByTestId("monitor-reasons")).toBeVisible();
      for (const o of ["waiting", "failed", "created"]) {
        await tile(page, o).click();
        await page.getByTestId("monitor-list").waitFor();
        const wide = await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll("#main, .panel, .kpi-tile, .step-box, .table-wrap"),
          ]
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map(
              (e) =>
                `${e.firstElementChild?.getAttribute("data-testid") ?? e.className} ${e.scrollWidth}/${e.clientWidth}`,
            ),
        );
        expect(wide).toEqual([]);
        const found = await new AxeBuilder({ page }).include("#main").analyze();
        expect(
          found.violations
            .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
            .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
        ).toEqual([]);
      }
    });
