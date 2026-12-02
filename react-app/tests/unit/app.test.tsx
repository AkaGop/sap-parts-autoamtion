// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../../src/App";
import { t } from "../../src/i18n/t";
import { VIEWS } from "../../src/shell/routes";

beforeEach(() => {
  window.location.hash = "";
  localStorage.clear();
});

describe("App shell", () => {
  it("shows brand, every menu entry and the dashboard by default", () => {
    render(<App />);
    expect(screen.getByText(t("app.name"))).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: t("nav.main") });
    for (const v of VIEWS.filter((x) => x.inMenu))
      expect(within(nav).getByRole("link", { name: t(v.label) })).toHaveAttribute("href", `#/${v.key}`);
    expect(screen.getByRole("heading", { level: 1, name: t("nav.dashboard") })).toBeInTheDocument();
  });

  it("marks the current page in the menu", () => {
    window.location.hash = "#/parts";
    render(<App />);
    expect(screen.getByRole("link", { name: t("nav.parts") })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1, name: t("nav.parts") })).toBeInTheDocument();
  });

  it("cycles the theme and remembers it", () => {
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: t("topbar.nextTheme", { name: t("theme.light") }) }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("sap.theme")).toBe("light");
  });

  it("picks a theme from the user menu", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("topbar.userMenu")) }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: t("theme.hc") }));
    expect(document.documentElement.dataset.theme).toBe("hc");
  });

  it("collapses and expands the menu", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: t("nav.collapseMenu") }));
    expect(document.documentElement.getAttribute("data-nav")).toBe("collapsed");
    fireEvent.click(screen.getByRole("button", { name: t("nav.expandMenu") }));
    expect(document.documentElement.hasAttribute("data-nav")).toBe(false);
  });

  it("shows a message for an unknown page and falls back to the dashboard", () => {
    window.location.hash = "#/nope";
    render(<App />);
    expect(screen.getByRole("alert")).toHaveTextContent("nope");
    expect(screen.getByRole("heading", { level: 1, name: t("nav.dashboard") })).toBeInTheDocument();
  });
});
