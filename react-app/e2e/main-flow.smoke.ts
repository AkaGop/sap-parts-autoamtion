/**
 * Smoke test on the production build: one quick pass through the main flow.
 * It grows with every phase; each block names the phase it covers.
 */
import { actAs } from "./act-as";
import { expect, sendP50, test } from "./sample-data";
import { resolve } from "node:path";
import { en } from "../src/i18n/en";
import { MENU } from "../src/shell/routes";
import { fillExcel, openParts, pdfToExcel, saveFilled, STEPAN } from "./one-way";
import { fillResults } from "./sap-results";

test("phase 0: app starts, loads test data, every page opens, rights of another user", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.dashboard"], { timeout: 30_000 });

  for (const v of MENU) {
    await page.goto(`/#/${v.key}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en[v.label]);
  }

  await actAs(page, "manager@example.invalid");
  await page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) }).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Manager");

  expect(errors).toEqual([]);
});

test("phase 1: settings, SAP profile, rights, audit log and backup work on the production build", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/#/settings/general");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  // the sample data starts with "Fill in Excel"
  await page.getByRole("radio", { name: en["option.APP"] }).check({ force: true });
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Settings saved (1)")).toBeVisible();

  await page.goto("/#/settings/sapProfile");
  await page.getByLabel("lot_size", { exact: true }).fill("EX");
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText(/SAP profile saved/)).toBeVisible();

  await page.goto("/#/settings/roles");
  await page.getByRole("checkbox", { name: "Import reference data from Excel - Key user" }).check();
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Rights saved for 1 role(s)")).toBeVisible();

  await page.goto("/#/settings/audit");
  await expect(page.locator(".audit-item")).not.toHaveCount(0);
  await expect(page.locator(".audit-item").first()).toContainText("Roles");

  await page.goto("/#/settings/data");
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["data.download"] }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^sap-parts-backup-.*\.json$/);

  expect(errors).toEqual([]);
});

test("phase 2: reference data - edit, Use for, supplier search, export and re-import on the production build", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const ready = () => page.locator("table.ref-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });

  await page.goto("/#/reference/materialGroups");
  await ready();
  await page.getByRole("button", { name: "Edit 3601" }).click();
  await page.getByRole("dialog").getByLabel("Meaning *").fill("Drive element (smoke)");
  await page.getByRole("dialog").getByRole("button", { name: en["common.saveShort"] }).click();
  await expect(page.getByText("“3601” saved")).toBeVisible();

  await page.goto("/#/reference/toolLines");
  await ready();
  await page.getByLabel(en["ref.tryLabel"], { exact: true }).fill("dsm; Manual Basket Loader, ecp");
  await expect(page.getByTestId("use-for-text")).toHaveText("DSM, ECP, ELP, ENY");

  await page.goto("/#/reference/suppliers");
  await ready();
  await expect(page.getByTestId("ref-count")).toHaveText("3552 of 3552");
  await page.getByLabel("Supplier name (as in the quote)").fill("Hirata Corporation");
  await expect(page.getByTestId("sup-try-result")).toContainText("Clear match: 467470");

  await page.goto("/#/reference/materialGroups");
  await ready();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["ref.export"] }).click(),
  ]);
  await page.getByRole("button", { name: en["ref.import"] }).click();
  await page
    .getByRole("dialog")
    .locator('input[type="file"]')
    .setInputFiles(await dl.path());
  await expect(page.getByRole("dialog").getByText(en["imp.nothing"])).toBeVisible();

  expect(errors).toEqual([]);
});

test("phase 3: part page - checks, suggestion, duplicates, remarks, attachments", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/#/parts/SP-2026-00003");
  await expect(page.getByTestId("part-checks")).toContainText("required fields filled", { timeout: 30_000 });
  await page.getByRole("button", { name: en["parts.sugUse"] }).first().click();
  await page.getByLabel("Manufacturer part number *").fill("DSBC-32-100-PPVA-N3");
  await expect(page.getByTestId("part-duplicates")).toContainText(
    "Pneumatic cylinder DSBC-32-100 (same Mfr Part Number)",
  );
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText(/” saved$/)).toBeVisible();
  await page.getByLabel(en["rem.add"]).fill("Smoke test remark");
  await page.getByRole("button", { name: en["rem.add"] }).click();
  await expect(page.getByTestId("remarks")).toContainText("Smoke test remark");
  await page.locator("#att-file").setInputFiles({
    name: "datasheet.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 smoke"),
  });
  await expect(page.getByTestId("attachments")).toContainText("datasheet.pdf");
  expect(errors).toEqual([]);
});

test("phase 4: quotes - read a PDF with pdf.js, checks, PDF highlight, spare part list, lines -> parts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const samples = resolve(import.meta.dirname, "../../samples/quotes");

  // PDF: read in the browser (pdf.js worker from the build), checks, file view with the line highlighted
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page.locator("#quote-file").setInputFiles(resolve(samples, "Stepan offer 16621-1.pdf"));
  await expect(page.getByRole("heading", { name: "Stepan GmbH · 16621-1" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("quote-lines").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("quote-issues")).toContainText("valid until 30.10.2026");
  await expect(page.getByTestId("pdf-highlight")).toBeVisible({ timeout: 30_000 });

  // spare part list (Excel)
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(samples, "synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx"));
  await expect(page.getByText("2 quote(s), 5 part(s) read")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(5); // with the two sample quotes

  expect(errors).toEqual([]);
});

test("phase 5: values for SAP, text file, results back, master list", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // copy view of a waiting part
  await page.goto("/#/sap/SP-2026-00009");
  await expect(page.getByTestId("copy-view").locator("table[data-screen]").first()).toBeVisible({
    timeout: 30_000,
  });

  // text file, results file as create_in_sap.vbs writes it, import
  const file = await fillResults(await sendP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { status: "ERROR", message: "Material group not allowed" },
  });
  await page.goto("/#/sap-monitor");
  await page.locator("#monitor-result-file").setInputFiles(file);
  await page.getByTestId("monitor-list").getByText("Failed", { exact: true }).click();
  await expect(page.getByTestId("monitor-detail")).toContainText("Material group not allowed");

  // master list row and export
  await page.goto("/#/master-list");
  await expect(page.getByTestId("master-list").locator("tbody tr")).toHaveCount(1, { timeout: 30_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(/^Spare_Part_Master_List_HTB3_.*_v1\.xlsx$/);

  expect(errors).toEqual([]);
});

test("phase 6: the whole way PDF -> Excel -> text file -> results -> archive, help, keyboard", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  const excel = await pdfToExcel(page, STEPAN, { system: "C48" });
  const text = await saveFilled(page, await fillExcel(excel.path));
  await page.goto("/#/sap-monitor");
  await page
    .locator("#monitor-result-file")
    .setInputFiles(await fillResults(text.path, { 2: { matnr: "6024242", status: "OK" } }));
  await expect(page.getByTestId("quotes-finished")).toContainText("Stepan GmbH");
  await openParts(page);
  const row = page.getByTestId("quote-board").locator("tbody tr").filter({ hasText: "Stepan" });
  await row.getByRole("button", { name: "Archive" }).click();
  await expect(row).toHaveCount(0);

  // help: the ? button opens the topic of the current page
  await page.goto("/#/sap-monitor");
  await page.getByRole("link", { name: en["topbar.help"] }).click();
  await expect(page).toHaveURL(/#\/help\/sap-monitor$/);
  await expect(page.locator("#help-sap-monitor")).toBeFocused();

  // keyboard: a page change starts at the content; the skip link keeps the page
  await page.goto("/#/dashboard");
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#main")).toBeFocused();
  await page.reload();
  await expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  await expect(page).toHaveURL(/#\/dashboard$/);

  expect(errors).toEqual([]);
});
