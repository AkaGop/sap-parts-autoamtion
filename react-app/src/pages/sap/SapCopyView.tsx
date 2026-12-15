/**
 * MM01 copy view (M5.1, decision 76): the part screen by screen in MM01 order, each value with a copy button and
 * "Copy all" per screen; at the bottom the SAP number MM01 gave is typed and saved. A part already created shows
 * its SAP number instead of the values to type.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useApp } from "../../app/AppContext";
import type { CopyField, CopyScreen } from "../../domain/sap-values";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { loadSapContext, partScreens, systemProblem, type SapContext } from "../../services/sap-service";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { useToast } from "../../ui/Toasts";
import { ValidationError } from "../../repositories/errors";
import { enterSapNumber } from "../../services/sap-results-service";
import { partLabel, STATUS_CHIP, statusLabel } from "../parts/part-format";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** "Label<TAB>value" per line - the values one would type, for pasting into notes or a mail. */
const screenText = (s: CopyScreen) =>
  s.fields
    .filter((f) => f.kind !== "proposed" && f.kind !== "check" && f.value)
    .map((f) => `${f.label}\t${f.value}`)
    .join("\n");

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
  const { ds, can, access } = useApp();
  const toast = useToast();
  const [matnr, setMatnr] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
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
    <a className="btn btn-sm" href={hrefFor("sap-monitor")}>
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
        <PageHead title={t("nav.sapMonitor")}>{back}</PageHead>
        <Empty icon="search" title={t("sap.partMissing")} />
      </>
    );
  const screens: CopyScreen[] = partScreens(ctx, part, new Date());
  const problem = systemProblem(part, ctx.allowedSystems);
  const copy = async (label: string, text: string) => {
    const ok = await copyText(text);
    toast(ok ? "success" : "error", ok ? t("sap.copied", { field: label }) : t("sap.copyFailed"));
  };
  const canEnter =
    (part.status === "ready_for_sap" || part.status === "in_handover") && can("sap.enter_number");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const p = await enterSapNumber(ds, part.id, matnr, {
        user: access.email || "local",
        can,
        now: new Date(),
      });
      toast("success", t("sap.enteredToast", { name: partLabel(p), matnr: p.sap_matnr ?? "" }));
      setPart(p);
      setMatnr("");
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      setSaveError(err.issues.map((i) => i.message).join(" "));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHead title={partLabel(part)} sub={t("sap.copySub", { system: part.sap_system })}>
        <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP]}`}>
          {statusLabel(part.status)}
        </span>
        {back}
        <a className="btn btn-sm" href={hrefFor("parts", id)}>
          <Icon name="edit" size={14} />
          {t("sap.openPart")}
        </a>
      </PageHead>
      {part.status === "created" ? (
        <div className="sap-done-banner" role="status" data-testid="sap-done">
          <Icon name="check" size={18} />
          <div>
            <strong>{t("sap.alreadyCreated", { matnr: part.sap_matnr ?? "" })}</strong>
            <div className="hint">
              {t("sap.createdBy", {
                date: String(part.sap_created_at ?? "").slice(0, 10),
                user: part.sap_created_by ?? "",
              })}
            </div>
          </div>
        </div>
      ) : null}
      {problem && part.status !== "created" ? (
        <p className="form-error" role="alert">
          {problem}
        </p>
      ) : null}
      {part.status === "created" ? null : (
        <>
          {part.status !== "ready_for_sap" && part.status !== "in_handover" ? (
            <p className="hint">{t("sap.notReady")}</p>
          ) : null}
          <p className="hint">{t("sap.copyHint")}</p>
          <div className="copy-screens" data-testid="copy-view">
            {screens.map((s, i) => {
              const title = `${i + 1}. ${t(`mm01.${s.id}` as TextKey)}`;
              const all = screenText(s);
              return (
                <Panel
                  key={s.id}
                  title={title}
                  icon="grid"
                  actions={
                    all ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        aria-label={t("sap.copyAllOf", { screen: title })}
                        onClick={() => void copy(title, all)}
                      >
                        <Icon name="copy" size={14} />
                        {t("sap.copyAll")}
                      </button>
                    ) : undefined
                  }
                >
                  <table className="copy-table" data-screen={s.id}>
                    <tbody>
                      {s.fields.map((f) => (
                        <FieldRow key={f.key} f={f} onCopy={(x) => void copy(x.label, x.value)} />
                      ))}
                    </tbody>
                  </table>
                </Panel>
              );
            })}
          </div>
          {canEnter ? (
            <form className="sap-number-bar" onSubmit={(e) => void save(e)} data-testid="sap-number-bar">
              <label htmlFor="sap-matnr">{t("sap.matnrBar")}</label>
              <input
                id="sap-matnr"
                inputMode="numeric"
                maxLength={18}
                value={matnr}
                aria-invalid={saveError ? true : undefined}
                aria-describedby={saveError ? "sap-matnr-error" : undefined}
                onChange={(e) => setMatnr(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={saving || !matnr.trim()}>
                {t("sap.matnrSave")}
              </button>
              {saveError ? (
                <p id="sap-matnr-error" className="form-error" role="alert">
                  {saveError}
                </p>
              ) : (
                <p className="hint">{t("sap.matnrHint")}</p>
              )}
            </form>
          ) : null}
        </>
      )}
    </>
  );
}
