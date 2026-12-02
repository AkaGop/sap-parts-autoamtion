import type { TextKey } from "../i18n/t";

/** Every page of the app. `milestone` = when its real content arrives (docs/PLAN.md). */
export interface View {
  key: string;
  label: TextKey;
  sub: TextKey;
  icon: string;
  milestone: string;
  inMenu: boolean;
}

export const VIEWS: View[] = [
  {
    key: "dashboard",
    label: "nav.dashboard",
    sub: "page.dashboard.sub",
    icon: "gauge",
    milestone: "M6.1",
    inMenu: true,
  },
  {
    key: "quotes",
    label: "nav.quotes",
    sub: "page.quotes.sub",
    icon: "inbox",
    milestone: "M4.4",
    inMenu: true,
  },
  { key: "parts", label: "nav.parts", sub: "page.parts.sub", icon: "grid", milestone: "M3.1", inMenu: true },
  { key: "sap", label: "nav.sap", sub: "page.sap.sub", icon: "move", milestone: "M5.1", inMenu: true },
  {
    key: "master-list",
    label: "nav.masterList",
    sub: "page.masterList.sub",
    icon: "archive",
    milestone: "M5.4",
    inMenu: true,
  },
  {
    key: "reference",
    label: "nav.reference",
    sub: "page.reference.sub",
    icon: "folder",
    milestone: "M2.1",
    inMenu: true,
  },
  {
    key: "settings",
    label: "nav.settings",
    sub: "page.settings.sub",
    icon: "settings",
    milestone: "M1.1",
    inMenu: true,
  },
  { key: "help", label: "nav.help", sub: "page.help.sub", icon: "help", milestone: "M6.3", inMenu: false },
  {
    key: "checks",
    label: "page.checks.title",
    sub: "page.checks.sub",
    icon: "activity",
    milestone: "M0.1",
    inMenu: false,
  },
];

export const DEFAULT_VIEW = "dashboard";

export interface Route {
  view: View;
  /** Set when the hash named a page that does not exist. */
  unknown?: string;
  /** Second part of the hash, e.g. the Settings tab in #/settings/checks. */
  sub?: string;
}

/** "#/parts" -> parts. Empty hash -> dashboard. Unknown -> dashboard + `unknown`. */
export function parseHash(hash: string): Route {
  const [key = "", sub] = hash.replace(/^#\/?/, "").split("?")[0]!.split("/");
  const fallback = VIEWS.find((v) => v.key === DEFAULT_VIEW)!;
  if (!key) return { view: fallback };
  const view = VIEWS.find((v) => v.key === key);
  if (!view) return { view: fallback, unknown: key };
  return sub ? { view, sub: decodeURIComponent(sub) } : { view };
}

export const hrefFor = (key: string, sub?: string) =>
  sub ? `#/${key}/${encodeURIComponent(sub)}` : `#/${key}`;
