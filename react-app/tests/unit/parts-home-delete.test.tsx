// @vitest-environment jsdom
/** Parts page (2026-12-22): the steps count only the quotes in work; Delete on a quote; Settings > Data > Clean up. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../src/i18n/t";
import type { SeedFile } from "../../src/seed/seed-format";
import { renderApp, SMALL_SEED } from "../helpers/render-app";
import { newPart } from "../sample/new-part";

vi.setConfig({ testTimeout: 30_000 });
const slow = { timeout: 8000 };

const seed: SeedFile = {
  ...SMALL_SEED,
  entities: {
    ...SMALL_SEED.entities,
    quotes: [
      { file_name: "Festo F-100.pdf", supplier_name: "Festo", quote_no: "F-100", kind: "pdf", line_count: 0 },
      {
        file_name: "Old.pdf",
        supplier_name: "Old",
        quote_no: "O-1",
        kind: "pdf",
        line_count: 0,
        archived_at: "2026-12-01T10:00:00Z",
        archived_by: "x",
      },
    ],
  },
} as unknown as SeedFile;

const go = async (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

async function start() {
  window.location.hash = "#/help";
  const { ds } = renderApp(seed);
  await waitFor(async () => expect(await ds.repo("quotes").count()).toBe(2), slow);
  const [inWork, archived] = (await ds.repo("quotes").all()).sort((a, b) =>
    a.file_name.localeCompare(b.file_name),
  );
  const part = async (more: Record<string, unknown>) => {
    const p = await newPart(ds, { desc_en: "part", sap_system: "C48" });
    return ds.repo("parts").update(p.id, more as never, p.version);
  };
  await part({ quote_id: inWork!.id });
  await part({ quote_id: inWork!.id, status: "in_handover" });
  await part({ quote_id: archived!.id });
  await part({ quote_id: "Q-gone" });
  await part({ quote_id: "Q-gone", status: "in_handover" });
  return { ds, inWork: inWork! };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe("Parts page and clean up", () => {
  it("the steps count only parts of the quotes in work", async () => {
    await start();
    await go("#/parts");
    await screen.findByText(t("excel.toFill", { count: 1 }), undefined, slow);
    expect(screen.getByText(t("excel.waiting", { count: 1 }))).toBeTruthy();
  });

  it("Delete on the line of a quote asks, then the quote and its parts are gone", async () => {
    const { ds, inWork } = await start();
    await go("#/parts");
    const board = await screen.findByTestId("quote-board", undefined, slow);
    fireEvent.click(within(board).getByRole("button", { name: t("common.delete") }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    expect(dialog.textContent).toContain(t("quotes.deleteConfirmParts", { name: "Festo · F-100", count: 2 }));
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.delete"), hidden: true }));
    await screen.findByText(t("board.empty"), undefined, slow);
    expect(await ds.repo("quotes").get(inWork.id)).toBeNull();
    expect(await ds.repo("parts").count({ quote_id: inWork.id })).toBe(0);
  });

  it("Settings > Data shows the parts without a quote and deletes them", async () => {
    const { ds } = await start();
    await go("#/settings/data");
    await waitFor(
      () => expect(screen.getByTestId("clean-count").textContent).toBe(t("data.cleanCount", { count: 2 })),
      slow,
    );
    fireEvent.click(screen.getByRole("button", { name: t("data.clean") }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.click(within(dialog).getByRole("button", { name: t("data.clean"), hidden: true }));
    await waitFor(
      () => expect(screen.getByTestId("clean-count").textContent).toBe(t("data.cleanNone")),
      slow,
    );
    expect(await ds.repo("parts").count()).toBe(3);
  });
});
