import { expect, test } from "@playwright/test";
import { en } from "../src/i18n/en";
import { confirmWith } from "./confirm";

const userMenu = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: new RegExp(en["topbar.userMenu"]) });

test("first start loads the real test data into the browser", async ({ page }) => {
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

test("act as a test user: roles change and survive a reload", async ({ page }) => {
  await page.goto("/");
  await userMenu(page).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Admin");
  await page.getByRole("menuitemradio", { name: /Test Requester/ }).click();
  await expect(page.getByTestId("user-roles")).toHaveText("Roles: Requester");
  await page.reload();
  await expect(userMenu(page)).toContainText("Test Requester");
});

test("reset test data asks first, then reloads the data", async ({ page }) => {
  await page.goto("/");
  await userMenu(page).click();
  await page.getByRole("menuitem", { name: en["menu.reset"] }).click();
  await confirmWith(page, en["menu.reset"]);
  await expect(page.getByText(en["menu.resetDone"])).toBeVisible({ timeout: 30_000 });
});
