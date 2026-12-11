/** Reference data (Phase 2): one tab per list in reference-config.ts; generic table, edit dialog, delete. */
import { REF_TABLES, type RefEntity } from "../../domain/reference-config";
import { SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import { referenceHref } from "../../shell/routes";
import { PageHead } from "../../ui/kit";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { RefTab } from "./RefTab";

const TABS: TabItem<RefEntity>[] = REF_TABLES.map((r) => ({
  key: r.entity,
  label: SCHEMA[r.entity].label,
  icon: r.icon,
}));

/** Since M9.2 a tab of Settings (`embedded`: no page head of its own). */
export function ReferencePage({ sub, embedded }: { sub?: string; embedded?: boolean }) {
  const tab = TABS.find((x) => x.key === sub)?.key ?? "classes";
  return (
    <>
      {embedded ? null : <PageHead title={t("nav.reference")} sub={t("page.reference.sub")} />}
      <Tabs
        label={t("ref.tabs")}
        active={tab}
        onChange={(k) => (window.location.hash = referenceHref(k))}
        items={TABS}
      />
      <div className="tab-body fade-in" key={tab} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {embedded ? <p className="hint">{t("page.reference.sub")}</p> : null}
        <RefTab entity={tab} />
      </div>
    </>
  );
}
