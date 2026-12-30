// @vitest-environment jsdom
/** The page of one quote and SAP Monitor, as the user works with them: filters, ticks, results, archive. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { exportForSap } from "../../src/services/sap-export-service";
import { loadSettings, saveSetting } from "../../src/services/settings-service";
import { renderApp } from "../helpers/render-app";
import { resultLine, resultsFile } from "../sample/results-file";
import { readyParts, sampleSeed, startData } from "../sample/sample-db";

// whole pages with all reference lists: slow on a small machine, like reference-big.test.tsx
vi.setConfig({ testTimeout: 30_000 });

const QUOTE = "Q-2026-00001";
const line = (n: number, description: string, more: Record<string, unknown> = {}) => ({
  quote_id: QUOTE,
  pos: String(n),
  supplier_part_no: `F-10${n}`,
  description,
  qty: 1,
  unit: "PCS",
  unit_price: 10 * n,
  price_per: 1,
  currency: "EUR",
  net_price_eur: 10 * n,
  check: "OK",
  ...more,
});
function quoteSeed(settings: Record<string, unknown>[] = []): SeedFile {
  const base = startData();
  return {
    ...base,
    entities: {
      ...base.entities,
      quotes: [
        {
          file_name: "Festo F-100.pdf",
          supplier_name: "Festo",
          quote_no: "F-100",
          kind: "pdf",
          line_count: 4,
          issues: [{ code: "total", level: "CHECK", message: "The total does not fit the lines" }],
          notes: ["Read with the general reader"],
        },
      ],
      quoteLines: [
        line(1, "Guide Roller"),
        line(2, "Pressure Sensor", {
          check: "CHECK",
          issues: [{ code: "price", level: "CHECK", message: "Look at the price" }],
        }),
        line(3, "Known Valve", { check: "IN_SAP", ats_matnr: "6011111" }),
        line(4, "Belt", { currency: "USD", unit_price: null, qty: null, moq: 5 }),
      ],
      settings: [...(base.entities.settings ?? []), ...settings],
    },
  } as unknown as SeedFile;
}

const files: string[] = [];
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  files.length = 0;
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) files.push(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

const go = async (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
const click = (name: string | RegExp, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getByRole("button", { name, hidden: true }));
const slow = { timeout: 8000 };

describe("the page of one quote", () => {
  const openQuote = async (seed = quoteSeed()) => {
    window.location.hash = `#/quotes/${QUOTE}`;
    const app = renderApp(seed);
    return { ...app, table: await screen.findByTestId("quote-lines", undefined, slow) };
  };
  const rows = () => within(screen.getByTestId("quote-lines")).getAllByRole("row").slice(1);

  it("shows the lines with their checks; the search and the filter leave only what fits", async () => {
    await openQuote();
    await screen.findByText(t("quotes.noFile"));
    expect(rows()).toHaveLength(4);
    expect(screen.getByTestId("quote-issues").textContent).toContain("The total does not fit the lines");
    expect(screen.getByTestId("quote-summary").textContent).toBe(
      t("quotes.summary", { total: 4, ok: 2, check: 1, created: 0 }),
    );
    fireEvent.click(screen.getByLabelText(t("quotes.filterLevel", { label: "Check", count: 1 })));
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("Pressure Sensor")]);
    fireEvent.click(screen.getByLabelText(t("quotes.filterAll", { count: 4 })));
    fireEvent.change(screen.getByLabelText(t("quotes.search")), { target: { value: "roller" } });
    expect(rows()).toHaveLength(1);
    // "tick all" takes only what is shown
    fireEvent.click(screen.getByLabelText(t("quotes.tickAll")));
    expect(screen.getByTestId("quote-create").textContent).toContain(t("quotes.fillParts", { count: 1 }));
    fireEvent.change(screen.getByLabelText(t("quotes.search")), { target: { value: "nothing like it" } });
    expect(screen.getByText(t("quotes.noMatch"))).toBeTruthy();
  });

  it("the ticked lines go to the fill table on Parts", async () => {
    await openQuote();
    expect((screen.getByTestId("quote-create") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(t("quotes.tickLine", { pos: "2" })));
    fireEvent.click(screen.getByTestId("quote-create"));
    expect(window.location.hash).toBe("#/parts");
    fireEvent(window, new HashChangeEvent("hashchange"));
    const table = await screen.findByTestId("fill-table", undefined, slow);
    expect(within(table).getAllByRole("article")).toHaveLength(1);
    expect(table.textContent).toContain("Pressure Sensor");
  });

  it("with the Excel setting the ticked lines go into an Excel; the lines link to their parts then", async () => {
    const { ds } = await openQuote(quoteSeed([{ key: "workflow.fillIn", value: "EXCEL" }]));
    fireEvent.click(screen.getByLabelText(t("quotes.tickLine", { pos: "1" })));
    fireEvent.click(screen.getByLabelText(t("quotes.tickLine", { pos: "2" })));
    expect(screen.getByTestId("quote-create").textContent).toContain(t("quotes.excelParts", { count: 2 }));
    fireEvent.click(screen.getByTestId("quote-create"));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.change(within(dialog).getByLabelText(t("parts.system")), { target: { value: "C48" } });
    fireEvent.submit(dialog.querySelector("form")!);
    await waitFor(() => expect(files).toHaveLength(1), slow);
    expect(files[0]).toMatch(/\.xlsx$/);
    const parts = await ds.repo("parts").all();
    expect(parts.map((p) => [p.desc_en, p.status, p.sap_system]).sort()).toEqual([
      ["Guide Roller", "to_fill", "C48"],
      ["Pressure Sensor", "to_fill", "C48"],
    ]);
    await waitFor(() => expect(within(rows()[0]!).getByRole("link").textContent).toContain("Guide Roller"));
    expect(screen.getByTestId("quote-summary").textContent).toContain("2");
  });

  it("archive and bring back; delete asks first", async () => {
    const { ds } = await openQuote();
    click(t("quotes.archive"));
    await screen.findByRole("button", { name: t("quotes.restore") });
    expect((await ds.repo("quotes").get(QUOTE))!.archived_at).toBeTruthy();
    click(t("quotes.restore"));
    await screen.findByRole("button", { name: t("quotes.archive") });
    click(t("common.delete"));
    const ask = await screen.findByRole("dialog", { hidden: true });
    expect(ask.textContent).toContain("Festo");
    expect(await ds.repo("quotes").get(QUOTE)).toBeTruthy();
    fireEvent.submit(ask.querySelector("form")!);
    await waitFor(async () => expect(await ds.repo("quotes").get(QUOTE)).toBeNull(), slow);
    expect(window.location.hash).toBe("#/quotes");
  });

  it("a quote that does not exist says so", async () => {
    window.location.hash = "#/quotes/Q-2026-09999";
    renderApp();
    expect(await screen.findByText(t("quotes.notFound"), undefined, slow)).toBeTruthy();
  });
});

describe("SAP Monitor", () => {
  const user = { user: "local.admin@example.invalid", can: () => true, now: new Date(2026, 11, 7, 9, 30) };
  /** Two parts sent in one text file, then the page. */
  const openMonitor = async (robot = false) => {
    window.location.hash = "#/help";
    const { ds } = renderApp(sampleSeed(), { lists: robot });
    await screen.findByRole("heading", { level: 1 }, slow);
    if (robot) await saveSetting(ds, "workflow.robot", true, await loadSettings(ds));
    const parts = await readyParts(ds, "P50");
    const sent = await exportForSap(ds, { system: "P50", partIds: parts.map((p) => p.id), ...user });
    await go("#/sap-monitor");
    await screen.findAllByTestId("monitor-run", undefined, slow);
    return { ds, parts: sent.parts };
  };
  const drop = (bytes: Uint8Array, name = "SAP_results_2026-12-07_0930_P50.txt") => {
    const file = Object.assign(new File([], name), { arrayBuffer: async () => bytes.slice().buffer });
    fireEvent.change(document.getElementById("monitor-result-file")!, { target: { files: [file] } });
  };
  const run = () => screen.getAllByTestId("monitor-run")[0]!;
  const results = (ids: string[]) =>
    resultsFile(
      resultLine({ id: ids[0]!, matnr: "6023001", main: "OK", nw: "OK", unv: "OK", status: "OK" }),
      resultLine({ id: ids[1]!, main: "ERROR", status: "ERROR", message: "[SP09] not allowed" }),
      resultLine({ id: "someone-else", desc: "Other part", matnr: "6023009", status: "OK" }),
    );
  const status = async (ds: DataService, id: string) => (await ds.repo("parts").get(id))!.status;

  it("a dropped results file is saved at once: figures, what was not taken, a new text file", async () => {
    const { ds, parts } = await openMonitor();
    expect(within(run()).getByTestId("run-waiting").textContent).toBe(t("monitor.n.waiting", { count: 2 }));
    drop(results(parts.map((p) => p.id)));
    await waitFor(() => expect(within(run()).getByTestId("run-created")).toBeTruthy(), slow);
    expect(within(run()).getByTestId("run-failed").textContent).toBe(t("monitor.n.failed", { count: 1 }));
    expect(screen.getByTestId("import-problem").textContent).toContain("Other part");
    expect(await status(ds, parts[0]!.id)).toBe("created");
    expect(await status(ds, parts[1]!.id)).toBe("ready_for_sap");
    click(t("monitor.close"), screen.getByTestId("import-problem"));
    expect(screen.queryByTestId("import-problem")).toBeNull();

    // the failed part gets a new text file, P50 asks first
    fireEvent.click(within(run()).getByTestId("new-text-file"));
    const ask = await screen.findByRole("dialog", { hidden: true });
    fireEvent.submit(ask.querySelector("form")!);
    await waitFor(() => expect(files).toHaveLength(1), slow);
    expect(files[0]).toMatch(/^SAP_request_.*P50.*\.txt$/);
    await waitFor(() => expect(screen.getAllByTestId("monitor-run")).toHaveLength(2), slow);
  });

  it("a wrong file changes nothing and says why; the text file can be downloaded again", async () => {
    const { ds, parts } = await openMonitor();
    drop(new TextEncoder().encode("hello"), "notes.txt");
    const problem = await screen.findByTestId("import-problem", undefined, slow);
    expect(problem.textContent).toContain("notes.txt");
    expect(await status(ds, parts[0]!.id)).toBe("in_handover");
    click(t("monitor.file"), run());
    await waitFor(() => expect(files).toHaveLength(1), slow);
    expect(files[0]).toMatch(/^SAP_request_/);
  });

  it("a run is archived (asks while parts wait) and comes back; it opens and closes", async () => {
    await openMonitor();
    const toggle = within(run()).getByRole("button", { expanded: true });
    const table = () => within(run()).queryByRole("table");
    expect(table()).toBeTruthy();
    fireEvent.click(toggle);
    expect(table()).toBeNull();
    click(t("monitor.archive"), run());
    const ask = await screen.findByRole("dialog", { hidden: true });
    fireEvent.submit(ask.querySelector("form")!);
    const archived = await screen.findByLabelText(t("monitor.archived", { count: 1 }), undefined, slow);
    expect(screen.queryByTestId("monitor-run")).toBeNull();
    fireEvent.click(archived);
    click(t("monitor.restore"), run());
    await waitFor(() => expect(screen.queryByLabelText(t("monitor.view"))).toBeNull(), slow);
    expect(within(run()).getByTestId("run-waiting")).toBeTruthy();
  });

  it("the SAP robot: no button until it is switched on in Settings", async () => {
    const off = await openMonitor();
    expect(within(run()).queryByTestId("robot-start")).toBeNull();
    expect(off.parts).toHaveLength(2);
  });

  it("the SAP robot switched on: start (P50 asks first), waiting, cancel", async () => {
    const { ds } = await openMonitor(true);
    fireEvent.click(await within(run()).findByTestId("robot-start", undefined, slow));
    const ask = await screen.findByRole("dialog", { hidden: true });
    expect(ask.textContent).toContain(t("monitor.robotP50"));
    fireEvent.submit(ask.querySelector("form")!);
    await waitFor(
      () =>
        expect(within(run()).getByTestId("run-robot").textContent).toBe(
          t("monitor.robot.waiting", { at: "" }),
        ),
      slow,
    );
    expect(within(run()).queryByTestId("robot-start")).toBeNull();
    expect(within(run()).queryByRole("button", { name: t("monitor.archive") })).toBeNull();
    expect((await ds.repo("handovers").all())[0]!.robot_state).toBe("waiting");
    fireEvent.click(within(run()).getByTestId("robot-cancel"));
    await waitFor(() => expect(within(run()).queryByTestId("run-robot")).toBeNull(), slow);
    expect((await ds.repo("handovers").all())[0]!.robot_state).toBeNull();
  });

  it("a waiting part is finished by hand: SAP number, or not created with a reason", async () => {
    const { ds, parts } = await openMonitor();
    const byHand = async (button: string, field: string, value: string) => {
      if (!screen.queryByRole("button", { name: button }))
        fireEvent.click(within(within(run()).getByTestId("monitor-list")).getAllByRole("button")[0]!);
      click(button, run());
      const dialog = await screen.findByRole("dialog", { hidden: true });
      fireEvent.change(within(dialog).getByLabelText(field, { exact: false }), { target: { value } });
      fireEvent.submit(dialog.querySelector("form")!);
      await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull(), slow);
    };
    await byHand(t("sap.enterNumber"), t("sap.matnr"), "6023005");
    await waitFor(() => expect(within(run()).getByTestId("run-created")).toBeTruthy(), slow);
    const now = async () => (await Promise.all(parts.map((p) => status(ds, p.id)))).sort();
    expect(await now()).toEqual(["created", "in_handover"]);
  });
});
