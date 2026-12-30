// @vitest-environment jsdom
/** Dashboard, Risks (decision 130): decide about a part on the page, and what happens without the right or the list. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import type { SeedFile } from "../../src/seed/seed-format";
import { riskDecisions } from "../../src/services/risk-service";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

vi.setConfig({ testTimeout: 30_000 });
const wait = { timeout: 10_000 };

beforeEach(() => {
  window.location.hash = "#/dashboard/risks";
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

const seed = (role = "Admin") =>
  ({
    ...SMALL_SEED,
    entities: {
      ...SMALL_SEED.entities,
      users: SMALL_SEED.entities.users!.map((u) => ({ ...u, roles: [role] })),
      masterList: [
        { supplier_description: "Roller", price: 900, lead_time: "113" },
        { supplier_description: "Seal", price: 20, lead_time: "90" },
        { supplier_description: "Belt", price: 50, lead_time: "21" },
      ].map((row, i) => ({ ...row, sap_matnr: `600000${i}`, quantity: 1, moq: 1, currency: "EUR" })),
    },
  }) as unknown as SeedFile;

const rows = () =>
  [...screen.getByTestId("stats-risks").querySelectorAll("tbody tr")].map((r) => {
    const cells = [...r.querySelectorAll("td")].map((c) => c.textContent);
    return [cells[0], cells[4]];
  });
const tile = (id: string) => screen.getByTestId(`kpi-${id}`).querySelector(".kpi-tile-value")!.textContent;
const save = () => fireEvent.click(screen.getByRole("button", { name: t("common.saveShort") }));

it("a part is decided on the page: open answers are named, then the list and the tiles follow", async () => {
  const { ds } = renderApp(seed());
  await screen.findByTestId("stats-risks", {}, wait);
  const none = t("risk.state.none");
  // cheapest order first
  expect(rows()).toEqual([
    ["Seal", none],
    ["Roller", none],
  ]);
  const click = (part: string) =>
    fireEvent.click(within(screen.getByTestId("stats-risks")).getByRole("button", { name: part }));

  click("Seal");
  const dialog = () => screen.getByRole("dialog");
  save();
  expect((await within(dialog()).findByRole("alert")).textContent).toContain(t("risk.field.stops"));
  // no more questions when no machine stops
  fireEvent.click(within(dialog()).getByRole("radio", { name: t("common.no") }));
  expect(within(dialog()).queryByLabelText(t("risk.field.action"))).toBeNull();
  save();
  await waitFor(
    () =>
      expect(rows()).toEqual([
        ["Roller", none],
        ["Seal", t("risk.state.closed")],
      ]),
    wait,
  );
  expect([tile("risk"), tile("risk-none")]).toEqual(["1", "1"]);

  click("Roller");
  fireEvent.click(within(dialog()).getByRole("radio", { name: t("common.yes") }));
  fireEvent.change(within(dialog()).getByLabelText(t("risk.field.action")), { target: { value: "early" } });
  save();
  expect((await within(dialog()).findByRole("alert")).textContent).toContain(t("risk.field.until"));
  fireEvent.change(within(dialog()).getByLabelText(t("risk.field.who")), { target: { value: "Anna" } });
  fireEvent.change(within(dialog()).getByLabelText(t("risk.field.until")), {
    target: { value: "2020-01-31" },
  });
  save();
  await waitFor(() => expect(rows()[0]).toEqual(["Roller", t("risk.state.overdue")]), wait);
  expect([tile("risk"), tile("risk-none"), tile("risk-overdue")]).toEqual(["1", "0", "1"]);

  // the answers are there again; an accepted risk needs no date
  click("Roller");
  expect(within(dialog()).getByLabelText(t("risk.field.who"))).toHaveValue("Anna");
  fireEvent.change(within(dialog()).getByLabelText(t("risk.field.action")), { target: { value: "accept" } });
  expect(within(dialog()).queryByLabelText(t("risk.field.until"))).toBeNull();
  save();
  await waitFor(() => expect(tile("risk-accepted")).toBe("1"), wait);
  expect((await riskDecisions(ds)).size).toBe(2);
});

it("without the right one can look, not decide", async () => {
  renderApp(seed("Requester"));
  const list = await screen.findByTestId("stats-risks", {}, wait);
  expect(within(list).queryByRole("button")).toBeNull();
  expect(screen.getByText(t("risk.noRight"))).toBeTruthy();
});

it("before the SharePoint list is made the parts show, and it is said what is missing", async () => {
  const { ds } = renderApp(seed());
  vi.spyOn(ds, "hasList").mockImplementation((entity) => entity !== "riskDecisions");
  const list = await screen.findByTestId("stats-risks", {}, wait);
  expect(screen.getByTestId("risks-missing").textContent).toContain("SAP_RiskDecisions");
  expect(within(list).queryByRole("button")).toBeNull();
});
