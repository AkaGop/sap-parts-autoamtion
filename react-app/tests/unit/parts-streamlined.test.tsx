// @vitest-environment jsdom
/** M7.6: tabs, My parts, preview next to the list, no internal id on the screen. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { t } from "../../src/i18n/t";
import { DEMO_PARTS } from "../../src/seed/demo-parts";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.location.hash = "#/parts";
});

const seed = { ...SMALL_SEED, entities: { ...SMALL_SEED.entities, parts: DEMO_PARTS as never } };

describe("Parts list (M7.6)", () => {
  it("opens on To fill with the merged tabs; Ready for check only with parts waiting there", async () => {
    renderApp(seed);
    const tabs = await screen.findByRole("tablist", { name: t("parts.tabs") });
    const names = within(tabs)
      .getAllByRole("tab")
      .map((b) => b.textContent);
    expect(names).toEqual(["To fill (5)", "Ready for check (3)", "With SAP (4)", "Created (3)", "All (15)"]);
    expect(within(tabs).getByRole("tab", { name: "To fill (5)" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows no internal id; a row click opens the preview with the next step and Edit", async () => {
    renderApp(seed);
    const table = await screen.findByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
    expect(document.querySelector(".parts-grid")!.textContent).not.toMatch(/SP-\d{4}-\d{5}/);
    const first = within(table).getAllByRole("row")[1]!;
    fireEvent.click(first);
    const preview = await screen.findByTestId("part-preview");
    expect(within(preview).getByTestId("preview-step").textContent).toMatch(
      /field\(s\) missing|mistake\(s\)|Ready - submit/,
    );
    expect(within(preview).getByRole("button", { name: t("parts.edit") })).toBeInTheDocument();
    // the internal id only in the small footer of the preview
    expect(within(preview).getByText(/^Internal ID SP-/)).toBeInTheDocument();
    fireEvent.keyDown(preview, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("part-preview")).toBeNull());
  });

  it("Filters shows how many are active; My parts can be chosen", async () => {
    renderApp(seed);
    await screen.findByTestId("parts-count");
    fireEvent.click(screen.getByRole("tab", { name: /^All/ }));
    fireEvent.click(screen.getByText(t("parts.filters")));
    fireEvent.click(screen.getByLabelText(t("parts.showCancelled")));
    expect(screen.getByText(t("parts.filtersCount", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "All (16)" })).toBeInTheDocument();
    // the seed is loaded by the signed-in user, so every part is "mine" here; isMine itself is unit-tested
    fireEvent.click(screen.getByLabelText(t("parts.myParts")));
    expect(screen.getByLabelText(t("parts.myParts"))).toBeChecked();
    await waitFor(() => expect(screen.getByTestId("parts-count").textContent).toMatch(/^16 of 16/));
  });

  it("the form head names the part by its description, never by the internal id", async () => {
    renderApp(seed);
    const table = await screen.findByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
    const edit = within(table).getAllByRole("link", { name: /^Edit / })[0]!;
    window.location.hash = edit.getAttribute("href")!;
    const head = await waitFor(() => {
      const h = document.querySelector(".page-head");
      expect(h?.textContent).toMatch(/P\d{2}/);
      return h!;
    });
    expect(head.textContent).not.toMatch(/SP-\d{4}/);
    expect(await screen.findByTestId("part-position")).toHaveTextContent(/Part 1 of 5/);
  });

  it("a stored query on a tab that is not shown falls back to To fill (tab and rows agree)", async () => {
    localStorage.setItem(
      "sap.parts.query.local.admin@example.invalid",
      JSON.stringify({ status: "ready_for_check" }),
    );
    const noneWaiting = DEMO_PARTS.filter((p) => p.status !== "ready_for_check");
    renderApp({ ...SMALL_SEED, entities: { ...SMALL_SEED.entities, parts: noneWaiting as never } });
    const tabs = await screen.findByRole("tablist", { name: t("parts.tabs") });
    await waitFor(() =>
      expect(within(tabs).getByRole("tab", { name: "To fill (5)" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(within(tabs).queryByRole("tab", { name: /Ready for check/ })).toBeNull();
    await waitFor(() => expect(screen.getByTestId("parts-count").textContent).toMatch(/^5 of 13/));
  });
});
