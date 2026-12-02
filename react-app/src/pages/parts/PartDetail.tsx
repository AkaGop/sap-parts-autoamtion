/** One part: head with status, the part form with live checks (M3.2). */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { EDITABLE_STATUSES } from "../../domain/part-form";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";
import { PartForm } from "./PartForm";
import { STATUS_CHIP, statusLabel } from "./part-format";

export function PartDetail({ id }: { id: string }) {
  const { ds, can } = useApp();
  const [part, setPart] = useState<RecordOf<"parts"> | null | undefined>(undefined);
  const [lists, setLists] = useState<PartLists | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([ds.repo("parts").get(id), loadPartRules(ds)]).then(([p, l]) => {
      if (!live) return;
      setPart(p);
      setLists(l);
    });
    return () => {
      live = false;
    };
  }, [ds, id]);

  const back = (
    <a className="btn btn-sm" href={hrefFor("parts")}>
      <Icon name="chevron_left" size={14} />
      {t("parts.back")}
    </a>
  );
  if (part === undefined || !lists) return <p className="hint">{t("common.loading")}</p>;
  if (part === null)
    return (
      <>
        <PageHead title={t("nav.parts")}>{back}</PageHead>
        <Empty icon="search" title={t("parts.notFound", { id })} />
      </>
    );
  const statusOk = EDITABLE_STATUSES.has(part.status);
  const editable = statusOk && can("parts.edit");
  return (
    <>
      <PageHead title={part.desc_en || id} sub={`${id} · ${part.sap_system}`}>
        <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP]}`}>
          {statusLabel(part.status)}
        </span>
        {back}
      </PageHead>
      {!editable ? (
        <p className="notice">
          <Icon name="lock" size={14} />
          {statusOk ? t("common.readOnly") : t("parts.locked", { status: statusLabel(part.status) })}
        </p>
      ) : null}
      <PartForm
        key={`${part.id}:${part.version}`}
        part={part}
        lists={lists}
        editable={editable}
        onSaved={setPart}
      />
    </>
  );
}
