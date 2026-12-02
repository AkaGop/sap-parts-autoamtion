/** Settings: one tab per group (M1.1); SAP profile, roles, users, audit log and data follow in M1.2-M1.4. */
import { SETTING_GROUPS, type SettingGroup } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs } from "../../ui/Tabs";
import { SettingsGroup } from "./SettingsGroup";

const ICON: Record<SettingGroup, string> = {
  workflow: "move",
  checks: "check",
  texts: "edit",
  masterList: "archive",
  export: "download",
};

export function SettingsPage({ sub }: { sub?: string }) {
  const tab: SettingGroup = (SETTING_GROUPS as readonly string[]).includes(sub ?? "")
    ? (sub as SettingGroup)
    : "workflow";
  return (
    <>
      <PageHead title={t("nav.settings")} sub={t("page.settings.sub")} />
      <Tabs
        label={t("settings.tabs")}
        active={tab}
        onChange={(k) => (window.location.hash = hrefFor("settings", k))}
        items={SETTING_GROUPS.map((g) => ({
          key: g,
          label: t(`settings.group.${g}` as TextKey),
          icon: ICON[g],
        }))}
      />
      <div className="tab-body fade-in" key={tab} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <SettingsGroup group={tab} />
      </div>
    </>
  );
}
