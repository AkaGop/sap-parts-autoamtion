/** The settings of the app as a form: inline validation, save bar for unsaved changes, parallel-edit check. */
import { useCallback, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  SETTINGS,
  validateSetting,
  type SettingDef,
  type SettingValue,
} from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { hrefFor } from "../../shell/routes";
import { loadSettings, saveSetting, type SettingsSnapshot } from "../../services/settings-service";
import { Panel } from "../../ui/kit";
import { SaveBar } from "../../ui/SaveBar";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useFirstLoad } from "../../ui/useLoad";
import { SettingControl } from "./SettingControl";

function shown(def: SettingDef, v: SettingValue) {
  if (def.kind === "bool") return v ? t("common.on") : t("common.off");
  const list = def.kind === "list" ? (v as string[]) : [String(v)];
  return list.map((x) => t(`option.${x}` as TextKey)).join(", ") || t("common.empty");
}

export function GeneralTab() {
  const { ds, can } = useApp();
  const toast = useToast();
  const editable = can("settings.edit");
  const [snap, setSnap] = useState<SettingsSnapshot | null>(null);
  const [draft, setDraft] = useState<Record<string, SettingValue>>({});
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    const s = await loadSettings(ds);
    setSnap(s);
    setDraft(Object.fromEntries(Object.entries(s.values).map(([k, v]) => [k, v.value])));
    setServerErrors({});
  }, [ds]);
  const { loadError, again } = useFirstLoad(reload);

  if (loadError) return <LoadFailed error={loadError} retry={again} />;
  if (!snap) return <p className="hint">{t("common.loading")}</p>;

  const valueOf = (d: SettingDef) => draft[d.key] ?? d.default;
  const changed = SETTINGS.filter(
    (d) => JSON.stringify(valueOf(d)) !== JSON.stringify(snap.values[d.key]!.value),
  );
  const errors: Record<string, string> = {};
  for (const d of SETTINGS) {
    const e = validateSetting(d, valueOf(d)) ?? serverErrors[d.key];
    if (e) errors[d.key] = e;
  }
  const canSave = editable && changed.length > 0 && changed.every((d) => !errors[d.key]) && !busy;

  async function save() {
    if (!snap) return;
    setBusy(true);
    try {
      let current = snap;
      for (const d of changed) {
        await saveSetting(ds, d.key, valueOf(d), current);
        current = await loadSettings(ds); // profile settings share one record: take its new version
      }
      toast("success", t("settings.saved", { count: changed.length }));
      await reload();
    } catch (e) {
      if (e instanceof ConflictError) {
        toast("warning", t("common.conflict"));
        await reload();
      } else if (e instanceof ValidationError) {
        setServerErrors(Object.fromEntries(e.issues.map((i) => [i.field, i.message])));
      } else toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <Panel title={t("settings.general")} icon="sliders">
        <p className="hint group-sub">{t("settings.general.sub")}</p>
        {!editable ? <p className="notice">{t("common.readOnly")}</p> : null}
        <div className="setting-list">
          {SETTINGS.map((d) => {
            const state = snap.values[d.key]!;
            const err = errors[d.key];
            const helpId = `set-${d.key}-help`;
            const isChanged = changed.includes(d);
            return (
              <div
                key={d.key}
                className={`setting-row${err ? " invalid" : ""}${isChanged ? " changed" : ""}`}
                data-setting={d.key}
              >
                <div className="setting-text">
                  <span className="setting-label" id={`set-${d.key}-label`}>
                    {t(`setting.${d.key}.label` as TextKey)}
                  </span>
                  <span className="hint" id={helpId}>
                    {t(`setting.${d.key}.help` as TextKey)}
                  </span>
                  {d.key === "workflow.robot" && !ds.flows ? (
                    <span className="warn-text">{t("setting.workflow.robot.noFlow")}</span>
                  ) : null}
                  {d.key === "checks.supplierStrict" ? (
                    <a href={`${hrefFor("settings", "reference")}/suppliers`}>{t("settings.toSuppliers")}</a>
                  ) : null}
                  <span className="setting-meta">
                    <span>{t("common.default", { value: shown(d, d.default) })}</span>
                    {d.profileKey ? (
                      <span className="chip neutral" title={t("settings.inProfileHelp")}>
                        {t("settings.inProfile", { key: d.profileKey })}
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="setting-input">
                  <SettingControl
                    def={d}
                    value={valueOf(d)}
                    disabled={!editable || busy || (d.key === "workflow.robot" && !ds.flows)}
                    describedBy={helpId}
                    onChange={(v) => {
                      setDraft((x) => ({ ...x, [d.key]: v }));
                      setServerErrors((x) => ({ ...x, [d.key]: "" }));
                    }}
                  />
                  {err ? (
                    <span className="error" role="alert">
                      {err}
                    </span>
                  ) : state.invalid ? (
                    <span className="warn-text">{t("settings.invalidStored")}</span>
                  ) : null}
                  {editable && JSON.stringify(valueOf(d)) !== JSON.stringify(d.default) ? (
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => setDraft((x) => ({ ...x, [d.key]: d.default }))}
                    >
                      {t("common.reset")}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
      {editable ? <SaveBar count={changed.length} busy={busy} canSave={canSave} onDiscard={again} /> : null}
    </form>
  );
}
