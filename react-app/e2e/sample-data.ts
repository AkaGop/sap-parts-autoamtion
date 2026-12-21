/**
 * The app starts empty (decision 94). Tests that need parts use this `test`: the start data then has the sample
 * parts and two quotes they belong to (P50: Festo, C48: Omron). Nothing of this is in the app.
 * Part ids: 1-5 To fill, 6-8 Ready for SAP, 9 Sent to SAP, 10-12 Created (10 = Gear motor), 13 Cancelled.
 */
import { expect, test as base, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sampleSeed } from "../tests/sample/sample-db";

const QUOTES = [
  { file_name: "Festo quote F-100.pdf", supplier_name: "Festo", quote_no: "F-100", system: "P50" },
  { file_name: "Omron quote O-200.pdf", supplier_name: "Omron", quote_no: "O-200", system: "C48" },
];

function seedText(): string {
  const seed = sampleSeed();
  const idOf = (system: unknown) =>
    `Q-2026-${String(QUOTES.findIndex((q) => q.system === system) + 1).padStart(5, "0")}`;
  return JSON.stringify({
    ...seed,
    entities: {
      ...seed.entities,
      // these tests fill in Excel; the table in the app has its own tests (tests/unit/fill-table.test.tsx)
      settings: [{ key: "workflow.fillIn", value: "EXCEL" }],
      quotes: QUOTES.map(({ file_name, supplier_name, quote_no }) => ({
        file_name,
        supplier_name,
        quote_no,
        kind: "pdf",
        line_count: 0,
        check_count: 0,
      })),
      parts: seed.entities.parts!.map((p) => ({ ...p, quote_id: idOf(p.sap_system) })),
    },
  });
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    const body = seedText();
    await page.route("**/seed/seed.json", (route) =>
      route.fulfill({ contentType: "application/json", body }),
    );
    await provide(page);
  },
});
export { expect };

/** The line of a sample quote on the Parts page. */
export const quoteRow = (page: Page, name: string) =>
  page.getByTestId("quote-board").locator("tbody tr").filter({ hasText: name });

/** Parts page, line of the Festo quote: the text file for the two P50 parts that have none; returns its path. */
export async function sendP50(page: Page): Promise<string> {
  await page.goto("/#/parts");
  await quoteRow(page, "Festo").getByRole("button", { name: "Get text file" }).click({ timeout: 30_000 });
  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("P50 is the real SAP system");
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Get text file" }).click();
  const path = join(tmpdir(), `SAP_request_${Date.now()}_${Math.random().toString(36).slice(2)}_P50.txt`);
  await (await download).saveAs(path);
  return path;
}
