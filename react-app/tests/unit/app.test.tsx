// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderApp } from "../helpers/render-app";
import { t } from "../../src/i18n/t";
import { MENU } from "../../src/shell/routes";

beforeEach(() => {
  sessionStorage.clear();
  window.location.hash = "";
  localStorage.clear();
});

describe("App shell", () => {
  it("shows brand, every menu entry and the dashboard by default", async () => {
    renderApp();
    await screen.findByRole("navigation");
    expect(screen.getByText(t("app.name"))).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: t("nav.main") });
    for (const v of MENU)
      expect(within(nav).getByRole("link", { name: t(v.label) })).toHaveAttribute("href", `#/${v.key}`);
    expect(await screen.findByRole("heading", { level: 1, name: t("nav.dashboard") })).toBeInTheDocument();
  });

  it("marks the current page in the menu", async () => {
    window.location.hash = "#/parts";
    renderApp();
    await screen.findByRole("navigation");
    expect(screen.getByRole("link", { name: t("nav.parts") })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1, name: t("nav.parts") })).toBeInTheDocument();
  });

  it("cycles the theme and remembers it", async () => {
    renderApp();
    await screen.findByRole("navigation");
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: t("topbar.nextTheme", { name: t("theme.light") }) }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("sap.theme")).toBe("light");
  });

  it("picks a theme from the user menu", async () => {
    renderApp();
    await screen.findByRole("navigation");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("topbar.userMenu")) }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: t("theme.hc") }));
    expect(document.documentElement.dataset.theme).toBe("hc");
  });

  it("collapses and expands the menu", async () => {
    renderApp();
    await screen.findByRole("navigation");
    fireEvent.click(screen.getByRole("button", { name: t("nav.collapseMenu") }));
    expect(document.documentElement.getAttribute("data-nav")).toBe("collapsed");
    fireEvent.click(screen.getByRole("button", { name: t("nav.expandMenu") }));
    expect(document.documentElement.hasAttribute("data-nav")).toBe(false);
  });

  it("shows a message for an unknown page and falls back to the dashboard", async () => {
    window.location.hash = "#/nope";
    renderApp();
    await screen.findByRole("navigation");
    expect(screen.getByRole("alert")).toHaveTextContent("nope");
    expect(screen.getByRole("heading", { level: 1, name: t("nav.dashboard") })).toBeInTheDocument();
  });

  it("loads the test data on first start and shows the signed-in user's roles", async () => {
    const { ds } = renderApp();
    await screen.findByRole("navigation");
    expect(await ds.repo("classes").count()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("topbar.userMenu")) }));
    expect(screen.getByTestId("user-roles")).toHaveTextContent("Roles: Admin");
  });

  it("acts as another test user, and audit entries name that user", async () => {
    sessionStorage.setItem("sap.actAs", "requester@example.invalid");
    const { ds, actor } = renderApp();
    await screen.findByRole("navigation");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("topbar.userMenu")) }));
    expect(screen.getByTestId("user-roles")).toHaveTextContent("Roles: Requester");
    expect(actor()).toBe("requester@example.invalid");
    await ds.repo("quotes").create({ file_name: "Offer.pdf", kind: "pdf" });
    const log = await ds.repo("audit").all({ action: "create", entity: "quotes" });
    expect(log[0]?.by).toBe("requester@example.invalid");
    // and has only the rights of that user, whatever a page does
    await expect(
      ds.repo("classes").create({ class_name: "ECL_B_2", keyword: "PUMP", active: true }),
    ).rejects.toThrow(/do not have the right/);
  });

  it("Start fresh: only after typing the words, with a backup; the reference data stays", async () => {
    window.location.hash = "#/settings/data";
    const { ds } = renderApp();
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await ds.repo("parts").create({
      status: "to_fill",
      desc_en: "Pump",
      plant: "0230",
      sap_system: "C48",
      de_state: "empty",
    } as never);
    fireEvent.click(await screen.findByRole("button", { name: t("fresh.start") }));
    const go = screen.getByRole("button", { name: t("fresh.go") });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText(t("fresh.type", { words: "START FRESH" })), {
      target: { value: "START FRESH" },
    });
    fireEvent.click(go);
    await waitFor(async () => expect(await ds.repo("parts").count()).toBe(0));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(await ds.repo("classes").count()).toBe(1);
  });
});
