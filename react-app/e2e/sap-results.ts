/**
 * Helpers for the SAP results e2e tests: Create in SAP for the two P50 parts (request file for create_in_sap.vbs)
 * and write the results file as the script does. Export for SAP (Excel) is hidden since M8.2c (decision 79).
 */
import { expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function exportP50(page: Page): Promise<string> {
  await openSapTab(page, "To export");
  await page.getByRole("button", { name: "Create in SAP" }).click();
  const dlg = page.getByRole("dialog", { name: "Create in SAP" });
  await dlg.locator("#ex-system").selectOption("P50");
  await expect(dlg.getByTestId("export-parts").locator("li")).toHaveCount(2);
  const download = page.waitForEvent("download");
  await dlg.getByRole("button", { name: "Create 2 part(s) in SAP" }).click();
  const path = join(tmpdir(), `SAP_request_${Date.now()}_${Math.random().toString(36).slice(2)}_P50.txt`);
  await (await download).saveAs(path);
  await page.getByTestId("sap-waiting").waitFor();
  return path;
}

/** Open the SAP hand-over page on a tab ("To export", "Waiting for SAP number", "Done"). */
export async function openSapTab(page: Page, tab: string) {
  await page.goto("/#/sap");
  await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click({ timeout: 30_000 });
}

/** "YYYY-MM-DD HH:mm" (local time, as the script writes it) one minute from now - always after the upload. */
function processedNow(): string {
  const d = new Date(Date.now() + 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const HEAD = [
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
  "Seconds",
];

/**
 * Write SAP_results_....txt for a request file like create_in_sap.vbs does. Rows are numbered as in the old
 * Excel file: 2 = first part of the request, 3 = second part.
 */
export async function fillResults(
  path: string,
  rows: Record<number, { matnr?: string; status: string; message?: string; seconds?: string }>,
): Promise<string> {
  const ids = readFileSync(path, "utf8")
    .split("\r\n")
    .filter((l) => l.startsWith("part\t"))
    .map((l) => l.split("\t")[1]!);
  const lines = ["SAP-PARTS-RESULTS\t1", HEAD.join("\t")];
  for (const [r, v] of Object.entries(rows)) {
    const ok = v.matnr ? "OK" : "";
    lines.push(
      [
        ids[Number(r) - 2],
        "",
        "",
        v.matnr ?? "",
        ok,
        ok,
        ok,
        v.status,
        v.message ?? "",
        processedNow(),
        v.seconds ?? "",
      ].join("\t"),
    );
  }
  const out = path.replace(/SAP_request_/, "SAP_results_");
  writeFileSync(out, "\uFEFF" + lines.join("\r\n") + "\r\n", "utf8");
  return out;
}
