/** Dashboard: what is open today, and what the spare part data says. One tab = one question (decision 129). */
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { OverviewTab } from "./OverviewTab";
import { StatsTab } from "./StatsTab";
import type { StatTab } from "./views";

type Tab = "overview" | StatTab;

const TABS: TabItem<Tab>[] = [
  { key: "overview", label: t("stats.tab.overview"), icon: "grid" },
  { key: "list", label: t("stats.tab.list"), icon: "analytics" },
  { key: "suppliers", label: t("stats.tab.suppliers"), icon: "user" },
  { key: "stock", label: t("stats.tab.stock"), icon: "hourglass" },
  { key: "savings", label: t("stats.tab.savings"), icon: "activity" },
  { key: "work", label: t("stats.tab.work"), icon: "chart" },
];
/** Links from before decision 129. */
const OLD: Record<string, Tab> = { parts: "list", prices: "savings", time: "work" };

export function DashboardPage({ sub }: { sub?: string }) {
  const tab = TABS.find((x) => x.key === sub)?.key ?? OLD[sub ?? ""] ?? "overview";
  return (
    <>
      <PageHead title={t("nav.dashboard")} sub={t("page.dashboard.sub")} />
      <Tabs
        label={t("stats.tabs")}
        active={tab}
        onChange={(k) => (window.location.hash = hrefFor("dashboard", k))}
        items={TABS}
      />
      {/* one key for the figures: the parts and the chosen filter stay when the tab changes */}
      <div
        className="tab-body fade-in"
        key={tab === "overview" ? tab : "stats"}
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
      >
        {tab === "overview" ? <OverviewTab /> : <StatsTab tab={tab} />}
      </div>
    </>
  );
}
