/** Settings: SAP profile (M1.2) + one tab per settings group (M1.1); roles, users, audit log, data follow. */
import { SETTING_GROUPS, type SettingGroup } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { SapProfileEditor } from "./SapProfileEditor";
import { SettingsGroup } from "./SettingsGroup";

type Tab = "sapProfile" | SettingGroup;

const GROUP_ICON: Record<SettingGroup, string> = {
  workflow: "move",
  checks: "check",
  texts: "edit",
  masterList: "archive",
  export: "download",
};

const TABS: TabItem<Tab>[] = [
  { key: "sapProfile", label: t("profile.tab"), icon: "sliders" },
  ...SETTING_GROUPS.map((g) => ({ key: g, label: t(`settings.group.${g}` as TextKey), icon: GROUP_ICON[g] })),
];

export function SettingsPage({ sub }: { sub?: string }) {
  const tab = TABS.find((x) => x.key === sub)?.key ?? "sapProfile";
  return (
    <>
      <PageHead title={t("nav.settings")} sub={t("page.settings.sub")} />
      <Tabs
        label={t("settings.tabs")}
        active={tab}
        onChange={(k) => (window.location.hash = hrefFor("settings", k))}
        items={TABS}
      />
      <div className="tab-body fade-in" key={tab} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "sapProfile" ? <SapProfileEditor /> : <SettingsGroup group={tab} />}
      </div>
    </>
  );
}
