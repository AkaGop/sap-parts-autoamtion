// @vitest-environment jsdom
/** Dashboard, All parts and costs (decision 127): load the list, see the figures, click one to see its parts. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import { renderApp } from "../helpers/render-app";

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

  const cost = await screen.findByTestId("listkpi-cost", {}, wait);
  expect(within(cost).getByText("1,150")).toBeTruthy();
  expect(screen.queryByTestId("spare-list-preview")).toBeNull();
  expect(within(screen.getByTestId("listkpi-late")).getByText("1")).toBeTruthy();
  expect(screen.getByText(/KRW \(1\)/)).toBeTruthy();

  const names = () =>
    [...screen.getByTestId("stats-list-parts").querySelectorAll("tbody tr td:first-child")].map(
      (c) => c.textContent,
    );
  expect(names()).toEqual(["Roller", "Valve", "Belt", "Sensor"]);
  fireEvent.click(within(screen.getByTestId("listkpi-supplier-cost")).getByRole("button", { name: "Alpha" }));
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
    fireEvent.click(screen.getByTestId(`listkpi-${tile}`));
    expect(names(), tile).toEqual(parts);
  }
  fireEvent.click(
    within(screen.getByTestId("listkpi-missing")).getByRole("button", { name: t("listkpi.field.quantity") }),
  );
  expect(names()).toEqual(["Belt"]);

  fireEvent.change(screen.getByLabelText(t("listkpi.year")), { target: { value: "2024" } });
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
