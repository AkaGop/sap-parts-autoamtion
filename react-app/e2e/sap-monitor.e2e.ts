/** SAP Monitor (decision 95): drop the results file, one panel per run, details per part, archive, by hand. */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, quoteRow, sendP50, test } from "./sample-data";
import { fillResults } from "./sap-results";

const runs = (page: Page) => page.getByTestId("monitor-run");
const part = (page: Page, text: string) => runs(page).locator(".monitor-row").filter({ hasText: text });

test("one file with results and log: saved at once, details per part, then archived and back", async ({
  page,
}) => {
  const request = await sendP50(page);
  await expect(page.getByTestId("open-monitor")).toContainText("3 part(s) waiting for results");
  await page.getByTestId("open-monitor").click();
  // only the two tiles; no figures, filters or tables of files
  await expect(page.locator(".monitor-top > *")).toHaveCount(2);
  await expect(page.locator(".kpi-tile")).toHaveCount(0);
  await expect(runs(page).getByTestId("run-waiting")).toHaveText("2 waiting");
  const again = page.waitForEvent("download");
  await runs(page).getByRole("button", { name: "Text file", exact: true }).click();
  expect((await again).suggestedFilename()).toMatch(/^SAP_request_.*_P50\.txt$/);

  const file = await fillResults(
    request,
    {
      2: {
        matnr: "2490001",
        status: "OK",
        seconds: "40.0",
        german: true,
        message:
          "class status 3 (mandatory empty: Connection type*; Material*; ) | NEW was already in SAP, not changed",
      },
      3: { status: "ERROR", message: "[SP09] Vendor 1234567 is blocked", seconds: "20.0" },
    },
    true,
  );
  await page.locator("#monitor-result-file").setInputFiles(file);
  await expect(page.getByText("Results saved: 1 part(s) created, 1 not created")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(runs(page).getByTestId("run-created")).toHaveText("1 created");
  await expect(runs(page).getByTestId("run-toCheck")).toHaveText("1 to check");
  await expect(runs(page)).toContainText("1.5 min");

  const created = part(page, "2490001");
  await expect(created.locator("td").nth(3)).toHaveText("Already there");
  await expect(created.locator("td").nth(4)).toHaveText("Created");
  await expect(created.locator("td").nth(5)).toHaveText("40 s");
  await expect(created).toContainText("Created, please check");
  await created.click();
  const detail = page.getByTestId("monitor-detail");
  await expect(detail).toContainText("Class values are missing: Connection type");
  await expect(detail).toContainText("Empty in SAP, as for all parts: Material");
  await expect(detail).toContainText("shows the German text, not the English one");
  await expect(detail.getByTestId("monitor-searches").locator("li")).toHaveCount(2);
  await expect(detail).toContainText("main record 20.0 s");
  // the keyboard way: the button in the line
  await part(page, "Failed").getByRole("button").press("Enter");
  await expect(detail).toHaveCount(1);
  await expect(detail).toContainText("Vendor 1234567 is blocked");

  // the same file again changes nothing
  await page.locator("#monitor-result-file").setInputFiles(file);
  await expect(page.getByText("The details of the log are saved")).toBeVisible();
  await expect(runs(page).getByTestId("run-created")).toHaveText("1 created");

  await runs(page).getByRole("button", { name: "Archive" }).click();
  await expect(runs(page)).toHaveCount(0);
  await page.getByRole("radio", { name: "Archived (1)" }).check({ force: true });
  await runs(page).getByRole("button", { name: "Bring back" }).click();
  await expect(runs(page)).toHaveCount(1);
  await expect(page.getByRole("radio")).toHaveCount(0);
});

test("a failed part gets a new text file on its run, after the P50 question", async ({ page }) => {
  const request = await sendP50(page);
  const file = await fillResults(request, {
    2: { matnr: "2490001", status: "OK" },
    3: { status: "ERROR", message: "No class" },
  });
  await page.goto("/#/sap-monitor");
  await page.locator("#monitor-result-file").setInputFiles(file);
  await page.getByTestId("new-text-file").click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("P50 is the real SAP system");
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Get text file" }).click();
  expect((await download).suggestedFilename()).toMatch(/^SAP_request_.*_P50\.txt$/);
  await expect(runs(page)).toHaveCount(2);
  await expect(runs(page).first().getByTestId("run-waiting")).toHaveText("1 waiting");
  await expect(part(page, "Sent again later")).toHaveCount(1);
  await page.goto("/#/parts");
  await expect(quoteRow(page, "Festo")).toContainText("2 waiting for SAP");
});

test("a waiting part without a results file: SAP number or Not created by hand; archive asks", async ({
  page,
}) => {
  await sendP50(page);
  await page.goto("/#/sap-monitor/waiting");
  const waiting = part(page, "Waiting for SAP");
  await expect(waiting).toHaveCount(2);
  await runs(page).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("dialog")).toContainText("2 part(s) of this run are still waiting");
  await page.keyboard.press("Escape");
  await waiting.first().click();
  await page.getByRole("button", { name: "Enter SAP number" }).click();
  await page.getByLabel("SAP material no.").fill("2490002");
  await page.getByRole("button", { name: "Save - part is created" }).click();
  await expect(waiting).toHaveCount(1);
  await waiting.click();
  await page.getByRole("button", { name: "Not created" }).click();
  await page.getByLabel("Why was it not created?").fill("Wrong supplier");
  await page.getByRole("button", { name: "Move back to Ready for SAP" }).click();
  await expect(waiting).toHaveCount(0);
  await expect(page.getByTestId("monitor-detail")).toContainText("Wrong supplier");
  await expect(page.getByTestId("monitor-detail")).toContainText("Entered by hand");
});

test("the dashboard opens SAP Monitor; a file that is no results file says so", async ({ page }) => {
  await page.goto("/#/dashboard");
  await page.getByTestId("dash-kpis").getByText("Waiting for SAP").click();
  await expect(page).toHaveURL(/#\/sap-monitor\/waiting$/);
  await page
    .locator("#monitor-result-file")
    .setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  const problem = page.getByTestId("import-problem");
  await expect(problem).toContainText("x.txt: ");
  await problem.getByRole("button", { name: "Close" }).click();
  await expect(problem).toHaveCount(0);
});

for (const theme of ["dark", "light", "hc"])
  for (const width of [1195, 1856])
    test(`SAP Monitor: nothing cut off or wider than the page, accessible (${theme}, ${width} px)`, async ({
      page,
    }) => {
      await page.addInitScript((th) => localStorage.setItem("sap.theme", th), theme);
      await page.setViewportSize({ width, height: 900 });
      const request = await sendP50(page);
      const file = await fillResults(
        request,
        {
          2: {
            matnr: "2490003",
            status: "PARTIAL",
            message: "UNV not reached | class status 3 (mandatory empty: Connection type*; Material*; )",
            seconds: "40.0",
            german: true,
          },
          3: { status: "ERROR", message: `[SP09] ${"A long message from SAP ".repeat(7)}`, seconds: "20.0" },
        },
        true,
      );
      await page.goto("/#/sap-monitor");
      await page.locator("#monitor-result-file").setInputFiles(file);
      await page.getByTestId("run-failed").waitFor();
      for (const o of ["2490003", "Failed"]) {
        await part(page, o).click();
        await page.getByTestId("monitor-detail").waitFor();
        const wide = await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll("#main, .panel, .step-box, .table-wrap, .monitor-detail"),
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
