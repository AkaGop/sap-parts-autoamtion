/** Dashboard: what is open today, and the business figures (one tab each, #/dashboard/<tab>). */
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
  { key: "list", label: t("listkpi.tab"), icon: "analytics" },
  { key: "suppliers", label: t("stats.tab.suppliers"), icon: "user" },
  { key: "parts", label: t("stats.tab.parts"), icon: "chart" },
  { key: "prices", label: t("stats.tab.prices"), icon: "activity" },
  { key: "time", label: t("stats.tab.time"), icon: "hourglass" },
];

export function DashboardPage({ sub }: { sub?: string }) {
  const tab = TABS.find((x) => x.key === sub)?.key ?? "overview";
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
