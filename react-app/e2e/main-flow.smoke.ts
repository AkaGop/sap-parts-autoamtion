/**
 * Smoke test on the production build: one quick pass through the main flow.
 * It grows with every phase (see docs/PLAN.md); each block names the phase it covers.
 */
import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";
import { VIEWS } from "../src/shell/routes";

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
  await expect(page.getByTestId("parts-count")).toHaveText("16 of 16 parts");
  await page.getByRole("button", { name: en["parts.new"] }).click();
  await page.getByRole("dialog").getByLabel(en["parts.descEn"]).fill("Pneumatic cylinder DSBC-32");
  await page.getByRole("dialog").getByRole("button", { name: en["parts.create"] }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pneumatic cylinder DSBC-32");

  // live checks, German suggestion, duplicate warning, save
  await expect(page.getByTestId("part-checks")).toContainText("errors");
  await page.getByRole("button", { name: en["parts.sugUse"] }).first().click();
  await page.getByLabel("Manufacturer part number *").fill("DSBC-32-100-PPVA-N3");
  await expect(page.getByTestId("part-duplicates")).toContainText("SP-2026-00002 (same Mfr Part Number)");
  await page.getByRole("button", { name: en["common.save"] }).click();
  await expect(page.getByText("Part SP-2026-00017 saved")).toBeVisible();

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
  await page.getByTestId("workflow").getByRole("button", { name: en["wf.action.approve"] }).click();
  await expect(page.locator(".page-head .chip")).toHaveText(/Ready for SAP/i);

  // bulk edit + list flags
  await page.goto("/#/parts");
  await ready();
  await expect(page.getByRole("img", { name: "Possible duplicate of SP-2026-00002" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Select SP-2026-00001" }).check();
  await page.getByRole("checkbox", { name: "Select SP-2026-00017" }).check();
  await page.getByRole("button", { name: "Edit selected (2)" }).click();
  await page.getByRole("dialog").getByLabel(en["bulk.field"]).selectOption("mrp_controller");
  await page.getByRole("dialog").getByLabel(en["bulk.value"]).fill("M01");
  await page.getByRole("dialog").getByRole("button", { name: "Set on 2 part(s)" }).click();
  await expect(page.getByText("2 changed, 0 unchanged, 0 skipped")).toBeVisible();

  expect(errors).toEqual([]);
});
