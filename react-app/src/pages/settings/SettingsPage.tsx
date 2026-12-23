/** Settings: the switches of the app, the SAP profile, reference data, roles, users, audit log, errors, data. */
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { AuditTab } from "./AuditTab";
import { DataTab } from "./DataTab";
import { ErrorsTab } from "./ErrorsTab";
import { GeneralTab } from "./GeneralTab";
import { RolesTab } from "./RolesTab";
import { SapProfileEditor } from "./SapProfileEditor";
import { UsersTab } from "./UsersTab";
import { ReferencePage } from "../reference/ReferencePage";

type Tab = "general" | "sapProfile" | "reference" | "roles" | "users" | "audit" | "errors" | "data";

const TABS: TabItem<Tab>[] = [
  { key: "general", label: t("settings.general"), icon: "sliders" },
  { key: "sapProfile", label: t("profile.tab"), icon: "download" },
  { key: "reference", label: t("nav.reference"), icon: "folder" },
  { key: "roles", label: t("roles.tab"), icon: "lock" },
  { key: "users", label: t("users.tab"), icon: "user" },
  { key: "audit", label: t("audit.tab"), icon: "activity" },
  { key: "errors", label: t("errors.tab"), icon: "alert" },
  { key: "data", label: t("data.tab"), icon: "archive" },
];

export function SettingsPage({ sub, sub2 }: { sub?: string; sub2?: string }) {
  // links to the tabs of before (Workflow, Checks, Texts, Master list, Text file) open General
  const tab = TABS.find((x) => x.key === sub)?.key ?? "general";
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
          <GeneralTab />
        )}
      </div>
    </>
  );
}
