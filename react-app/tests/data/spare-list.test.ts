/** Decision 127: the spare part list of the people goes into the master list, and the dashboard counts all parts. */
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { priceComparison } from "../../src/domain/analytics";
import {
  averagePrice,
  bySlowest,
  deliverySteps,
  inStep,
  listOffers,
  mainCostParts,
  perLine,
  supplierRows,
  periodsOf,
  perPeriodSum,
  yearsOf,
} from "../../src/domain/dash-figures";
import {
  averageDays,
  costOf,
  deliveryDays,
  groupParts,
  inGroup,
  isLate,
  isRisk,
  listParts,
  missingFields,
  stockOf,
  withCreated,
  type CreatedPart,
  type MasterLike,
} from "../../src/domain/list-stats";
import { compareList, currencyCode, listDate, readSpareList } from "../../src/domain/spare-list";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import type { DataService } from "../../src/services/data-service";
import { exportMasterList, listMaster } from "../../src/services/masterlist-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { MAX_SPARE_LIST_BYTES, openSpareList, saveSpareList } from "../../src/services/spare-list-service";
import { loadStatData } from "../../src/services/stats-service";

/** The headers of the real list, line breaks included. */
const HEADERS = [
  "Item\nno.",
  "Supplier product description",
  "Supplier spare part no.",
  "Spare part manufacturer",
  "Manufacturer\nspare part no.",
  "Standard designation",
  "QTY",
  "Unit",
  "MOQ",
  "Spare part price",
  "Currency",
  "Delivery time (days)",
  "Suggested minimal stock",
  "Type (spare part/consumable)",
  "Special storage conditions",
  "AT&S SAP no.",
  "SAP Master data created by",
  "Datum",
  "Spare part Supplier",
  "Country of Origin",
  "Machine Manufacturer",
  "MNT Engineer",
  "Kommentar",
  "Übertragen SAP Ersatzteilliste",
  "",
];
type Cells = Record<string, string | number | Date | null>;
const START: Cells = {
  Item: 1,
  "Supplier product description": "Valve",
  "Supplier spare part no.": "V-1",
  QTY: 2,
  MOQ: 1,
  "Spare part price": 10,
  Currency: "€",
  "Delivery time (days)": 21,
  "AT&S SAP no.": 6000001,
  Datum: "2024/02/09",
  "Spare part Supplier": "111111   Alpha GmbH",
  "Machine Manufacturer": "Machine-Works",
};
const line = (more: Cells) => {
  const all: Cells = { ...START, ...more };
  return HEADERS.map((h) => all[h] ?? (h.startsWith("Item") ? (all.Item ?? null) : null)) as (
    string | number | null
  )[];
};
const read = (...lines: Cells[]) => readSpareList([[], ["Spare parts"], HEADERS, ...lines.map(line)])!;

async function file(lines: Cells[], { struck = [] as number[], sheet = "Parts 2024" } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Notes").addRow(["Supplier", "Phone"]);
  const ws = wb.addWorksheet(sheet);
  ws.addRow(HEADERS);
  lines.forEach((l, i) => {
    const row = ws.addRow(line(l));
    if (struck.includes(i))
      row.eachCell((c, n) => {
        if (n > 1) c.font = { strike: true };
      });
  });
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

describe("reading the list", () => {
  it("finds the header row and takes every column over", () => {
    const { records, findings } = read({
      "Spare part manufacturer": "ACME",
      "Type (spare part/consumable)": "sparepart",
      "Suggested minimal stock": 4,
      Kommentar: "ok",
      "Übertragen SAP Ersatzteilliste": "YES",
    });
    expect(findings).toEqual([]);
    expect(records[0]).toMatchObject({
      item_no: 1,
      supplier_description: "Valve",
      supplier_part_no: "V-1",
      manufacturer: "ACME",
      quantity: 2,
      moq: 1,
      price: 10,
      currency: "EUR",
      lead_time: "21",
      min_stock: 4,
      part_type: "Spare part",
      sap_matnr: "6000001",
      date: "2024-02-09",
      supplier: "111111 Alpha GmbH",
      machine_manufacturer: "Machine-Works",
      comments: "ok",
      transfer_flag: "YES",
    });
  });

  it("another table is not a spare part list", () => {
    expect(
      readSpareList([
        ["Supplier", "Phone"],
        ["Alpha", 1],
      ]),
    ).toBeNull();
    expect(readSpareList([])).toBeNull();
  });

  it("an SAP number in the quantity is left out and named with its row in Excel", () => {
    const { records, findings } = read({ QTY: 6015672 });
    expect(records[0]!.quantity).toBeNull();
    expect(findings).toEqual([{ row: 4, kind: "quantity", value: "6015672" }]);
  });

  it("a price with a German thousands point is read as thousands, others stay", () => {
    const prices = [1.226, "1.226 €", "1.234,5", 16.600000000000001, 688.888889, 0.125, 98.67, 10012];
    const { records, findings } = read(
      ...prices.map((p, i) => ({ "Spare part price": p, "AT&S SAP no.": 6000001 + i })),
    );
    expect(records.map((r) => r.price)).toEqual([1226, 1226, 1234.5, 16.6, 688.8889, 0.125, 98.67, 10012]);
    expect(findings.map((f) => [f.kind, f.value, f.other])).toEqual([
      ["price", "1.226", "1226"],
      ["price", "1.226 €", "1226"],
    ]);
  });

  it("currencies and dates in the ways people write them", () => {
    expect(["€", "$", "Euro", "usd", "US$", "¥", "dollars"].map(currencyCode)).toEqual([
      "EUR",
      "USD",
      "EUR",
      "USD",
      "USD",
      "JPY",
      null,
    ]);
    expect(
      ["2024/02/09", "2024-02-09", "9.2.2024", 45331, "2024/02/31", "soon", 7, null].map((d) => listDate(d)),
    ).toEqual(["2024-02-09", "2024-02-09", "2024-02-09", "2024-02-09", null, null, null, null]);
    const { records, findings } = read({ Currency: "dollars", Datum: "soon" });
    expect([records[0]!.currency, records[0]!.date]).toEqual([null, null]);
    expect(findings.map((f) => f.kind)).toEqual(["currency", "date"]);
  });

  it("the currency may stand in the price", () => {
    expect(read({ Currency: null, "Spare part price": "12.50 $" }).records[0]).toMatchObject({
      price: 12.5,
      currency: "USD",
    });
  });

  it("two rows with one SAP number both count, the second without the number", () => {
    const { records, findings } = read(
      {},
      { "Supplier spare part no.": "V-1b", Kommentar: "other supplier" },
    );
    expect(records.map((r) => r.sap_matnr)).toEqual(["6000001", null]);
    expect(records[1]!.comments).toBe("Same SAP number as another row: 6000001. other supplier");
    expect(findings).toEqual([{ row: 5, kind: "sapTwice", value: "6000001", other: "4" }]);
  });

  it("the same part twice without an SAP number is taken once; rows without a part are passed over", () => {
    const none = { "AT&S SAP no.": null };
    const empty = { ...none, "Supplier product description": null, "Supplier spare part no.": null };
    const { records, findings } = read(none, none, empty, { "AT&S SAP no.": "open" });
    expect(records).toHaveLength(1);
    expect(findings.map((f) => f.kind)).toEqual(["twice", "sapNo", "twice"]);
  });

  it("deleted: by the comment or struck through", () => {
    const rows = [HEADERS, line({ Kommentar: "gelöscht da ersetzt" }), line({ "AT&S SAP no.": 6000002 })];
    const { records, findings } = readSpareList(rows, [false, true, true])!;
    expect(records.map((r) => r.comments)).toEqual([
      "gelöscht da ersetzt",
      "Deleted (struck through in the list)",
    ]);
    expect(findings.map((f) => f.kind)).toEqual(["deleted", "deleted"]);
  });
});

describe("comparing with what is stored", () => {
  const [rec] = read({}).records;
  const stored = (more: Record<string, unknown>) => [{ id: "a", version: 1, ...rec, ...more }];

  it("new, changed, the same; an empty cell changes nothing", () => {
    expect(compareList([rec!], []).added).toHaveLength(1);
    expect(compareList([rec!], stored({ unit: "PCS" })).unchanged).toBe(1);
    expect(compareList([rec!], stored({ price: 9 })).changed[0]!.patch).toEqual({ price: 10 });
  });

  it("parts the app created stay as they are", () => {
    const c = compareList([rec!], stored({ price: 9, part_id: "SP-1" }));
    expect([c.own, c.changed.length, c.added.length]).toEqual([1, 0, 0]);
  });

  it("a part that has its SAP number now is the row of before", () => {
    const c = compareList([rec!], stored({ sap_matnr: null }));
    expect(c.changed[0]!.patch).toEqual({ sap_matnr: "6000001" });
  });
});

describe("loading the file", () => {
  let ds: DataService;
  const ctx = { now: () => new Date("2026-12-29T12:00:00Z"), user: () => "k@x.invalid" };
  beforeEach(() => {
    ds = createLocalDataService(new MemoryDriver(), ctx);
  });
  const LINES: Cells[] = [
    {},
    { "AT&S SAP no.": 6000002, "Supplier spare part no.": "V-2", Datum: new Date("2024-03-01T00:00:00Z") },
    { "AT&S SAP no.": 6000001, "Supplier spare part no.": "V-3" },
  ];

  it("preview, save, load again: nothing is there twice", async () => {
    const bytes = await file(LINES, { struck: [1] });
    const p = await openSpareList(ds, "list.xlsx", bytes);
    expect([p.sheet, p.rows, p.added.length]).toEqual(["Parts 2024", 3, 3]);
    expect(p.findings.map((f) => f.kind)).toEqual(["deleted", "sapTwice"]);
    expect(await listMaster(ds)).toEqual([]);
    const steps: number[] = [];
    expect(await saveSpareList(ds, p, (n) => steps.push(n))).toEqual({ added: 3, changed: 0 });
    expect(steps).toEqual([3]);

    const again = await openSpareList(ds, "list.xlsx", bytes);
    expect([again.added.length, again.changed.length, again.unchanged]).toEqual([0, 0, 3]);
    const more = await openSpareList(
      ds,
      "list.xlsx",
      await file([{ QTY: 5 }, ...LINES.slice(1), { "AT&S SAP no.": 6000009 }]),
    );
    expect([more.added.length, more.changed.length]).toEqual([1, 1]);
    await saveSpareList(ds, more);
    const rows = await listMaster(ds);
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.sap_matnr === "6000001")!.quantity).toBe(5);
    const logs = (await ds.repo("audit").all({ action: "import" })) as { summary?: string | null }[];
    expect(logs.map((l) => l.summary)).toContain("Loaded list.xlsx: 1 new, 1 changed, 2 as before");
  });

  it("the app's own export can be loaded back", async () => {
    await saveSpareList(ds, await openSpareList(ds, "list.xlsx", await file(LINES)));
    const out = await exportMasterList(ds, ctx.now());
    const back = await openSpareList(ds, out.fileName, out.bytes);
    expect([back.added.length, back.changed.length, back.unchanged]).toEqual([0, 0, 3]);
  });

  it("refuses other files with the reason", async () => {
    const refused = (b: Uint8Array) => openSpareList(ds, "x", b).then(String, (e: Error) => e.message);
    expect(await refused(new Uint8Array([1, 2, 3]))).toContain("not an Excel file");
    expect(await refused({ length: MAX_SPARE_LIST_BYTES + 1 } as Uint8Array)).toContain("larger than 50 MB");
    expect(await refused(await file([]))).toContain("has no parts");
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("A").addRow(["Name", "Phone"]);
    expect(await refused(new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer))).toContain(
      "No spare part list found",
    );
  });

  it("needs the right to edit the master list", async () => {
    const p = await openSpareList(ds, "list.xlsx", await file(LINES));
    const reader = createLocalDataService(new MemoryDriver(), { ...ctx, can: () => false });
    await expect(saveSpareList(reader, p)).rejects.toThrow("masterlist.edit");
  });

  it("SharePoint: new rows are written a few at a time, and an error stops the rest", async () => {
    const client = new MemoryListClient();
    const sp = createSharePointDataService(client, ctx);
    const many = Array.from({ length: 30 }, (_, i) => ({ "AT&S SAP no.": 6000001 + i }));
    const p = await openSpareList(sp, "list.xlsx", await file(many));
    let running = 0;
    let most = 0;
    let failAt = 12;
    const create = client.create.bind(client);
    client.create = async (list, fields) => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, 1));
      running--;
      if (list === "SAP_MasterList" && --failAt === 0) throw new Error("offline");
      return create(list, fields);
    };
    await expect(saveSpareList(sp, p)).rejects.toThrow("offline");
    expect(most).toBe(5);
    expect(running).toBe(0);
    // the same file again: only what is missing
    const rest = await openSpareList(sp, "list.xlsx", await file(many));
    expect(rest.added.length + rest.unchanged).toBe(30);
    expect(rest.unchanged).toBeGreaterThan(5);
    await saveSpareList(sp, rest);
    sp.refresh();
    expect(await listMaster(sp)).toHaveLength(30);
  });

  it("prices in EUR with the rates and names of the reference data", async () => {
    await ds.repo("exchangeRates").create({ currency: "USD", rate_to_eur: 0.9 });
    await ds.repo("suppliers").create({ supplier_no: "0000111111", name: "ALPHA INTERNATIONAL" });
    await saveSpareList(ds, await openSpareList(ds, "l.xlsx", await file([{ Currency: "$" }])));
    // a part the app created has the name only
    await ds
      .repo("masterList")
      .create({ supplier: "ALPHA INTERNATIONAL", price: 5, currency: "EUR", quantity: 1 } as never);
    const { parts } = (await loadStatData(ds)).list;
    expect(groupParts(parts, "supplier")).toMatchObject([
      { name: "ALPHA INTERNATIONAL", parts: 2, cost: 23 },
    ]);
  });
});

describe("figures", () => {
  const row = (id: string, more: Partial<MasterLike>): MasterLike => ({
    id,
    supplier_description: `Part ${id}`,
    quantity: 2,
    moq: 1,
    price: 100,
    currency: "EUR",
    lead_time: "20",
    min_stock: 1,
    supplier: "111111 Alpha",
    machine_manufacturer: "Machine-Works",
    part_type: "Spare part",
    date: "2024-02-09",
    ...more,
  });
  const { parts, deleted, noRate } = listParts(
    [
      row("1", {}),
      row("2", { supplier: "111111", moq: 6, lead_time: "70 days", machine_manufacturer: "MACHINE WORKS" }),
      row("3", { supplier: "222222 Beta", currency: "USD", quantity: null, moq: 3, date: "2026-05-01" }),
      row("4", {
        supplier: null,
        price: null,
        min_stock: null,
        lead_time: "depending on coating",
        date: null,
      }),
      row("5", { supplier: "222222 Beta", currency: "JPY", part_type: "Consumable" }),
      row("6", { comments: "gelöscht, doppelt" }),
    ],
    { rates: new Map([["USD", 0.5]]), suppliers: new Map() },
  );

  it("deleted parts do not count; a currency without a rate is named", () => {
    expect([parts.length, deleted]).toEqual([5, 1]);
    expect(noRate).toEqual([{ currency: "JPY", count: 1 }]);
  });

  it("costs = quantity x price in EUR, without a quantity the MOQ", () => {
    expect(parts.map((p) => p.cost)).toEqual([200, 200, 150, null, null]);
    expect(costOf(parts)).toBe(550);
    expect(stockOf(parts)).toBe(250);
  });

  it("per supplier: one group per number, highest costs first", () => {
    const groups = groupParts(parts, "supplier");
    expect(groups.map((g) => [g.name, g.parts, g.cost, g.costShare, g.partsShare, g.days, g.late])).toEqual([
      ["Alpha", 2, 400, 72.7, 40, 45, 1],
      ["Beta", 2, 150, 27.3, 40, 20, 0],
      ["", 1, 0, 0, 20, null, 0],
    ]);
    expect(parts.filter((p) => inGroup(p, "supplier", groups[1]!.key)).map((p) => p.id)).toEqual(["3", "5"]);
    expect(groupParts(parts, "machine")).toHaveLength(1);
    expect(groupParts([], "type")).toEqual([]);
  });

  it("delivery time and MOQ", () => {
    expect(["21", "6 weeks", "10 Tage", "2,5", "depending on coating", "", null].map(deliveryDays)).toEqual([
      21,
      42,
      10,
      2.5,
      null,
      null,
      null,
    ]);
    expect(averageDays(parts)).toBe(32.5);
    expect(averageDays([])).toBeNull();
    expect(parts.filter(isLate).map((p) => p.id)).toEqual(["2"]);
    // the MOQ is 6, asked for are 2: 4 x 100
    expect(parts.map((p) => p.extra)).toEqual([null, 400, null, null, null]);
  });

  it("new parts per year without a gap, per month of one year", () => {
    const dates = parts.map((p) => p.date);
    const added = (year: number | null) =>
      perPeriodSum(
        dates.map((date) => ({ date, value: 1 })),
        periodsOf(dates, year),
      );
    expect(yearsOf(dates)).toEqual([2026, 2024]);
    expect(periodsOf(dates, null)).toEqual(["2024", "2025", "2026"]);
    expect(added(null)).toEqual([3, 0, 1]);
    expect(added(2026)).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("parts by delivery time, slowest supplier first", () => {
    const none = { stock: 0, none: 0 };
    expect(deliverySteps(parts)).toEqual([none, { stock: 3, none: 0 }, none, { stock: 1, none: 0 }, none]);
    expect(parts.filter((p) => inStep(p, 3)).map((p) => p.id)).toEqual(["2"]);
    expect(bySlowest(groupParts(parts, "supplier")).map((g) => [g.name, g.days])).toEqual([
      ["Alpha", 45],
      ["Beta", 20],
    ]);
  });

  it("a long delivery without a minimum stock is a risk", () => {
    const list = listParts(
      [
        row("a", { lead_time: "61", min_stock: null }),
        row("b", { lead_time: "90", min_stock: 0 }),
        row("c", { lead_time: "165", min_stock: 1 }),
        row("d", { lead_time: "60", min_stock: null }),
        row("e", { lead_time: null, min_stock: null }),
      ],
      { rates: new Map(), suppliers: new Map() },
    ).parts;
    expect(list.filter(isRisk).map((p) => p.id)).toEqual(["a", "b"]);
    expect(deliverySteps(list).slice(2)).toEqual([
      { stock: 0, none: 1 },
      { stock: 0, none: 2 },
      { stock: 1, none: 0 },
    ]);
  });

  it("main cost parts: the most expensive ones until 80 % of the costs are reached", () => {
    const main = (...prices: (number | null)[]) =>
      mainCostParts(
        listParts(
          prices.map((price, i) => row(String(i), { price, quantity: 1 })),
          { rates: new Map(), suppliers: new Map() },
        ).parts,
      ).map((p) => p.cost);
    expect(main(200, 500, 300)).toEqual([500, 300]);
    expect(main(50, 799, null, 151)).toEqual([799, 151]);
    expect(main(5)).toEqual([5]);
    expect([main(), main(null, 0)]).toEqual([[], []]);
  });

  it("costs per tool line: a part with two lines counts for both", () => {
    const lines = ["DSM; ECP", "dsm", "N/A", null].map((use_for, i) =>
      row(String(i), { use_for, price: i + 1 }),
    );
    expect(perLine(listParts(lines, { rates: new Map(), suppliers: new Map() }).parts)).toEqual([
      { name: "DSM", parts: 2, cost: 6 },
      { name: "ECP", parts: 1, cost: 2 },
    ]);
  });

  it("more about a supplier: its machines, slowest part and average price", () => {
    const rows = supplierRows(
      [...parts, { ...parts[0]!, id: "7", machine: "Hakuto", days: null }],
      [{ date: "2026-01-02", supplier: "Gamma", value: 5 }],
      { parts, quotes: [] },
    );
    expect(rows.map((r) => [r.name, r.machines, r.longest, r.averagePrice, r.quotes, r.since])).toEqual([
      ["Alpha", ["Machine-Works", "Hakuto"], 70, 100, 0, "2024-02"],
      ["Beta", ["Machine-Works"], 20, 50, 0, "2024-02"],
      ["", ["Machine-Works"], null, null, 0, ""],
      ["Gamma", [], null, null, 1, ""],
    ]);
  });

  it("the average price leaves out parts without one", () => {
    expect(averagePrice(parts)).toBe(83.33);
    expect(averagePrice([])).toBeNull();
  });

  it("prices of the list are compared with the quotes; a size used for several parts is no part number", () => {
    const list = listParts(
      [
        row("a", { supplier_part_no: "VUVG-10", price: 10 }),
        row("b", { supplier_part_no: "3x15mm", price: 120 }),
        row("c", { supplier_part_no: "3x15mm", price: 130 }),
        row("d", { supplier_part_no: "TWICE-1", price: 9, quote_id: "Q1" }),
      ],
      { rates: new Map(), suppliers: new Map() },
    ).parts;
    const offers = listOffers(list);
    expect(offers.lines.map((l) => l.mfr_part_no)).toEqual(["VUVG-10"]);
    const found = priceComparison(
      [...offers.quotes, { id: "Q1", supplier_name: "Beta", quote_date: "2026-03-01" }],
      [...offers.lines, { quote_id: "Q1", mfr_part_no: " vuvg-10 ", net_price_eur: 12, qty: 3 }],
    );
    expect(found).toMatchObject([
      { lowest: 10, lowestBy: "Alpha", highest: 12, highestBy: "Beta", spread: 20, saving: 6 },
    ]);
  });

  it("missing data, most first", () => {
    const missing = missingFields(parts);
    expect(missing[0]!.count).toBe(5);
    // a choice, not missing data
    expect(missing.some((m) => (m.field as string) === "min_stock")).toBe(false);
    expect(missing.find((m) => m.field === "quantity")).toEqual({ field: "quantity", count: 1 });
    expect(missing.some((m) => m.field === "currency")).toBe(false);
  });
});

describe("the same parts for every tab (decision 128)", () => {
  const created = (id: string, more: Partial<CreatedPart>): CreatedPart => ({
    id,
    status: "created",
    sap_system: "P50",
    sap_matnr: "6009001",
    sap_created_at: "2026-12-20T10:00:00Z",
    desc_en: "Sensor",
    src_desc: "Sensor M8",
    mfr_part_no: "S-1",
    manufacturer_name: "Gamma",
    manufacturer_no: "333333",
    src_qty: "2",
    price: 5,
    planned_deliv_time: 14,
    reorder_point: 3,
    part_category: "New part",
    machine: "HIRATA MAG",
    use_for: "DSM",
    ...more,
  });

  it("created parts that are not in the master list count too, never twice", () => {
    const master: MasterLike[] = [
      { id: "m1", part_id: "SP-1", sap_matnr: "6009001", price: 1 },
      { id: "m2", sap_matnr: "6009002" },
    ];
    const rows = withCreated(
      master,
      [
        created("SP-1", { quote_id: "Q-1" }),
        created("SP-2", { sap_matnr: "6009002" }),
        created("SP-3", { sap_matnr: "6009003", part_category: "Consumable" }),
        created("SP-4", { sap_system: "C48", sap_matnr: "6009002" }),
        created("SP-5", { status: "to_fill", sap_matnr: null }),
      ],
      "HIRATA MAG=Hirata",
    );
    expect(rows.map((r) => r.id)).toEqual(["m1", "m2", "SP-3", "SP-4"]);
    expect(rows[0]).toMatchObject({ price: 1, use_for: "DSM", quote_id: "Q-1" });
    expect(rows[2]).toMatchObject({
      supplier: "333333 Gamma",
      supplier_description: "Sensor M8",
      quantity: 2,
      lead_time: "14",
      min_stock: 3,
      part_type: "Consumable",
      date: "2026-12-20",
      machine_manufacturer: "Hirata",
    });
    const { parts: all } = listParts(rows, { rates: new Map(), suppliers: new Map() });
    expect(all.map((p) => p.test)).toEqual([false, false, false, true]);
  });

  it("a quote, a part and the list name one supplier the same way", async () => {
    const ds = createLocalDataService(new MemoryDriver(), {
      now: () => new Date(),
      user: () => "k@x.invalid",
    });
    await ds.repo("suppliers").create({ supplier_no: "333333", name: "GAMMA CORPORATION" });
    await ds.repo("supplierAliases").create({ quote_name: "Gamma", supplier_no: "333333" });
    await ds.repo("quotes").create({ file_name: "a.pdf", kind: "pdf", supplier_name: "Gamma" } as never);
    await ds
      .repo("quotes")
      .create({ file_name: "b.pdf", kind: "pdf", supplier_name: "Gamma", supplier_no: "333333" } as never);
    await ds
      .repo("quotes")
      .create({ file_name: "c.pdf", kind: "pdf", supplier_name: "Nobody knows" } as never);
    for (const supplier of ["333333  Gamma", "Gamma", "gamma corporation"])
      await ds.repo("masterList").create({ supplier, supplier_description: supplier } as never);
    const d = await loadStatData(ds);
    expect(groupParts(d.list.parts, "supplier").map((g) => [g.name, g.parts])).toEqual([
      ["GAMMA CORPORATION", 3],
    ]);
    expect(d.quotes.map((q) => q.supplier_name).sort()).toEqual([
      "GAMMA CORPORATION",
      "GAMMA CORPORATION",
      "Nobody knows",
    ]);
  });
});
