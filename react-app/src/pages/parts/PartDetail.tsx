/** One part: head with status, the part form with live checks (M3.2). */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { EDITABLE_STATUSES, LOCKED_STATUSES } from "../../domain/workflow";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { AttachmentsPanel, RemarksPanel } from "./PartExtras";
import { PartForm } from "./PartForm";
import { WorkflowBar } from "./WorkflowBar";
import { STATUS_CHIP, statusLabel } from "./part-format";

export function PartDetail({ id }: { id: string }) {
  const { ds, can } = useApp();
  const [part, setPart] = useState<RecordOf<"parts"> | null | undefined>(undefined);
  const [lists, setLists] = useState<PartLists | null>(null);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([ds.repo("parts").get(id), loadPartRules(ds)]).then(
      ([p, l]) => {
        if (!live) return;
        setPart(p);
        setLists(l);
      },
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [ds, id, reload]);

  const back = (
    <a className="btn btn-sm" href={hrefFor("parts")}>
      <Icon name="chevron_left" size={14} />
      {t("parts.back")}
    </a>
  );
  if (error)
    return (
      <>
        {back}
        <LoadFailed
          error={error}
          retry={() => {
            setError(null);
            setReload((n) => n + 1);
          }}
        />
      </>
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
  const canCorrect = LOCKED_STATUSES.has(part.status) && can("parts.admin_correct");
  const inAdmin = admin && canCorrect;
  const editable = (statusOk && can("parts.edit")) || inAdmin;
  const changed = (p: RecordOf<"parts">) => {
    setAdmin(false);
    setPart(p);
  };
  return (
    <>
      <PageHead title={part.desc_en || id} sub={`${id} · ${part.sap_system}`}>
        <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP]}`}>
          {statusLabel(part.status)}
        </span>
        {canCorrect ? (
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={inAdmin}
            onClick={() => setAdmin((a) => !a)}
          >
            <Icon name="edit" size={14} />
            {inAdmin ? t("wf.adminStop") : t("wf.adminStart")}
          </button>
        ) : null}
        {back}
      </PageHead>
      {!editable ? (
        <p className="notice notice-row">
          <Icon name="lock" size={14} />
          {statusOk ? t("parts.readOnly") : t("parts.locked", { status: statusLabel(part.status) })}
        </p>
      ) : null}
      <PartForm
        key={`${part.id}:${part.version}:${inAdmin}`}
        part={part}
        lists={lists}
        editable={editable}
        admin={inAdmin}
        onSaved={changed}
        toolbar={(s) => (
          <WorkflowBar part={part} lists={lists} dirty={s.dirty} errors={s.errors} onChanged={changed} />
        )}
      />
      <div className="part-extras">
        <RemarksPanel part={part} onChanged={setPart} />
        <AttachmentsPanel part={part} />
      </div>
    </>
  );
}
