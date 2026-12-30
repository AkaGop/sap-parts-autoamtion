import { expect } from "@playwright/test";
import { actAs } from "./act-as";
import { test } from "./start-data";
import { en } from "../src/i18n/en";

const userMenu = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) });

test("first start loads the reference data into the browser", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["nav.dashboard"], { timeout: 30_000 });
  const counts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("sap-parts-automation");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const count = (t: string) =>
      new Promise<number>((res) => {
        const r = db.transaction(t).objectStore(t).count();
        r.onsuccess = () => res(r.result);
      });
    return {
      suppliers: await count("suppliers"),
      classes: await count("classes"),
      toolLines: await count("toolLines"),
    };
  });
  expect(counts).toEqual({ suppliers: 3552, classes: 289, toolLines: 115 });
});

test("another user has the rights of the own role, also after a reload", async ({ page }) => {
  await page.goto("/");
  await userMenu(page).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Admin");
  await actAs(page, "requester@example.invalid");
  await userMenu(page).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Requester");
  await page.reload();
  await expect(userMenu(page)).toContainText("Test Requester");
});

test("the app starts without parts and quotes", async ({ page }) => {
  await page.goto("/#/parts");
  await expect(page.getByText(en["board.empty"])).toBeVisible({ timeout: 30_000 });
});
