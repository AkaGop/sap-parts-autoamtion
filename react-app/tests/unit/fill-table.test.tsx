// @vitest-environment jsdom
/** M9.14: the fill table on the Parts page: open, fill, copy, save, text file; and the setting for the Excel. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import { askToFill } from "../../src/pages/parts/fill-request";
import type { SeedFile } from "../../src/seed/seed-format";
import type { DataService } from "../../src/services/data-service";
import { renderApp } from "../helpers/render-app";
import { startData } from "../sample/sample-db";

const line = (n: number, description: string) => ({
  quote_id: "Q-2026-00001",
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
});
function seed(settings: Record<string, unknown>[] = []): SeedFile {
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
          line_count: 2,
        },
      ],
      quoteLines: [line(1, "Guide Roller"), line(2, "Pressure Sensor")],
      settings: [...(base.entities.settings ?? []), ...settings],
    },
  } as unknown as SeedFile;
}

const files: string[] = [];
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  files.length = 0;
  window.location.hash = "#/parts";
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) files.push(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

const cell = (field: string, name: string) => screen.getByLabelText(`${field}: ${name}`);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
/** jsdom does not open a <dialog>, so it counts as hidden there */
const dialog = () => screen.findByRole("dialog", { hidden: true });
const next = () => fireEvent.click(screen.getByRole("button", { name: t("table.next") }));
const open = async () => {
  fireEvent.click(await screen.findByRole("button", { name: t("board.fill") }, { timeout: 5000 }));
  return screen.findByTestId("fill-table");
};

// whole pages with all reference lists: slow on a small machine, like reference-big.test.tsx
vi.setConfig({ testTimeout: 30_000 });

/** Everything part 1 (Guide Roller) needs before SAP. */
async function fillGuideRoller(ds: DataService) {
  const one = "Guide Roller";
  // the glossary suggests the German text: it counts after OK
  const ok = within(cell("Description DE", one).closest(".pf-field")!).getByRole("button", {
    name: t("common.ok"),
  });
  fireEvent.click(ok);
  type(cell("Use for", one), "N/A");
  // the PDF has no MOQ: the table asks for it (setting "MOQ is required", on by default)
  type(cell("MOQ", one), "1");
  type(cell("Material group", one), "3602");
  const cls = (await ds.repo("classes").all())[0]!.class_name;
  type(cell("Class", one), cls);
  for (const [f, v] of [
    ["SAP supplier no.", (await ds.repo("suppliers").all())[0]!.supplier_no],
    ["Reorder point", "0"],
    ["Lead time", "30"],
    ["Country of origin", "DE"],
  ] as const) {
    const input = screen.queryByLabelText(`${f}: ${one}`);
    if (input) type(input, v);
  }
}

describe("fill table", () => {
  it("shows only the open cells, saves both parts and puts the complete one into the text file", async () => {
    const { ds } = renderApp(seed());
    const table = await open();
    expect(within(table).queryByLabelText(/^Moving price EUR/)).toBeNull();
    fireEvent.change(screen.getByLabelText(t("parts.system")), { target: { value: "C48" } });
    const send = screen.getByTestId("fill-table-send") as HTMLButtonElement;
    expect(send.disabled).toBe(true);

    // fill part 1; "Same for all" copies a value to part 2
    const one = "Guide Roller";
    expect(screen.queryByTestId("fill-table-robot")).toBeNull(); // the SAP robot is off
    await fillGuideRoller(ds);
    const use = cell("Use for", one).closest<HTMLElement>(".pf-field")!;
    fireEvent.click(within(use).getByRole("button", { name: t("table.same") }));
    // nothing is left to do for part 1
    expect(table.querySelector("article")!.textContent).toContain(t("fill.outcome.submit"));
    expect(send.disabled).toBe(false);
    expect(screen.queryByLabelText("Use for: Pressure Sensor")).toBeNull();
    next();
    expect((cell("Use for", "Pressure Sensor") as HTMLInputElement).value).toBe("N/A");
    expect(await ds.repo("parts").all()).toHaveLength(0);

    fireEvent.click(send);
    await screen.findByTestId("to-fill-result", undefined, { timeout: 5000 });
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^SAP_request_.*C48.*\.txt$/);
    const parts = await ds.repo("parts").all();
    expect(parts.map((p) => [p.desc_en, p.status]).sort()).toEqual([
      ["Guide Roller", "in_handover"],
      ["Pressure Sensor", "to_fill"],
    ]);
    // the open one is on the line of the quote again
    fireEvent.click(screen.getByRole("button", { name: t("common.close") }));
    await waitFor(() => expect(screen.getByTestId("quote-board").textContent).toContain("1 to fill"));
    await open();
    expect(screen.queryByLabelText(t("table.tick", { name: "Guide Roller" }))).toBeNull();
    expect(screen.getByTestId("fill-table-left").textContent).toContain("1 (Sent to SAP)");
  });

  it("with the SAP robot on, Save and start SAP robot hands the run to the robot: nothing is downloaded", async () => {
    const { ds } = renderApp(seed([{ key: "workflow.robot", value: true }]), { lists: true });
    await open();
    fireEvent.change(screen.getByLabelText(t("parts.system")), { target: { value: "C48" } });
    await fillGuideRoller(ds);
    const robot = (await screen.findByTestId("fill-table-robot")) as HTMLButtonElement;
    expect(robot.disabled).toBe(false);
    fireEvent.click(robot);
    await screen.findByTestId("sap-robot-files", undefined, { timeout: 5000 });
    expect(files).toEqual([]);
    const [run] = await ds.repo("handovers").all();
    expect(run).toMatchObject({ sap_system: "C48", robot_state: "waiting" });
    expect(screen.getByTestId("to-fill-result").textContent).toContain(t("toFill.robotNext"));
  });

  it("a suggested text counts only after OK, and an unticked line gives no part", async () => {
    const { ds } = renderApp(seed());
    await open();
    next();
    fireEvent.click(screen.getByLabelText(t("table.tick", { name: "Pressure Sensor" })));
    fireEvent.click(screen.getByRole("button", { name: /^Part 1: Guide Roller/ }));
    fireEvent.click(screen.getByRole("button", { name: t("common.save") }));
    await waitFor(async () => expect(await ds.repo("parts").all()).toHaveLength(1));
    const [part] = await ds.repo("parts").all();
    expect(part).toMatchObject({ desc_en: "Guide Roller", de_state: "suggested", status: "to_fill" });
    fireEvent.click(screen.getByRole("button", { name: t("common.ok") }));
    fireEvent.click(screen.getByRole("button", { name: t("common.save") }));
    await waitFor(async () => expect((await ds.repo("parts").all())[0]!.de_state).toBe("confirmed"));
  });

  it("asks before typed values are lost, by Close and by the menu", async () => {
    renderApp(seed());
    await open();
    type(cell("Use for", "Guide Roller"), "N/A");
    fireEvent.click(screen.getByRole("button", { name: t("common.close") }));
    const dlg = await dialog();
    fireEvent.click(within(dlg).getByText(t("common.cancel")));
    expect(screen.getByTestId("fill-table")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation")).getByRole("link", { name: t("nav.quotes") }));
    await dialog();
    expect(window.location.hash).toBe("#/parts");
  });

  it("opens with the lines ticked on the page of the quote", async () => {
    const { ds } = renderApp({ ...seed(), entities: { ...seed().entities } });
    await screen.findByTestId("quote-board", undefined, { timeout: 5000 });
    const lines = await ds.repo("quoteLines").all();
    window.location.hash = "#/quotes";
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(screen.queryByTestId("quote-board")).toBeNull());
    askToFill({ quoteId: lines[0]!.quote_id, lineIds: new Set([lines[1]!.id]) });
    window.location.hash = "#/parts";
    fireEvent(window, new HashChangeEvent("hashchange"));
    const table = await screen.findByTestId("fill-table", undefined, { timeout: 5000 });
    expect(within(table).getAllByRole("article")).toHaveLength(1);
    expect(table.textContent).toContain(lines[1]!.description);
  });

  it("the class list opens with what fits the description, and typing narrows it down", async () => {
    renderApp(seed());
    await open();
    next();
    const input = cell("Class", "Pressure Sensor") as HTMLInputElement;
    fireEvent.focus(input);
    const names = () =>
      within(screen.getByRole("listbox"))
        .queryAllByRole("option")
        .map((o) => o.firstChild!.textContent);
    expect(names().length).toBeGreaterThan(0);
    expect(names().length).toBeLessThan(9);
    type(input, "pressure switch");
    expect(names()).toEqual(["PRESSURE SWITCH"]);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toMatch(/^ECL_B_\d{8}$/);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("keeps the Excel way when the setting says so", async () => {
    renderApp(seed([{ key: "workflow.fillIn", value: "EXCEL" }]));
    fireEvent.click(await screen.findByRole("button", { name: t("board.pick") }, { timeout: 5000 }));
    expect(await screen.findByTestId("quote-lines-pick")).toBeTruthy();
    expect(screen.getByText(t("excel.step2"))).toBeTruthy();
    expect(screen.queryByTestId("fill-table")).toBeNull();
  });
});
