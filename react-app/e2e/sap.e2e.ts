import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";
import { exportP50, fillResults, openSapTab } from "./sap-results";

test("To export per system; a row opens the MM01 copy view, values and screens are copied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSapTab(page, "To export");
  const rows = page.getByTestId("sap-export").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByTestId("sap-export")).not.toContainText(/SP-\d{4}-/);
  await page.getByRole("radio", { name: "C48 (1)" }).check({ force: true });
  await expect(rows).toHaveCount(1);
  await rows.first().locator("td").nth(2).click(); // anywhere on the row
  const view = page.getByTestId("copy-view");
  await expect(view.locator("table[data-screen]").first()).toHaveAttribute("data-screen", "initial");
  await expect(view.getByRole("heading", { name: "1. Initial screen" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/SP-\d{4}-/);
  const mfr = view.locator('table[data-screen="purchasing"] tr[data-key="mfr_part_no"]');
  const value = (await mfr.locator(".copy-value").textContent())!;
  await mfr.getByRole("button", { name: "Copy Mfr Part Number" }).click();
  await expect(page.getByText("Mfr Part Number copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value);
  const po = view.locator('table[data-screen="poText"] tr[data-key="po_en"]');
  await po.getByRole("button").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("\n");
  // checkboxes are shown, not copied
  await expect(view.locator('tr[data-key="batch_managed"]').getByRole("button")).toHaveCount(0);
  // Copy all of one screen: label <tab> value per line
  await view.getByRole("button", { name: /Copy all values of \d+\. Purchasing$/ }).click();
  const all = await page.evaluate(() => navigator.clipboard.readText());
  expect(all).toContain(`Mfr Part Number\t${value}`);
});

test("SAP number typed in the copy view: the part is created and shows its number", async ({ page }) => {
  await openSapTab(page, "To export");
  const rows = page.getByTestId("sap-export").locator("tbody tr");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  const name = (await rows.first().locator(".row-title").textContent())!;
  await rows.first().locator(".row-title").click();
  const bar = page.getByTestId("sap-number-bar");
  await bar.locator("#sap-matnr").fill("12ab");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(bar.getByRole("alert")).toContainText("not an SAP material number");
  await bar.locator("#sap-matnr").fill("6023301");
  await bar.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("sap-done")).toContainText("Already created - SAP 6023301");
  await expect(page.getByTestId("copy-view")).toHaveCount(0);
  await openSapTab(page, "Done");
  await expect(page.getByTestId("sap-done")).toContainText(name);
  await expect(page.getByTestId("sap-done")).toContainText("6023301");
});

test("Create in SAP: one file per system, the parts wait for their SAP number; no Excel button", async ({
  page,
}) => {
  await openSapTab(page, "To export");
  await expect(page.getByTestId("sap-export").locator("tbody tr")).toHaveCount(3, { timeout: 30_000 });
  // Export for SAP (Excel for the old Python tool) is hidden since M8.2c (decision 79)
  await expect(page.getByRole("button", { name: "Export for SAP" })).toHaveCount(0);
  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  await expect(dlg.getByTestId("export-parts")).not.toContainText(/SP-\d{4}-/);
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Create 2 part(s) in SAP" }).click();
  const fileName = (await download).suggestedFilename();
  expect(fileName).toMatch(/^SAP_request_\d{4}-\d{2}-\d{2}_\d{4}_P50\.txt$/);
  // the page moves to the Waiting tab; the rows say when, by whom and in which file
  const waiting = page.getByTestId("sap-waiting");
  await expect(waiting.getByRole("button", { name: fileName })).toHaveCount(2);
  await expect(page.getByTestId("result-drop")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/HO-\d{4}-/);
  await expect(page.getByRole("tab", { name: /^To export \(1\)/ })).toBeVisible();
});

test("SAP results: drop the filled file, one created and one back to To export", async ({ page }) => {
  const file = await fillResults(await exportP50(page), {
    2: { matnr: "6023101", status: "OK", message: "NEW was already in SAP, not changed" },
    3: { status: "ERROR", message: "Material group not allowed" },
  });
  await page.locator("#result-file").setInputFiles(file);
  const dlg = page.getByRole("dialog", { name: /SAP results from/ });
  const rows = dlg.getByTestId("import-preview").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-outcome", "created");
  await expect(rows.nth(1)).toHaveAttribute("data-outcome", "failed");
  await dlg.getByRole("button", { name: "Take 2 result(s)" }).click();
  await expect(page.getByText("1 part(s) created, 1 not created")).toBeVisible();
  await page.getByRole("tab", { name: /^Done/ }).click();
  await expect(page.getByTestId("sap-done")).toContainText("6023101");
  await expect(page.getByTestId("sap-done")).toContainText("SAP note: NEW was already in SAP, not changed");
  await page.getByRole("tab", { name: /^To export/ }).click();
  await expect(page.getByTestId("sap-export")).toContainText("Last SAP try: Material group not allowed");
});

test("SAP results: a wrong file is refused, the number can be typed on the row", async ({ page }) => {
  await exportP50(page);
  await page
    .locator("#result-file")
    .setInputFiles(resolve(import.meta.dirname, "../../samples/reference/Tool_lines.xlsx"));
  const dlg = page.getByRole("dialog", { name: /SAP results from/ });
  await expect(dlg.getByTestId("import-problem")).toContainText("not an SP_input file");
  await dlg.getByRole("button", { name: "Close", exact: true }).last().click(); // it only informs: one Close button
  const waiting = page.getByTestId("sap-waiting").locator("tbody tr");
  const before = await waiting.count();
  await waiting.first().getByRole("button", { name: "Enter SAP number" }).click();
  const enter = page.getByRole("dialog", { name: /SAP number for/ });
  await enter.locator("#sap-matnr").fill("6023201");
  await enter.getByRole("button", { name: "Save - part is created" }).click();
  await expect(page.getByText(/created in SAP as 6023201/)).toBeVisible();
  await expect(waiting).toHaveCount(before - 1);
});

test("Create in SAP: request file for the SAP script, its results file back (created / already in SAP)", async ({
  page,
}) => {
  await openSapTab(page, "To export");
  await expect(page.getByTestId("sap-export").locator("tbody tr")).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByTestId("get-script")).toHaveAttribute("href", "sap-script/create_in_sap.vbs");
  const vbs = await page.request.get("/sap-script/create_in_sap.vbs");
  expect(vbs.ok()).toBe(true);
  expect(await vbs.text()).toContain("Option Explicit");
  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("create-system-note")).toContainText("P50 is the real SAP system");
  await expect(dlg.getByTestId("export-file-name")).toContainText(
    /SAP_request_\d{4}-\d{2}-\d{2}_\d{4}_P50\.txt/,
  );
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Create 2 part(s) in SAP" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^SAP_request_.*_P50\.txt$/);
  const path = join(tmpdir(), `sap-request-${Date.now()}.txt`);
  await file.saveAs(path);
  await expect(page.getByText(/run create_in_sap\.vbs with SAP_request_/)).toBeVisible();
  const waiting = page.getByTestId("sap-waiting");
  await expect(waiting.locator("tbody tr")).toHaveCount(3); // the test data already has one part waiting
  await expect(waiting.locator("tbody tr", { hasText: /SAP_request_.*_P50\.txt/ })).toHaveCount(2);

  // the script answers: first part created, second already in SAP (matched by the part's app id)
  const req = readFileSync(path, "utf8").split("\r\n");
  const ids = req.filter((l) => l.startsWith("part\t")).map((l) => l.split("\t")[1]!);
  expect(ids).toHaveLength(2);
  const head = [
    "App ID",
    "Description EN (max 40)",
    "Mfr Part Number",
    "SAP Material No",
    "Main record",
    "Val. type NEW",
    "Val. type UNV",
    "Status",
    "Message",
    "Processed at",
  ].join("\t");
  const results = [
    "SAP-PARTS-RESULTS\t1",
    head,
    [ids[0], "", "", "6023401", "OK", "OK", "OK", "OK", "", "2026-12-07 10:00"].join("\t"),
    [ids[1], "", "", "", "", "", "", "DUPLICATE", "Already in SAP: 6012345 (same Mfr Part Number)", ""].join(
      "\t",
    ),
  ].join("\r\n");
  const resultsPath = join(tmpdir(), `SAP_results_${Date.now()}_P50.txt`);
  writeFileSync(resultsPath, "﻿" + results + "\r\n", "utf8");
  await page.locator("#result-file").setInputFiles(resultsPath);
  const imp = page.getByRole("dialog", { name: /SAP results from/ });
  const rows = imp.getByTestId("import-preview").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-outcome", "created");
  await expect(rows.nth(1)).toHaveAttribute("data-outcome", "duplicate");
  await imp.getByRole("button", { name: "Take 2 result(s)" }).click();
  await expect(page.getByText("1 part(s) created, 1 not created")).toBeVisible();
  await page.getByRole("tab", { name: /^Done/ }).click();
  await expect(page.getByTestId("sap-done")).toContainText("6023401");
  await page.getByRole("tab", { name: /^To export/ }).click();
  await expect(page.getByTestId("sap-export")).toContainText("Last SAP try: Already in SAP: 6012345");
});

test("Create in SAP needs its own right: a Requester sees neither the button nor the script", async ({
  page,
}) => {
  await page.goto("/#/sap");
  await page.getByTestId("sap-export").waitFor({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Create in SAP" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("sap.actAs", "requester@example.invalid"));
  await page.reload();
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Create in SAP" })).toHaveCount(0);
  await expect(page.getByTestId("get-script")).toHaveCount(0);
});

test("Test data: the menu adds 3 C48 test parts that Create in SAP offers (M8.2d, M8.2e)", async ({
  page,
}) => {
  await openSapTab(page, "To export");
  await expect(page.getByRole("radio", { name: "C48 (1)" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /User menu/ }).click();
  await page.getByRole("menuitem", { name: en["menu.addSapTest"] }).click();
  await confirmWith(page, en["menu.addSapTest"]);
  await expect(page.getByText(/3 test parts added \(code T[0-9A-Z]{4}\)/)).toBeVisible({ timeout: 30_000 });
  await page.waitForEvent("load"); // the app opens SAP hand-over fresh
  await page.getByRole("tab", { name: /^To export/ }).click({ timeout: 30_000 });
  await expect(page.getByRole("radio", { name: "C48 (4)" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("C48");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(4);
});
