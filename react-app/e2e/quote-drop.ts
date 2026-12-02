/** Drops a file on the quote drop zone (like dragging it from Explorer). */
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

export const SAMPLES = resolve(import.meta.dirname, "../../samples/quotes");

export async function dropFile(page: Page, path: string, mime = "application/pdf") {
  const data = readFileSync(path).toString("base64");
  const dt = await page.evaluateHandle(
    ({ data, name, mime }) => {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const t = new DataTransfer();
      t.items.add(new File([bytes], name, { type: mime }));
      return t;
    },
    { data, name: basename(path), mime },
  );
  await page.getByTestId("quote-drop").dispatchEvent("dragover", { dataTransfer: dt });
  await page.getByTestId("quote-drop").dispatchEvent("drop", { dataTransfer: dt });
}
