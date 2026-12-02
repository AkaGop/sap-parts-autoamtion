/** MM01 copy view (M5.1): the part screen by screen in MM01 order, each value with a copy button. */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { EnterNumberDialog } from "./ResultDialogs";
import type { CopyField, CopyScreen } from "../../domain/sap-values";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { loadSapContext, partScreens, systemProblem, type SapContext } from "../../services/sap-service";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { useToast } from "../../ui/Toasts";
import { STATUS_CHIP, statusLabel } from "../parts/part-format";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function FieldRow({ f, onCopy }: { f: CopyField; onCopy: (f: CopyField) => void }) {
  const empty = f.kind === "proposed" || (f.kind !== "check" && !f.value);
  return (
    <tr data-key={f.key}>
      <th scope="row">
        <div>{f.label}</div>
        {f.tech ? <div className="hint mono">{f.tech}</div> : null}
      </th>
      <td className={f.kind === "multiline" ? "copy-value pre" : "copy-value"}>
        {f.kind === "check" ? (
          <span className={`chip ${f.value ? "ok" : "neutral"}`}>
            {f.value ? t("sap.checked") : t("sap.unchecked")}
          </span>
        ) : f.kind === "proposed" ? (
          <span className="hint">{t("sap.proposed")}</span>
        ) : f.value ? (
          f.value
        ) : (
          <span className="hint">{t("sap.leaveEmpty")}</span>
        )}
      </td>
      <td className="copy-btn">
        {!empty && f.kind !== "check" ? (
          <button
            type="button"
            className="btn-icon"
            aria-label={t("sap.copyField", { field: f.label })}
            onClick={() => onCopy(f)}
          >
            <Icon name="copy" size={14} />
          </button>
        ) : null}
      </td>
    </tr>
  );
}

export function SapCopyView({ id }: { id: string }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const [entering, setEntering] = useState(false);
  const [part, setPart] = useState<RecordOf<"parts"> | null | undefined>(undefined);
  const [ctx, setCtx] = useState<SapContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([ds.repo("parts").get(id), loadSapContext(ds)]).then(
      ([p, c]) => {
        if (!live) return;
        setPart(p);
        setCtx(c);
      },
      (e: unknown) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [ds, id, reload]);

  const back = (
    <a className="btn btn-sm" href={hrefFor("sap")}>
      <Icon name="chevron_left" size={14} />
      {t("sap.back")}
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
  if (part === undefined || !ctx) return <p className="hint">{t("common.loading")}</p>;
  if (part === null)
    return (
      <>
        <PageHead title={t("nav.sap")}>{back}</PageHead>
        <Empty icon="search" title={t("parts.notFound", { id })} />
      </>
    );
  const screens: CopyScreen[] = partScreens(ctx, part, new Date());
  const problem = systemProblem(part, ctx.allowedSystems);
  const copy = async (label: string, text: string) => {
    const ok = await copyText(text);
    toast(ok ? "success" : "error", ok ? t("sap.copied", { field: label }) : t("sap.copyFailed"));
  };

  return (
    <>
      <PageHead title={part.desc_en || id} sub={t("sap.copySub", { id, system: part.sap_system })}>
        <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP]}`}>
          {statusLabel(part.status)}
        </span>
        {back}
        <a className="btn btn-sm" href={hrefFor("parts", id)}>
          <Icon name="edit" size={14} />
          {t("sap.openPart")}
        </a>
        {(part.status === "ready_for_sap" || part.status === "in_handover") && can("sap.enter_number") ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setEntering(true)}>
            {t("sap.enterNumber")}
          </button>
        ) : null}
      </PageHead>
      {entering ? (
        <EnterNumberDialog
          part={part}
          onClose={() => setEntering(false)}
          onDone={(p) => {
            toast("success", t("sap.enteredToast", { id: p.id, matnr: p.sap_matnr ?? "" }));
            setPart(p);
          }}
        />
      ) : null}
      {problem ? (
        <p className="form-error" role="alert">
          {problem}
        </p>
      ) : null}
      {part.status !== "ready_for_sap" ? <p className="hint">{t("sap.notReady")}</p> : null}
      <p className="hint">{t("sap.copyHint")}</p>
      <div className="copy-screens" data-testid="copy-view">
        {screens.map((s, i) => (
          <Panel key={s.id} title={`${i + 1}. ${t(`mm01.${s.id}` as TextKey)}`} icon="grid">
            <table className="copy-table" data-screen={s.id}>
              <tbody>
                {s.fields.map((f) => (
                  <FieldRow key={f.key} f={f} onCopy={(x) => void copy(x.label, x.value)} />
                ))}
              </tbody>
            </table>
          </Panel>
        ))}
      </div>
    </>
  );
}
