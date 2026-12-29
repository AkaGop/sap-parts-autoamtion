// @vitest-environment jsdom
/** Dashboard (decisions 127 to 129): load the list, click a figure to see its parts; same parts, but no figure on two tabs. */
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
  expect(screen.getByText(/KRW \(1\)/)).toBeTruthy();

  const names = () =>
    [...screen.getByTestId("stats-list-parts").querySelectorAll("tbody tr td:first-child")].map(
      (c) => c.textContent,
    );
  // the parts that make 80 % of the costs
  expect(names()).toEqual(["Roller", "Valve"]);
  for (const [tile, parts] of [
    ["cost", ["Roller", "Valve", "Belt"]],
    ["parts", ["Roller", "Valve", "Belt", "Sensor"]],
    ["main", ["Roller", "Valve"]],
  ] as const) {
    fireEvent.click(screen.getByTestId(`kpi-${tile}`));
    expect(names(), tile).toEqual(parts);
  }
  fireEvent.click(screen.getByRole("tab", { name: t("stats.tab.work") }));
  fireEvent.click(
    within(await screen.findByTestId("stats-missing")).getByRole("button", {
      name: t("listkpi.field.quantity"),
    }),
  );
  expect(names()).toEqual(["Belt"]);
  expect(
    screen.getByText(
      t("listkpi.partsOf", {
        name: t("stats.work.without", { field: t("listkpi.field.quantity") }),
        count: 1,
      }),
    ),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole("tab", { name: t("stats.tab.list") }));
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

const TABS = ["overview", "list", "suppliers", "stock", "savings", "work"] as const;
const openTab = (name: (typeof TABS)[number]) =>
  fireEvent.click(screen.getByRole("tab", { name: t(`stats.tab.${name}`) }));

/** Three parts of the list, one test part of C48 and a quote of a supplier without parts. */
const seed = {
  ...SMALL_SEED,
  entities: {
    ...SMALL_SEED.entities,
    masterList: [
      {
        supplier_description: "Valve",
        supplier: "111111 Alpha",
        price: 100,
        lead_time: "20",
        date: "2024-02-09",
        part_type: "Spare part",
        min_stock: 2,
        machine_manufacturer: "Hakuto",
      },
      {
        supplier_description: "Roller",
        supplier: "222222 Beta",
        price: 900,
        lead_time: "113",
        date: "2025-03-09",
        part_type: "Consumable",
        moq: 3,
        manufacturer: "NSK",
        country_origin: "JP",
        machine_manufacturer: "Schmid",
      },
      {
        supplier_description: "Belt",
        supplier: "111111 Alpha",
        price: 50,
        lead_time: "21",
        date: "2025-04-09",
        machine_manufacturer: "Hakuto",
      },
    ].map((row, i) => ({ moq: 1, ...row, sap_matnr: `600000${i}`, quantity: 1, currency: "EUR" })),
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
    handovers: [
      {
        sap_system: "C48",
        part_ids: ["a", "b"],
        file_name: "x.txt",
        exported_by: "k@x.invalid",
        exported_at: "2025-12-21T10:00:00Z",
        result_rows: [
          { part_id: "a", outcome: "created" },
          { part_id: "b", outcome: "failed" },
        ],
      },
    ],
  },
} as unknown as SeedFile;

it("every tab counts the same parts with the same filter, and a click shows them", async () => {
  renderApp(seed);
  const value = async (id: string) =>
    (await screen.findByTestId(`kpi-${id}`, {}, wait)).querySelector(".kpi-tile-value")!.textContent;
  const values = (...ids: string[]) => Promise.all(ids.map(value));
  const names = () =>
    [...screen.getByTestId("stats-list-parts").querySelectorAll("tbody tr td:first-child")].map(
      (c) => c.textContent,
    );
  const bar = (id: string, name: string) =>
    fireEvent.click(within(screen.getByTestId(id)).getByRole("button", { name }));
  const column = (id: string, i: number) =>
    fireEvent.click(screen.getByTestId(id).querySelectorAll(".chart-hit")[i]!);

  expect(await values("parts", "cost", "main")).toEqual(["3", "1,050", "1"]);
  expect(screen.getByTestId("stats-notes").textContent).toContain(t("stats.testsLeftOut", { count: 1 }));
  expect(names()).toEqual(["Roller"]);
  bar("stats-machine-cost", "Hakuto");
  expect(names()).toEqual(["Valve", "Belt"]);
  column("stats-added", 1);
  expect(names()).toEqual(["Roller", "Belt"]);
  // the same with the keyboard: the table of the chart
  bar("stats-added", t("dash.showTable"));
  bar("stats-added", "2024");
  expect(names()).toEqual(["Valve"]);
  // no part of the list has a tool line
  expect(screen.queryByTestId("stats-lines")).toBeNull();

  openTab("suppliers");
  expect(await values("suppliers", "biggest", "slowest")).toEqual(["2", "85.7 %", "113 d"]);
  expect(screen.getByTestId("kpi-suppliers").textContent).toContain(
    t("stats.suppliers.onlyQuotes", { count: 1 }),
  );
  // the parts clicked on another tab are not shown here
  expect(screen.queryByTestId("stats-list-parts")).toBeNull();
  bar("stats-supplier-parts", "Alpha");
  expect(names()).toEqual(["Valve", "Belt"]);
  bar("stats-suppliers", "Delta");
  expect(screen.getByText(t("listkpi.partsOf", { name: "Delta", count: 0 }))).toBeTruthy();
  for (const tile of ["biggest", "slowest"]) {
    fireEvent.click(screen.getByTestId(`kpi-${tile}`));
    expect(names(), tile).toEqual(["Roller"]);
  }

  openTab("stock");
  expect(await values("risk", "no-stock", "stock", "days")).toEqual(["1", "2", "200", "51.3 d"]);
  expect(names()).toEqual(["Roller"]);
  column("stats-delivery", 1);
  expect(names()).toEqual(["Belt", "Valve"]);
  for (const [tile, parts] of [
    ["no-stock", ["Roller", "Belt"]],
    ["stock", ["Valve"]],
    ["days", ["Roller", "Belt", "Valve"]],
    ["risk", ["Roller"]],
  ] as const) {
    fireEvent.click(screen.getByTestId(`kpi-${tile}`));
    expect(names(), tile).toEqual(parts);
  }
  bar("stats-stock-value", "Valve");
  expect(names()).toEqual(["Valve"]);
  bar("stats-risk-machines", "Schmid");
  expect(names()).toEqual(["Roller"]);

  // the filter stays when the tab changes
  fireEvent.change(screen.getByLabelText(t("stats.which")), { target: { value: "tests" } });
  fireEvent.change(screen.getByLabelText(t("stats.year")), { target: { value: "2025" } });
  expect(await value("no-stock")).toBe("3");

  openTab("savings");
  expect(await values("moq", "same", "up")).toEqual(["1,800", "0", "0"]);
  expect(screen.getByText(t("stats.savings.sameNone"))).toBeTruthy();
  expect(names()).toEqual(["Roller"]);
  bar("stats-moq-parts", "Roller");
  expect(names()).toEqual(["Roller"]);

  openTab("work");
  expect(await values("lead", "first", "complete")).toEqual(["2 d", "50 %", "33.3 %"]);
  fireEvent.click(screen.getByTestId("kpi-complete"));
  expect(names()).toEqual(["Belt", "Test sensor"]);

  openTab("list");
  expect(await values("parts", "cost")).toEqual(["3", "957"]);
  bar("stats-lines", "DSM");
  expect(names()).toEqual(["Test sensor"]);
  expect((screen.getByLabelText(t("stats.year")) as HTMLSelectElement).value).toBe("2025");
});

it("no figure is on two tabs, and every tab asks its own question", async () => {
  // a link from before the tabs were changed
  window.location.hash = "#/dashboard/prices";
  renderApp(seed);
  await screen.findByText(t("stats.question.savings"), {}, wait);
  // with the test part every panel has something to show
  fireEvent.change(screen.getByLabelText(t("stats.which")), { target: { value: "tests" } });
  const home = new Map<string, string>();
  const twice: string[] = [];
  for (const tab of [...TABS.slice(1), "overview"] as const) {
    openTab(tab);
    await screen.findByText(t(`stats.question.${tab}`), {}, wait);
    const page = document.querySelector(".tab-body")!;
    const details = page.querySelector(".list-parts");
    const titles = [...page.querySelectorAll(".kpi-tile-label, .panel-title")]
      .filter((e) => !details?.contains(e))
      .map((e) => e.textContent);
    expect(titles.length, tab).toBeGreaterThan(4);
    for (const title of titles) {
      if (home.has(title)) twice.push(`${title}: ${home.get(title)} and ${tab}`);
      home.set(title, tab);
    }
  }
  expect(twice).toEqual([]);
});
