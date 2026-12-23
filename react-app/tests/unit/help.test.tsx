// @vitest-environment jsdom
/** M6.3: help topics, HOW_TO_USE.md up to date, every relative link in the docs resolves, Help page. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderApp } from "../helpers/render-app";
import { buildHowToUse } from "../../src/i18n/help-doc";
import { HELP_TOPICS } from "../../src/i18n/help.en";
import { t } from "../../src/i18n/t";
import { VIEWS } from "../../src/shell/routes";

const repo = resolve(import.meta.dirname, "../../..");

describe("help topics", () => {
  it("have unique ids and link to pages that exist", () => {
    expect(new Set(HELP_TOPICS.map((h) => h.id)).size).toBe(HELP_TOPICS.length);
    for (const h of HELP_TOPICS)
      if (h.page)
        expect(
          VIEWS.map((v) => v.key),
          h.id,
        ).toContain(h.page);
  });
  it("cover every page of the menu", () => {
    for (const v of VIEWS.filter((x) => x.inMenu))
      expect(
        HELP_TOPICS.some((h) => h.page === v.key),
        v.key,
      ).toBe(true);
  });
  it("docs/HOW_TO_USE.md is up to date (run npm run docs)", () => {
    expect(readFileSync(resolve(repo, "docs/HOW_TO_USE.md"), "utf8")).toBe(buildHowToUse());
  });
});

/** The guide for agents names many files: a file that moved or is gone shows here. */
it("every file named in CLAUDE.md exists", () => {
  const text = readFileSync(resolve(repo, "CLAUDE.md"), "utf8").replace(/```[\s\S]*?```/g, "");
  const names = [
    ...text.matchAll(/`((?:react-app|src|tests|e2e|public|docs|sharepoint|samples)\/[\w./-]*)`/g),
  ];
  expect(names.length).toBeGreaterThan(40);
  const gone = names
    .map((m) => m[1]!)
    .filter((f) => !existsSync(resolve(repo, f)) && !existsSync(resolve(repo, "react-app", f)));
  expect(gone).toEqual([]);
});

describe("documentation links", () => {
  const files = [
    "README.md",
    "CLAUDE.md",
    "react-app/README.md",
    ...readdirSync(resolve(repo, "docs"))
      .filter((f) => f.endsWith(".md"))
      .map((f) => `docs/${f}`),
    ...readdirSync(resolve(repo, "sharepoint"))
      .filter((f) => f.endsWith(".md"))
      .map((f) => `sharepoint/${f}`),
  ];
  const anchors = (text: string) =>
    new Set([
      ...[...text.matchAll(/<a id="([^"]+)"/g)].map((m) => m[1]!),
      ...[...text.matchAll(/^#+ (.+)$/gm)].map((m) =>
        m[1]!
          .toLowerCase()
          .replace(/[^\w\- ]/g, "")
          .replace(/ /g, "-"),
      ),
    ]);
  it.each(files)("%s", (f) => {
    const text = readFileSync(resolve(repo, f), "utf8").replace(/```[\s\S]*?```/g, "");
    const bad: string[] = [];
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:)/.test(target!)) continue;
      const [path, hash] = target!.split("#");
      const file = path ? resolve(dirname(resolve(repo, f)), path) : resolve(repo, f);
      if (!existsSync(file)) bad.push(`${target}: missing file`);
      else if (hash && file.endsWith(".md") && !anchors(readFileSync(file, "utf8")).has(hash))
        bad.push(`${target}: missing anchor`);
    }
    expect(bad).toEqual([]);
  });
});

describe("Help page", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    window.location.hash = "#/parts";
  });
  const go = async (hash: string) =>
    act(async () => {
      window.location.hash = hash;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });

  it("the ? button opens the topic of the current page; search filters the topics", async () => {
    renderApp();
    await screen.findByRole("navigation");
    const help = screen.getByRole("link", { name: t("topbar.help") });
    expect(help).toHaveAttribute("href", "#/help/parts");
    await go("#/help/sap-monitor");
    await screen.findByRole("heading", { level: 1, name: t("nav.help") });
    const topics = screen.getByTestId("help-topics");
    expect(within(topics).getAllByRole("region")).toHaveLength(HELP_TOPICS.length);
    expect(document.getElementById("help-sap-monitor")).toHaveClass("current");
    expect(within(topics).getByRole("link", { name: "Open SAP Monitor" })).toHaveAttribute(
      "href",
      "#/sap-monitor",
    );
    fireEvent.change(screen.getByLabelText(t("help.search")), { target: { value: "amber" } });
    const titles = within(topics)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(titles).toContain("One part: fill or correct it in the app");
    expect(titles).not.toContain("Dashboard");
    fireEvent.change(screen.getByLabelText(t("help.search")), { target: { value: "zzzz" } });
    expect(screen.getByText(t("help.none", { q: "zzzz" }))).toBeInTheDocument();
  });
});
