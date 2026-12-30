// @vitest-environment jsdom
/** Dashboard, Missing parts (decision 130): record a case, see its figures, change and delete it. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import type { SeedFile } from "../../src/seed/seed-format";
import { missingParts } from "../../src/services/missing-part-service";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

vi.setConfig({ testTimeout: 30_000 });
const wait = { timeout: 10_000 };

beforeEach(() => {
  window.location.hash = "#/dashboard/missing";
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  window.location.hash = "";
});

const seed = (role = "Admin", cases: object[] = []) =>
  ({
    ...SMALL_SEED,
    entities: {
      ...SMALL_SEED.entities,
      users: SMALL_SEED.entities.users!.map((u) => ({ ...u, roles: [role] })),
      masterList: [
        { supplier_description: "Roller", machine_manufacturer: "Stepan" },
        { supplier_description: "Belt", machine_manufacturer: "Hakuto" },
        { supplier_description: "Belt", machine_manufacturer: "Schmid" },
      ].map((row, i) => ({ ...row, sap_matnr: `600000${i}`, quantity: 1, currency: "EUR", price: 1 })),
      missingParts: cases,
    },
  }) as unknown as SeedFile;
const old = { name: "Seal", day: "2024-03-01", machine: "Hakuto", hours: 3, reason: "late" };

const tile = (id: string) => screen.getByTestId(`kpi-${id}`).querySelector(".kpi-tile-value")!.textContent;
const names = () =>
  [...screen.getByTestId("stats-missing-log").querySelectorAll("tbody tr td:first-child")].map(
    (c) => c.textContent,
  );
const button = (name: string) => screen.getByRole("button", { name });

it("a case is recorded with a part of the list, counted, changed and deleted", async () => {
  const { ds } = renderApp(seed("Admin", [old]));
  await screen.findByTestId("kpi-missing-hours", {}, wait);
  expect([tile("missing-hours"), tile("missing-again")]).toEqual(["3", "0"]);
  fireEvent.click(button(t("missing.add")));
  const field = (f: "day" | "name" | "machine" | "hours" | "reason" | "solved") =>
    within(screen.getByRole("dialog")).getByLabelText(t(`missing.field.${f}`));
  const fill = (f: Parameters<typeof field>[0], value: string) =>
    fireEvent.change(field(f), { target: { value } });
  const save = () => fireEvent.click(button(t("common.saveShort")));

  save();
  expect((await screen.findByRole("alert")).textContent).toContain(t("missing.field.name"));
  // two parts have this name: nobody knows which machine
  fill("name", "Belt");
  expect(field("machine")).toHaveValue("");
  fill("name", "Roller");
  expect(field("machine")).toHaveValue("Stepan");
  fill("hours", "1,5");
  fill("reason", "empty");
  save();
  await waitFor(() => expect(names()).toEqual(["Roller", "Seal"]), wait);
  expect(tile("missing-hours")).toBe("4.5");
  const roller = (await ds.repo("masterList").all()).find((p) => p.supplier_description === "Roller")!;
  expect((await missingParts(ds))[0]).toMatchObject({ part: roller.id, hours: 1.5, reason: "empty" });

  // a figure shows its cases
  fireEvent.click(
    within(screen.getByTestId("stats-missing-machines")).getByRole("button", { name: "Hakuto" }),
  );
  expect(names()).toEqual(["Seal"]);
  fireEvent.click(
    within(screen.getByTestId("stats-missing-reasons")).getByRole("button", {
      name: t("missing.reason.empty"),
    }),
  );
  expect(names()).toEqual(["Roller"]);
  fireEvent.click(screen.getByTestId("kpi-missing-hours"));
  expect(names()).toEqual(["Roller", "Seal"]);

  fireEvent.click(button("Seal"));
  fill("name", "roller");
  fill("day", "2024-04-01");
  save();
  await waitFor(() => expect(names()).toEqual(["Roller", "roller"]), wait);
  fireEvent.click(button("roller"));
  fireEvent.click(button(t("missing.delete")));
  fireEvent.click(await screen.findByRole("button", { name: t("common.delete") }));
  await waitFor(() => expect(names()).toEqual(["Roller"]), wait);
  expect(await missingParts(ds)).toHaveLength(1);
});

it("management sees the days since the last stop, and a click leads to the cases", async () => {
  window.location.hash = "#/dashboard/summary";
  renderApp(seed("Admin", [old, { ...old, day: "2025-01-01", hours: 0 }]));
  const since = await screen.findByTestId("kpi-since", {}, wait);
  expect(since.textContent).toContain("Seal, Hakuto");
  fireEvent.click(since);
  await screen.findByTestId("kpi-missing-hours", {}, wait);
  // the same part twice
  expect(tile("missing-again")).toBe("1");
  fireEvent.click(screen.getByTestId("kpi-missing-again"));
  expect(names()).toEqual(["Seal", "Seal"]);
  fireEvent.change(screen.getByLabelText(t("stats.year")), { target: { value: "2024" } });
  await waitFor(() => expect(names()).toEqual(["Seal"]), wait);
});

it("without the right one can look; before the list is made it is said what is missing", async () => {
  const { ds } = renderApp(seed("Manager", [old]));
  await screen.findByTestId("kpi-missing-hours", {}, wait);
  expect(screen.getByText(t("missing.noRight"))).toBeTruthy();
  expect(screen.queryByRole("button", { name: t("missing.add") })).toBeNull();
  vi.spyOn(ds, "hasList").mockImplementation((entity) => entity !== "missingParts");
  fireEvent.click(screen.getByTestId("kpi-missing-hours"));
  fireEvent.click(screen.getByRole("tab", { name: t("stats.tab.risks") }));
  fireEvent.click(await screen.findByRole("tab", { name: t("stats.tab.missing") }));
  expect((await screen.findByTestId("missing-missing", {}, wait)).textContent).toContain("SAP_MissingParts");
});
