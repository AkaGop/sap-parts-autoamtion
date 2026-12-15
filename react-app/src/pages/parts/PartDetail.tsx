/**
 * One part: head with status, the part form with live checks (M3.2). M7.6: no internal id shown, "Part 3 of 9" with
 * ← / → through the parts of the quote, and Save and next in the sticky bar.
 */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { EDITABLE_STATUSES, LOCKED_STATUSES } from "../../domain/workflow";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { AttachmentsPanel, RemarksPanel } from "./PartExtras";
import { PartForm } from "./PartForm";
import { WorkflowActions, WorkflowInfo } from "./WorkflowBar";
import { partLabel, readNav, STATUS_CHIP, statusLabel } from "./part-format";

export function PartDetail({ id }: { id: string }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const [part, setPart] = useState<RecordOf<"parts"> | null | undefined>(undefined);
  const [lists, setLists] = useState<PartLists | null>(null);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // another part opened (← / →, Save and next): the old one must not stay on screen while the new one loads
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setPart(undefined);
    setAdmin(false);
  }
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
    // a part belongs to its quote: that is where its other parts are
    <a className="btn btn-sm" href={part?.quote_id ? hrefFor("quotes", part.quote_id) : hrefFor("parts")}>
      <Icon name="chevron_left" size={14} />
      {t(part?.quote_id ? "parts.backQuote" : "parts.back")}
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
  const nav = readNav();
  const at = nav.findIndex((e) => e.id === id);
  const prev = at > 0 ? nav[at - 1] : undefined;
  const next = at >= 0 ? nav[at + 1] : undefined;
  // Save and next: the next part still to fill in the same list (the list is a snapshot: checked again on click)
  const laterToFill = at >= 0 ? nav.slice(at + 1).filter((e) => e.s === "to_fill") : [];
  const go = (to: string) => (window.location.hash = hrefFor("parts", to));
  const goNextToFill = async () => {
    for (const e of laterToFill) {
      const p = await ds.repo("parts").get(e.id);
      if (p?.status === "to_fill") return go(e.id);
    }
    toast("info", t("parts.noNextToFill"));
  };
  return (
    <>
      <PageHead
        title={partLabel(part)}
        sub={t("parts.headSub", { system: part.sap_system, status: statusLabel(part.status) })}
      >
        {at >= 0 && nav.length > 1 ? (
          <span className="part-nav">
            <button
              type="button"
              className="btn-icon"
              aria-label={t("parts.prevPart")}
              title={t("parts.prevPart")}
              disabled={!prev}
              onClick={() => prev && go(prev.id)}
            >
              <Icon name="chevron_left" size={14} />
            </button>
            <span className="hint" data-testid="part-position">
              {t("parts.position", { n: at + 1, total: nav.length })}
            </span>
            <button
              type="button"
              className="btn-icon"
              aria-label={t("parts.nextPart")}
              title={t("parts.nextPart")}
              disabled={!next}
              onClick={() => next && go(next.id)}
            >
              <Icon name="chevron_right" size={14} />
            </button>
          </span>
        ) : null}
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
        toolbar={() => <WorkflowInfo part={part} />}
        actions={(form) => (
          <>
            <WorkflowActions part={part} lists={lists} form={form} onChanged={changed} />
            {editable && laterToFill.length ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={form.busy}
                onClick={() =>
                  void form
                    .save()
                    .then((ok) => (ok ? goNextToFill() : undefined))
                    .catch((e: unknown) => toast("error", errorText(e)))
                }
              >
                {t("parts.saveNext")}
                <Icon name="chevron_right" size={14} />
              </button>
            ) : null}
          </>
        )}
      />
      <div className="part-extras">
        <RemarksPanel part={part} onChanged={setPart} />
        <AttachmentsPanel part={part} />
      </div>
    </>
  );
}
