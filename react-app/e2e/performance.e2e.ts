/**
 * M6.2 performance budget: with 3,000 parts and 2,000 master list rows (a few years of work) the main pages
 * open and filter within the budget. Data comes in through the normal backup restore.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";

const PARTS = 3000;
const MASTER = 2000;
/** milliseconds, measured in the test browser on the CI machine (generous for slower PCs) */
const BUDGET = { open: 3000, filter: 1000 };

test("large data: parts, dashboard, master list and SAP queue stay within the budget", async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  await page.goto("/#/settings/data");
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: en["data.download"] }).click(),
  ]);
  const backup = JSON.parse(readFileSync(await dl.path(), "utf8")) as {
    entities: Record<string, Record<string, unknown>[]>;
  };
  const base = backup.entities.parts!;
  const statuses = ["to_fill", "ready_for_check", "ready_for_sap", "created", "created", "created"];
  const day = 86_400_000;
  backup.entities.parts = Array.from({ length: PARTS }, (_, i) => {
    const p = base[i % base.length]!;
    const status = statuses[i % statuses.length]!;
    const start = new Date(Date.UTC(2024, 0, 1) + (i % 1000) * day).toISOString();
    return {
      ...p,
      id: `SP-2025-${String(i + 1).padStart(5, "0")}`,
      desc_en: `${String(p.desc_en)} ${i + 1}`,
      status,
      created_at: start,
      submitted_at: status === "to_fill" ? null : start,
      sap_matnr: status === "created" ? String(6100000 + i) : null,
      sap_system: status === "created" ? "P50" : p.sap_system,
      sap_created_at: status === "created" ? new Date(Date.parse(start) + 9 * day).toISOString() : null,
      handover_batch_id: null,
      version: 1,
    };
  });
  backup.entities.masterList = Array.from({ length: MASTER }, (_, i) => ({
    id: `ML-${i + 1}`,
    item_no: i + 1,
    sap_matnr: String(6100000 + i),
    supplier_description: `Spare part ${i + 1}`,
    sap_system: "P50",
    created_at: "2025-06-01T08:00:00.000Z",
    modified_at: "2025-06-01T08:00:00.000Z",
    created_by: "test@x.invalid",
    modified_by: "test@x.invalid",
    version: 1,
  }));
  const file = info.outputPath("large-backup.json");
  writeFileSync(file, JSON.stringify(backup));
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: en["data.restore"] }).click();
  await confirmWith(page, "Restore");
  await expect(page.getByText(/Backup restored/)).toBeVisible({ timeout: 120_000 });

  const times: Record<string, number> = {};
  const time = async (name: string, act: () => Promise<unknown>, done: () => Promise<unknown>) => {
    const t0 = Date.now();
    await act();
    await done();
    times[name] = Date.now() - t0;
  };
  await time(
    "parts: open",
    () => page.goto("/#/parts"),
    () => expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 30_000 }),
  );
  await time(
    "parts: search",
    // the list opens on To fill: part 2995 is To fill (every 6th part); the search still finds the internal id
    () => page.getByRole("searchbox").first().fill("SP-2025-02995"),
    () => expect(page.locator("tbody tr")).toHaveCount(1),
  );
  await time(
    "dashboard: open",
    () => page.goto("/#/dashboard"),
    () => expect(page.getByTestId("dash-kpis")).toBeVisible({ timeout: 30_000 }),
  );
  await time(
    "master list: open",
    () => page.goto("/#/master-list"),
    () =>
      expect(page.getByTestId("master-list").locator("tbody tr").first()).toBeVisible({ timeout: 30_000 }),
  );
  await time(
    "master list: search",
    () => page.locator("#ml-search").fill("6101999"),
    () => expect(page.getByTestId("master-list").locator("tbody tr")).toHaveCount(1),
  );
  await time(
    "SAP queue: open",
    () => page.goto("/#/sap"),
    () => expect(page.getByTestId("sap-export").locator("tbody tr").first()).toBeVisible({ timeout: 30_000 }),
  );
  console.log(JSON.stringify(times));
  await info.attach("times", { body: JSON.stringify(times, null, 2), contentType: "application/json" });
  for (const [k, v] of Object.entries(times))
    expect(v, k).toBeLessThan(k.endsWith("search") ? BUDGET.filter : BUDGET.open);
});
