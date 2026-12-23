// @vitest-environment jsdom
/** M12.1 / M12.2: clear messages, the error log, optional lists, the version. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { t } from "../../src/i18n/t";
import { ConflictError, DamagedRecordError, ValidationError } from "../../src/repositories/errors";
import { MemoryListClient, SharePointError } from "../../src/repositories/sharepoint/list-client";
import { SCHEMA } from "../../src/domain/schema";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import { createSharePointDataService } from "../../src/services/service-factory";
import { errorText, noteError } from "../../src/ui/errors";
import { renderApp } from "../helpers/render-app";

const ctx = { now: () => new Date("2026-12-23T11:00:00Z"), user: () => "kelly@x.invalid" };
const entry = {
  at: "2026-12-23T11:00:00Z",
  by: "kelly@x.invalid",
  app_version: "dev",
  message: "x",
} as const;

describe("what a person reads", () => {
  it.each([
    [new SharePointError("reading SAP_Parts", 503, "Request failed"), t("error.busy")],
    [new SharePointError("reading SAP_Parts", 403, "Request failed"), t("error.noAccess")],
    [new SharePointError("updating SAP_Parts", 400, "Bad field X"), t("error.sharePoint")],
    [new ConflictError("parts", "SP-2026-00001", 1, null), t("common.conflict")],
    [new DamagedRecordError("parts", "SP-2026-00001", "SAP_Parts"), /SAP_Parts.*by hand/],
    [new TypeError("Cannot read properties of undefined"), t("error.fault")],
    [new ValidationError("parts", [{ field: "x", message: "Plant is required" }]), "Plant is required"],
    [new Error("The file is empty."), "The file is empty."],
  ])("%s", (e, text) => {
    expect(errorText(e)).toMatch(text instanceof RegExp ? text : new RegExp(text.replace(/[()>.]/g, "\\$&")));
    expect(errorText(e)).not.toMatch(/SP-2026|undefined|failed:/);
  });
});

describe("audit log on screen", () => {
  it("shows the newest entries and loads older ones on request", async () => {
    window.location.hash = "#/settings/audit";
    const lists = new MemoryListClient();
    const ds = createSharePointDataService(lists, ctx);
    for (let i = 0; i < 501; i++)
      await ds.log({ entity: "parts", record_id: "x", action: "update", summary: `Entry ${i}` });
    const { ds: shown } = renderApp();
    shown.repo("audit").newest = (limit, before) => ds.repo("audit").newest(limit, before);
    const search = await screen.findByLabelText(t("common.search"));
    const older = await screen.findByRole("button", { name: t("log.older") });
    fireEvent.change(search, { target: { value: "Entry 0" } });
    expect(await screen.findByText(t("audit.none"))).toBeInTheDocument();
    fireEvent.click(older);
    expect(await screen.findByText("Entry 0")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("log.older") })).toBeNull();
  });
});

describe("error log", () => {
  it("keeps an error once with page, person and version; refused input is no error; Settings shows it", async () => {
    window.location.hash = "#/settings/errors";
    const { ds } = renderApp();
    await screen.findByText(t("errors.none"));
    const e = new SharePointError("reading SAP_Parts", 500, "Internal");
    noteError(e);
    errorText(e);
    errorText(new ValidationError("parts", [{ field: "x", message: "no" }]));
    window.dispatchEvent(new ErrorEvent("error", { error: new TypeError("a.b is not a function") }));
    await waitFor(async () => expect(await ds.repo("errors").count()).toBe(2));
    const rows = await ds.repo("errors").all();
    const row = rows.find((r) => r.message === t("error.busy"))!;
    expect(row).toMatchObject({ page: "settings", app_version: "dev" });
    expect(row.by).toContain("@");
    expect(row.detail).toContain("SharePoint reading SAP_Parts failed: Internal");
    fireEvent.click(screen.getByRole("tab", { name: t("audit.tab") }));
    await waitFor(() => expect(screen.queryByText(t("errors.none"))).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: t("errors.tab") }));
    expect(await screen.findAllByTestId("error-row")).toHaveLength(2);
    await expect(ds.repo("errors").create(entry)).rejects.toThrow(/written by the app only/);
  });

  it("an error while offline waits and is written with the next one", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx);
    client.hook = () => {
      throw new SharePointError("x", 503, "gone");
    };
    await ds.keepError({ ...entry, message: "first" });
    client.hook = undefined;
    await ds.keepError({ ...entry, message: "second" });
    expect((await ds.repo("errors").all()).map((r) => r.message).sort()).toEqual(["first", "second"]);
  });
});

describe("lists that are not made yet", () => {
  it("the app starts and works without the optional lists, not without the others", async () => {
    const client = new MemoryListClient();
    client.missing = new Set([SCHEMA.errors.list, SCHEMA.machineNames.list]);
    const ds = createSharePointDataService(client, ctx);
    expect(ds.hasList("errors")).toBe(false);
    expect(await ds.repo("errors").all()).toEqual([]);
    await expect(ds.keepError(entry)).resolves.toBeUndefined();
    await expect(ds.repo("machineNames").create({ use_for: "a", manufacturer: "b" })).rejects.toThrow(
      /SAP_MachineNames is not made yet/,
    );
    await ds.repo("suppliers").create({ supplier_no: "1", name: "One" });
    const backup = await buildBackup(ds, "me");
    expect(Object.keys(backup.entities)).not.toContain("errors");
    await restoreBackup(ds, {
      ...backup,
      entities: { ...backup.entities, machineNames: [{ id: "m" }] } as never,
    });
    client.missing = new Set(["SAP_Parts"]);
    expect(() => createSharePointDataService(client, ctx)).toThrow(/SAP_Parts/);
  });
});

it("Help says which version runs", async () => {
  window.location.hash = "#/help";
  renderApp();
  expect(await screen.findByTestId("app-version")).toHaveTextContent(/App version dev · SAP script \d{4}-/);
});
