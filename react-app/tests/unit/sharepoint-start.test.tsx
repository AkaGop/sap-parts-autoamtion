// @vitest-environment jsdom
/** M7.4: the app on (in-memory) SharePoint lists - first start on an empty site, start data, list not connected. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App } from "../../src/App";
import { AppRoot, type Actor } from "../../src/app/AppRoot";
import { t } from "../../src/i18n/t";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import type { SeedFile } from "../../src/seed/seed-format";
import { createSharePointDataService } from "../../src/services/service-factory";
import { StartDataPanel } from "../../src/pages/settings/StartDataPanel";

const seed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../public/seed/seed.json"), "utf8"),
) as SeedFile;
const config = { backend: "sharepoint", devUserName: "-", devUserEmail: "-" } as const;
const kelly = { name: "Kelly Admin", email: "kelly@ats.net", source: "power-apps" as const };

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.location.hash = "#/settings/data";
});

function renderOnSharePoint(client = new MemoryListClient()) {
  let actor: Actor = { email: kelly.email, can: () => false };
  const ds = createSharePointDataService(client, {
    now: () => new Date(),
    user: () => actor.email,
    can: (p) => actor.can(p),
  });
  render(
    <AppRoot config={config} ds={ds} setActor={(e) => (actor = e)} signIn={async () => kelly}>
      <App />
    </AppRoot>,
  );
  return { client, ds };
}

describe("first start on an empty SharePoint site", () => {
  it("the menu says SharePoint lists, Settings -> Data offers the start data", async () => {
    renderOnSharePoint();
    expect(await screen.findByText(t("nav.dataSharePoint"))).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: t("data.startTitle") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("data.startLoad") })).toBeInTheDocument();
  });

  it("without a SAP profile, its page leads to the start data", async () => {
    renderOnSharePoint();
    await screen.findByText(t("nav.dataSharePoint"));
    window.location.hash = "#/settings/sapProfile";
    expect(await screen.findByText(t("profile.noProfile"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: t("profile.openData") }));
    expect(await screen.findByRole("heading", { name: t("data.startTitle") })).toBeInTheDocument();
  });

  it("loads the start data from the panel", async () => {
    const { ds } = renderOnSharePoint();
    await screen.findByRole("heading", { name: t("data.startTitle") });
    // a second panel with the seed injected, inside the same app context
    const { AppContext } = await import("../../src/app/AppContext");
    const { ToastProvider } = await import("../../src/ui/Toasts");
    const { ConfirmProvider } = await import("../../src/ui/Confirm");
    const state = { ds, can: () => true, access: { ...kelly }, refreshAccess: async () => {} };
    render(
      <AppContext.Provider value={state as never}>
        <ToastProvider>
          <ConfirmProvider>
            <div data-testid="injected">
              <StartDataPanel loadSeed={async () => structuredClone(seed)} />
            </div>
          </ConfirmProvider>
        </ToastProvider>
      </AppContext.Provider>,
    );
    const btn = screen.getByTestId("injected").querySelector("button.btn-primary") as HTMLButtonElement;
    await waitFor(() => expect(btn).toBeEnabled());
    fireEvent.click(btn);
    const dlg = await screen.findByRole("dialog", { hidden: true });
    fireEvent.click(within(dlg).getByRole("button", { name: t("data.startShort"), hidden: true }));
    await screen.findByText(/Start data loaded/, undefined, { timeout: 20_000 });
    expect((await ds.repo("users").all()).map((u) => u.email)).toEqual(["kelly@ats.net"]);
    expect(await ds.repo("suppliers").count()).toBe(3552);
    await waitFor(() => expect(btn).toBeDisabled());
    expect(screen.getByTestId("injected")).toHaveTextContent(t("data.startComplete"));
  }, 30_000);

  it("a list that is not connected stops the start with its name (not a blank page)", async () => {
    const client = new MemoryListClient();
    client.ensureLists = () => {
      throw new Error(`These SharePoint lists are not connected to the app yet: SAP_Parts.`);
    };
    let err = "";
    try {
      createSharePointDataService(client, { now: () => new Date(), user: () => "x" });
    } catch (e) {
      err = (e as Error).message;
    }
    const ds = createSharePointDataService(new MemoryListClient(), {
      now: () => new Date(),
      user: () => "x",
    });
    render(
      <AppRoot config={config} ds={ds} startError={err} setActor={() => {}} signIn={async () => kelly}>
        <App />
      </AppRoot>,
    );
    expect(await screen.findByRole("heading", { name: t("start.failed") })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("not connected to the app yet: SAP_Parts");
  });
});
