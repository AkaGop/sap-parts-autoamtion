/** Reference data (Phase 2): one tab per list in reference-config.ts; generic table, edit dialog, delete. */
import { REF_TABLES, type RefEntity } from "../../domain/reference-config";
import { SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { RefTab } from "./RefTab";

const TABS: TabItem<RefEntity>[] = REF_TABLES.map((r) => ({
  key: r.entity,
  label: SCHEMA[r.entity].label,
  icon: r.icon,
}));

export function ReferencePage({ sub }: { sub?: string }) {
  const tab = TABS.find((x) => x.key === sub)?.key ?? "classes";
  return (
    <>
      <PageHead title={t("nav.reference")} sub={t("page.reference.sub")} />
      <Tabs
        label={t("ref.tabs")}
        active={tab}
        onChange={(k) => (window.location.hash = hrefFor("reference", k))}
        items={TABS}
      />
      <div className="tab-body fade-in" key={tab} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <RefTab entity={tab} />
      </div>
    </>
  );
}
