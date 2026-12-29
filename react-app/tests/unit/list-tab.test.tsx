// @vitest-environment jsdom
/** Dashboard (decisions 127, 128): load the list, see the figures, click one to see its parts; all tabs count the same. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import type { SeedFile } from "../../src/seed/seed-format";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

vi.setConfig({ testTimeout: 30_000 });
const wait = { timeout: 10_000 };

beforeEach(() => {
  window.location.hash = "#/dashboard/list";
  // jsdom has neither dialogs nor downloads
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

async function listFile(rows: (string | number | null)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Parts");
  ws.addRow([
    "Supplier product description",
    "Supplier spare part no.",
    "QTY",
    "MOQ",
    "Spare part price",
    "Currency",
    "Delivery time (days)",
    "AT&S SAP no.",
    "Datum",
    "Spare part Supplier",
  ]);
  for (const r of rows) ws.addRow(r);
  const bytes = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  const file = new File([bytes], "list.xlsx");
  file.arrayBuffer ??= async () => bytes;
  return file;
}
const drop = (file: File) =>
  fireEvent.change(document.querySelector("#spare-list-file")!, { target: { files: [file] } });

it("empty at first; the list is loaded, counted, and a click shows the parts behind a figure", async () => {
  const { ds } = renderApp();
  await screen.findByText(t("listkpi.empty"), {}, wait);
  fireEvent.click(screen.getByRole("button", { name: t("listload.open") }));
  drop(
    await listFile([
      ["Valve", "V-1", 2, 1, 100, "€", 20, 6000001, "2024/02/09", "111111 Alpha"],
      ["Roller", "R-1", 1, 6, 900, "€", 113, 6000002, "2025/03/09", "222222 Beta"],
      ["Belt", "B-1", 6015672, 1, 50, "€", 21, 6000003, "2025/04/09", "111111 Alpha"],
      ["Sensor", "S-1", 1, 1, 10, "KRW", 21, 6000004, "2025/04/09", "222222 Beta"],
    ]),
  );
  const preview = await screen.findByTestId("spare-list-preview", {}, wait);
  expect(within(preview).getByText(t("listload.added", { count: 4 }))).toBeTruthy();
  expect(within(preview).getByText(t("listload.found.quantity", { value: 6015672 }))).toBeTruthy();
  expect(await ds.repo("masterList").count()).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: t("listload.save", { count: 4 }) }));

  const cost = await screen.findByTestId("kpi-cost", {}, wait);
  expect(within(cost).getByText("1,150")).toBeTruthy();
  expect(screen.queryByTestId("spare-list-preview")).toBeNull();
  expect(within(screen.getByTestId("kpi-late")).getByText("1")).toBeTruthy();
  expect(screen.getByText(/KRW \(1\)/)).toBeTruthy();

  const names = () =>
    [...screen.getByTestId("stats-list-parts").querySelectorAll("tbody tr td:first-child")].map(
      (c) => c.textContent,
    );
  expect(names()).toEqual(["Roller", "Valve", "Belt", "Sensor"]);
  fireEvent.click(within(screen.getByTestId("stats-supplier-cost")).getByRole("button", { name: "Alpha" }));
  expect(names()).toEqual(["Valve", "Belt"]);
  expect(screen.getByText(t("listkpi.partsOf", { name: "Alpha", count: 2 }))).toBeTruthy();
  fireEvent.click(within(screen.getByTestId("stats-list-suppliers")).getByRole("button", { name: "Beta" }));
  expect(names()).toEqual(["Roller", "Sensor"]);
  for (const [tile, parts] of [
    ["moq", ["Roller"]],
    ["days", ["Roller", "Belt", "Sensor", "Valve"]],
    ["late", ["Roller"]],
    ["cost", ["Roller", "Valve", "Belt"]],
    ["parts", ["Roller", "Valve", "Belt", "Sensor"]],
  ] as const) {
    fireEvent.click(screen.getByTestId(`kpi-${tile}`));
    expect(names(), tile).toEqual(parts);
  }
  fireEvent.click(
    within(screen.getByTestId("stats-missing")).getByRole("button", { name: t("listkpi.field.quantity") }),
  );
  expect(names()).toEqual(["Belt"]);

  fireEvent.change(screen.getByLabelText(t("stats.year")), { target: { value: "2024" } });
  await waitFor(() => expect(names()).toEqual(["Valve"]));
});

it("a wrong file says why, and nothing can be saved", async () => {
  renderApp();
  await screen.findByText(t("listkpi.empty"), {}, wait);
  fireEvent.click(screen.getByRole("button", { name: t("listload.open") }));
  const file = new File(["x"], "list.pdf");
  file.arrayBuffer ??= async () => new TextEncoder().encode("x").buffer as ArrayBuffer;
  drop(file);
  expect((await screen.findByRole("alert", {}, wait)).textContent).toContain("not an Excel file");
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
});

it("every tab counts the same parts with the same filter", async () => {
  const seed = {
    ...SMALL_SEED,
    entities: {
      ...SMALL_SEED.entities,
      masterList: [
        ["Valve", "111111 Alpha", 100, "20", "2024-02-09", "Spare part"],
        ["Roller", "222222 Beta", 900, "113", "2025-03-09", "Consumable"],
        ["Belt", "111111 Alpha", 50, "21", "2025-04-09", null],
      ].map(([supplier_description, supplier, price, lead_time, date, part_type], i) => ({
        supplier_description,
        supplier,
        price,
        lead_time,
        date,
        part_type,
        sap_matnr: `600000${i}`,
        quantity: 1,
        currency: "EUR",
      })),
      parts: [
        {
          desc_en: "Test sensor",
          plant: "0230",
          de_state: "empty",
          status: "created",
          sap_system: "C48",
          sap_matnr: "6020450",
          submitted_at: "2025-12-20T10:00:00Z",
          sap_created_at: "2025-12-22T10:00:00Z",
          manufacturer_name: "Gamma",
          manufacturer_no: "333333",
          price: 7,
          src_qty: 1,
          use_for: "DSM",
        },
      ],
      quotes: [{ file_name: "a.pdf", kind: "pdf", supplier_name: "Delta", quote_date: "2025-05-01" }],
    },
  } as unknown as SeedFile;
  renderApp(seed);
  const value = async (id: string) =>
    (await screen.findByTestId(`kpi-${id}`, {}, wait)).querySelector(".kpi-tile-value")!.textContent;
  const tab = (name: "suppliers" | "parts" | "prices" | "time" | "list") =>
    fireEvent.click(
      screen.getByRole("tab", { name: name === "list" ? t("listkpi.tab") : t(`stats.tab.${name}`) }),
    );
  const names = () =>
    [...screen.getByTestId("stats-list-parts").querySelectorAll("tbody tr td:first-child")].map(
      (c) => c.textContent,
    );

  expect(await value("parts")).toBe("3");
  expect(screen.getByTestId("stats-notes").textContent).toContain(t("stats.testsLeftOut", { count: 1 }));
  tab("suppliers");
  expect(await value("suppliers")).toBe("2");
  expect([await value("parts"), await value("cost"), await value("quotes")]).toEqual(["3", "1,050", "1"]);
  expect(screen.getByTestId("stats-suppliers").textContent).toContain("Delta");
  fireEvent.click(within(screen.getByTestId("stats-supplier-days")).getByRole("button", { name: "Beta" }));
  expect(names()).toEqual(["Roller"]);

  tab("parts");
  expect(await value("parts")).toBe("3");
  // the parts clicked on another tab are not shown here
  expect(screen.queryByTestId("stats-list-parts")).toBeNull();
  expect(screen.getByText(t("stats.parts.linesHint"))).toBeTruthy();
  fireEvent.click(await screen.findByTestId("kpi-type-CONSUMABLE"));
  expect(names()).toEqual(["Roller"]);

  // the filter stays when the tab changes
  fireEvent.change(screen.getByLabelText(t("stats.which")), { target: { value: "tests" } });
  fireEvent.change(screen.getByLabelText(t("stats.year")), { target: { value: "2025" } });
  expect(await value("parts")).toBe("3");
  fireEvent.click(within(screen.getByTestId("stats-parts-lines")).getByRole("button", { name: "DSM" }));
  expect(names()).toEqual(["Test sensor"]);

  tab("prices");
  expect(await value("cost")).toBe("957");
  expect([await value("highest"), await value("average"), await value("no-price")]).toEqual([
    "900.00",
    "319.00",
    "0",
  ]);
  expect(names()).toEqual(["Roller", "Belt", "Test sensor"]);
  fireEvent.click(screen.getByTestId("kpi-no-price"));
  expect(screen.getByText(t("listkpi.partsOf", { name: t("stats.prices.none"), count: 0 }))).toBeTruthy();

  tab("time");
  expect([await value("late"), await value("lead")]).toEqual(["1", "2 d"]);
  fireEvent.click(
    within(screen.getByTestId("stats-delivery")).getByRole("button", {
      name: t("stats.time.over", { from: 90 }),
    }),
  );
  expect(names()).toEqual(["Roller"]);

  tab("list");
  expect(await value("parts")).toBe("3");
  expect((screen.getByLabelText(t("stats.year")) as HTMLSelectElement).value).toBe("2025");
});
