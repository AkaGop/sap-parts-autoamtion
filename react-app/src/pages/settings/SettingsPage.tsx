/** Settings: SAP profile (M1.2) + one tab per settings group (M1.1); roles, users, audit log, data follow. */
import { SETTING_GROUPS, type SettingGroup } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { AuditTab } from "./AuditTab";
import { DataTab } from "./DataTab";
import { ErrorsTab } from "./ErrorsTab";
import { RolesTab } from "./RolesTab";
import { SapProfileEditor } from "./SapProfileEditor";
import { SettingsGroup } from "./SettingsGroup";
import { UsersTab } from "./UsersTab";
import { ReferencePage } from "../reference/ReferencePage";

type Tab = "sapProfile" | SettingGroup | "reference" | "roles" | "users" | "audit" | "errors" | "data";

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
  { key: "reference", label: t("nav.reference"), icon: "folder" },
  { key: "roles", label: t("roles.tab"), icon: "lock" },
  { key: "users", label: t("users.tab"), icon: "user" },
  { key: "audit", label: t("audit.tab"), icon: "activity" },
  { key: "errors", label: t("errors.tab"), icon: "alert" },
  { key: "data", label: t("data.tab"), icon: "archive" },
];

export function SettingsPage({ sub, sub2 }: { sub?: string; sub2?: string }) {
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
        {tab === "sapProfile" ? (
          <SapProfileEditor />
        ) : tab === "reference" ? (
          <ReferencePage sub={sub2} embedded />
        ) : tab === "roles" ? (
          <RolesTab />
        ) : tab === "users" ? (
          <UsersTab />
        ) : tab === "audit" ? (
          <AuditTab />
        ) : tab === "errors" ? (
          <ErrorsTab />
        ) : tab === "data" ? (
          <DataTab />
        ) : (
          <SettingsGroup group={tab} />
        )}
      </div>
    </>
  );
}
