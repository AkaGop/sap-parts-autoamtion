import { t } from "../i18n/t";
import type { View } from "../shell/routes";
import { Empty, PageHead } from "../ui/kit";

export function Placeholder({ view }: { view: View }) {
  return (
    <>
      <PageHead title={t(view.label)} sub={t(view.sub)} />
      <div className="panel">
        <div className="panel-body">
          <Empty
            icon={view.icon}
            title={t("page.comingIn", { milestone: view.milestone })}
            text={t("page.comingText")}
          />
        </div>
      </div>
    </>
  );
}
