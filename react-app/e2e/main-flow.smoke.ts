/**
 * Smoke test on the production build: one quick pass through the main flow.
 * It grows with every phase (see docs/PLAN.md); each block names the phase it covers.
 */
import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { en } from "../src/i18n/en";
import { VIEWS } from "../src/shell/routes";
import { exportP50, fillResults } from "./sap-results";
import { quoteToMasterList } from "./user-flow";

test("phase 0: app starts, loads test data, every page opens, act-as works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.dashboard"], { timeout: 30_000 });

  for (const v of VIEWS.filter((x) => x.inMenu)) {
    await page.goto(`/#/${v.key}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en[v.label]);
  }

  await page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) }).click();
  await page.getByRole("menuitemradio", { name: /Test Manager/ }).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Manager");

  expect(errors).toEqual([]);
});

test("phase 1: settings, SAP profile, rights, audit log and backup work on the production build", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/#/settings/workflow");
  await page.locator(".setting-row").first().waitFor({ timeout: 30_000 });
  await page.getByRole("switch", { name: en["setting.workflow.approval.label"] }).click();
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

test("phase 3: parts - create, checks, suggestion, workflow, remarks, attachments, bulk edit, duplicates", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const ready = () =>
    page.locator("table.parts-grid tbody tr[data-row]").first().waitFor({ timeout: 30_000 });

  // list + create
  await page.goto("/#/parts");
  await ready();
  await expect(page.getByTestId("parts-count")).toHaveText("5 of 16 parts"); // opens on To fill
  await page.getByRole("button", { name: en["parts.new"] }).click();
  await page.getByRole("dialog").getByLabel(en["parts.descEn"]).fill("Pneumatic cylinder DSBC-32");
  await page.getByRole("dialog").getByRole("button", { name: en["parts.create"] }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pneumatic cylinder DSBC-32");

  // live checks, German suggestion, duplicate warning, save
  await expect(page.getByTestId("part-checks")).toContainText("required fields filled");
  await page.getByRole("button", { name: en["parts.sugUse"] }).first().click();
  await page.getByLabel("Manufacturer part number *").fill("DSBC-32-100-PPVA-N3");
  await expect(page.getByTestId("part-duplicates")).toContainText(
    "Pneumatic cylinder DSBC-32-100 (same Mfr Part Number)",
  );
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText(/” saved$/)).toBeVisible();

  // remarks + attachments
  await page.getByLabel(en["rem.add"]).fill("Smoke test remark");
  await page.getByRole("button", { name: en["rem.add"] }).click();
  await expect(page.getByTestId("remarks")).toContainText("Smoke test remark");
  await page.locator("#att-file").setInputFiles({
    name: "datasheet.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 smoke"),
  });
  await expect(page.getByTestId("attachments")).toContainText("datasheet.pdf");

  // workflow: approve a complete part
  await page.goto("/#/parts/SP-2026-00006");
  await page.getByTestId("part-actions").getByRole("button", { name: en["wf.action.approve"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/Ready for SAP/i);

  // bulk edit + list flags
  await page.goto("/#/parts");
  await ready();
  await expect(
    page.getByRole("img", { name: /^Possible duplicate of Pneumatic cylinder DSBC-32-100/ }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Select M12 Inductive Sensor", exact: true }).check();
  await page.getByRole("checkbox", { name: "Select Pneumatic cylinder DSBC-32", exact: true }).check();
  await page.getByRole("button", { name: "Edit selected (2)" }).click();
  await page.getByRole("dialog").getByLabel(en["bulk.field"]).selectOption("mrp_controller");
  await page.getByRole("dialog").getByLabel(en["bulk.value"]).fill("M01");
  await page.getByRole("dialog").getByRole("button", { name: "Set on 2 part(s)" }).click();
  await expect(page.getByText("2 changed, 0 unchanged, 0 skipped")).toBeVisible();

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

  // line -> part in To fill
  await page.getByRole("checkbox", { name: "Tick pos. 1" }).check();
  await page.getByRole("button", { name: "Create parts (1)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Create 1 part(s)" }).click();
  await page.getByTestId("create-result").getByRole("link").first().click();
  await expect(page.locator("#pf-mfr_part_no")).toHaveValue("10018994", { timeout: 30_000 });
  await expect(page.locator(".page-head .chip")).toHaveText(/To fill/i);

  // spare part list (Excel)
  await page.goto("/#/quotes");
  await page.getByTestId("quote-drop").waitFor({ timeout: 30_000 });
  await page
    .locator("#quote-file")
    .setInputFiles(resolve(samples, "synthetic/AT&S spare part list F.HTB_ICS.MT-05E-0815.xlsx"));
  await expect(page.getByText("2 quote(s), 5 part(s) read")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("quotes-table").locator("tbody tr")).toHaveCount(3);

  expect(errors).toEqual([]);
});

test("phase 5: SAP hand-over - copy view, Export for SAP on the shipped template, results back, master list", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // copy view of a Ready-for-SAP part
  await page.goto("/#/sap/SP-2026-00010");
  await expect(page.getByTestId("copy-view").locator("table[data-screen]").first()).toBeVisible({
    timeout: 30_000,
  });

  // export (templates/SP_input_template.xlsx from the build), fill as Python, import
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK" },
    3: { status: "ERROR", message: "Material group not allowed" },
  });
  await expect(page.getByTestId("handover-preview").locator("tbody tr")).toHaveCount(2);
  await page.locator("#result-file").setInputFiles(file);
  await page.getByRole("button", { name: "Take 2 result(s)" }).click();
  await expect(page.getByTestId("handover-fields")).toContainText("1 created, 1 not created, complete");

  // master list row and export
  await page.goto("/#/master-list");
  await expect(page.getByTestId("master-list").locator("tbody tr")).toHaveCount(1, { timeout: 30_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(/^Spare_Part_Master_List_HTB3_.*_v1\.xlsx$/);

  expect(errors).toEqual([]);
});

test("phase 6: the whole way quote -> master list through every role, dashboard, help, keyboard", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // user test (M6.4): quote PDF -> part -> submit -> approve -> Export for SAP -> results -> master list -> dashboard
  await quoteToMasterList(page);

  // help: the ? button opens the topic of the current page
  await page.goto("/#/sap");
  await expect(page.locator("main h1")).toHaveText(en["nav.sap"], { timeout: 30_000 });
  await page.getByRole("link", { name: en["topbar.help"] }).click();
  await expect(page).toHaveURL(/#\/help\/sap$/);
  await expect(page.locator("#help-sap")).toBeFocused();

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
