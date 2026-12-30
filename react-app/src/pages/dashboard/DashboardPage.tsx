/**
 * Dashboard: a view for management (once a month: risk and money) and one for the team (every week: what to do).
 * One tab = one question, a figure is on one tab only (decisions 129 and 130).
 */
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { Tabs } from "../../ui/Tabs";
import { StatsTab } from "./StatsTab";
import { TodayTab } from "./TodayTab";
import type { StatTab } from "./view-types";

type Tab = "today" | StatTab;
type For = "management" | "team";

const TABS: { key: Tab; icon: string; for: For }[] = [
  { key: "summary", icon: "gauge", for: "management" },
  { key: "money", icon: "analytics", for: "management" },
  { key: "suppliers", icon: "user", for: "management" },
  { key: "today", icon: "grid", for: "team" },
  { key: "risks", icon: "hourglass", for: "team" },
  { key: "missing", icon: "alert", for: "team" },
  { key: "work", icon: "chart", for: "team" },
];
/** Links from before decisions 129 and 130. */
const OLD: Record<string, Tab> = {
  overview: "today",
  parts: "money",
  list: "money",
  prices: "money",
  savings: "money",
  stock: "risks",
  time: "work",
};

const open = (tab: Tab) => (window.location.hash = hrefFor("dashboard", tab));

export function DashboardPage({ sub }: { sub?: string }) {
  const tab = TABS.find((x) => x.key === (OLD[sub ?? ""] ?? sub)) ?? TABS.find((x) => x.key === "today")!;
  const tabs = TABS.filter((x) => x.for === tab.for);
  return (
    <>
      <PageHead title={t("nav.dashboard")} sub={t(`page.dashboard.${tab.for}`)}>
        <SegFilter<For>
          name="dash-for"
          label={t("stats.for")}
          value={tab.for}
          options={(["management", "team"] as const).map((x) => ({ value: x, label: t(`stats.for.${x}`) }))}
          onChange={(x) => open(TABS.find((y) => y.for === x)!.key)}
        />
      </PageHead>
      <Tabs
        label={t("stats.tabs")}
        active={tab.key}
        onChange={open}
        items={tabs.map(({ key, icon }) => ({ key, icon, label: t(`stats.tab.${key}`) }))}
      />
      {/* one key for the figures: the parts and the chosen filter stay when the tab changes */}
      <div
        className="tab-body fade-in"
        key={tab.key === "today" ? tab.key : "stats"}
        role="tabpanel"
        aria-labelledby={`tab-${tab.key}`}
      >
        {tab.key === "today" ? <TodayTab /> : <StatsTab tab={tab.key} />}
      </div>
    </>
  );
}
