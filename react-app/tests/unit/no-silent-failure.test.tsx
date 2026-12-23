// @vitest-environment jsdom
/** M13.4: when something fails, the page says so. Before, these pages said nothing or stayed on "Loading...". */
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EntityName } from "../../src/domain/schema";
import { t } from "../../src/i18n/t";
import { SharePointError } from "../../src/repositories/sharepoint/sharepoint-error";
import type { DataService } from "../../src/services/data-service";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

const busy = () => Promise.reject(new SharePointError("reading", 503, "Request failed"));

/** The app is open, then SharePoint stops answering for one list. */
async function openThenFail(entity: EntityName, page: string) {
  window.location.hash = "#/help";
  const { ds } = renderApp();
  await screen.findByRole("heading", { level: 1 });
  const repo = ds.repo(entity) as unknown as { all: () => Promise<unknown> };
  const all = repo.all;
  const real = ds.repo.bind(ds);
  (ds as { repo: unknown }).repo = (e: EntityName) => (e === entity ? repo : real(e));
  repo.all = busy;
  window.location.hash = page;
  return () => (repo.all = all);
}

describe("a list that cannot be read", () => {
  it.each([
    ["users", "#/settings/users"],
    ["roles", "#/settings/roles"],
    ["settings", "#/settings/checks"],
    ["sapProfiles", "#/settings/sap"],
    ["suppliers", "#/settings/reference/suppliers"],
  ] as [EntityName, string][])("%s: the reason and Try again", async (entity, page) => {
    const works = await openThenFail(entity, page);
    const again = await screen.findByRole("button", { name: t("load.retry") });
    expect(screen.getByText(t("error.busy"))).toBeInTheDocument();
    works();
    fireEvent.click(again);
    await expect.poll(() => screen.queryByRole("button", { name: t("load.retry") })).toBeNull();
    expect(screen.queryByText(t("common.loading"))).toBeNull();
  });
});

describe("files of a part", () => {
  it("a file that cannot be downloaded or removed is said", async () => {
    window.location.hash = "#/help";
    const { ds } = renderApp(SMALL_SEED);
    await screen.findByRole("heading", { level: 1 });
    const p = await ds
      .repo("parts")
      .create({ status: "to_fill", plant: "0230", sap_system: "P50", de_state: "empty" } as never);
    await ds
      .repo("attachments")
      .create({ part_id: p.id, file_name: "sheet.pdf", kind: "datasheet", size: 3 } as never);
    window.location.hash = `#/parts/${p.id}`;
    fireEvent.click(await screen.findByRole("button", { name: "sheet.pdf" }));
    expect(await screen.findByText("File not found")).toBeInTheDocument();
    ds.repo("attachments").remove = busy;
    fireEvent.click(screen.getByRole("button", { name: t("att.remove", { name: "sheet.pdf" }) }));
    // jsdom does not open a <dialog>, so its buttons count as hidden there
    fireEvent.click(await screen.findByRole("button", { name: t("common.remove"), hidden: true }));
    expect(await screen.findByText(t("error.busy"))).toBeInTheDocument();
  });
});

it("an error that no page handled is shown and kept", async () => {
  window.location.hash = "#/help";
  const { ds }: { ds: DataService } = renderApp();
  await screen.findByRole("heading", { level: 1 });
  const reason = new SharePointError("reading", 503, "Request failed");
  window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
  expect(await screen.findByText(t("error.busy"))).toBeInTheDocument();
  await expect.poll(() => ds.repo("errors").count()).toBe(1);
});
