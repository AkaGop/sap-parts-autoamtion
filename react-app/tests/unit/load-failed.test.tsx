// @vitest-environment jsdom
/** M6.2: a page whose data cannot be loaded shows why, with Try again (no endless "Loading..."). */
import { act, fireEvent, screen } from "@testing-library/react";
import { renderApp } from "../helpers/render-app";
import { t } from "../../src/i18n/t";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.location.hash = "#/settings";
});

/** Make ds.repo(entity).all() fail until `fixed` is set. */
function breakRepo(ds: ReturnType<typeof renderApp>["ds"], entity: string) {
  const state = { fixed: false };
  const repo = ds.repo.bind(ds);
  (ds as { repo: unknown }).repo = (name: string) => {
    const r = repo(name as never);
    if (name !== entity || state.fixed) return r;
    return { ...r, all: () => Promise.reject(new Error("SharePoint did not answer (503)")) };
  };
  return state;
}

const go = async (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

describe.each([
  ["#/dashboard", "parts", "nav.dashboard"],
  ["#/parts", "parts", "nav.parts"],
  ["#/master-list", "masterList", "nav.masterList"],
  ["#/sap-monitor", "parts", "nav.sapMonitor"],
  ["#/quotes", "quotes", "nav.quotes"],
] as const)("%s", (hash, entity, title) => {
  it("shows the reason and loads again with Try again", async () => {
    const { ds } = renderApp();
    await screen.findByRole("navigation");
    const state = breakRepo(ds, entity);
    await go(hash);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(t("load.failed"));
    expect(alert).toHaveTextContent("SharePoint did not answer (503)");
    expect(screen.getByRole("heading", { level: 1, name: t(title) })).toBeInTheDocument();
    state.fixed = true;
    fireEvent.click(screen.getByRole("button", { name: t("load.retry") }));
    await screen.findByRole("heading", { level: 1, name: t(title) });
    await vi.waitFor(() => expect(screen.queryByText(t("load.failed"))).toBeNull());
  });
});
