/** One settings group as a form: inline validation, save bar for unsaved changes, parallel-edit check. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  SETTINGS,
  encodeProfile,
  normaliseSetting,
  validateSetting,
  type SettingDef,
  type SettingGroup,
  type SettingValue,
} from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { loadSettings, saveSetting, type SettingsSnapshot } from "../../services/settings-service";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { SettingControl } from "./SettingControl";

const GROUP_ICON: Record<SettingGroup, string> = {
  workflow: "move",
  checks: "check",
  texts: "edit",
  masterList: "archive",
  export: "download",
};

function shown(def: SettingDef, v: SettingValue) {
  if (def.kind === "bool") return v ? t("common.on") : t("common.off");
  if (def.kind === "choice") return t(`option.${String(v)}` as TextKey);
  const s = def.kind === "list" ? encodeProfile(def, v) : String(v ?? "");
  return s ? s.replace(/\\n/g, " ⏎ ") : t("common.empty");
}

export function SettingsGroup({ group }: { group: SettingGroup }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const editable = can("settings.edit");
  const defs = useMemo(() => SETTINGS.filter((s) => s.group === group), [group]);
  const [snap, setSnap] = useState<SettingsSnapshot | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    const s = await loadSettings(ds);
    setSnap(s);
    setDraft(Object.fromEntries(Object.entries(s.values).map(([k, v]) => [k, v.value])));
    setServerErrors({});
  }, [ds]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (!snap) return <p className="hint">{t("common.loading")}</p>;

  const changed = defs.filter(
    (d) =>
      JSON.stringify(normaliseSetting(d, draft[d.key] as SettingValue)) !==
      JSON.stringify(snap.values[d.key]!.value),
  );
  const errors: Record<string, string> = {};
  for (const d of defs) {
    const e = validateSetting(d, normaliseSetting(d, draft[d.key] as SettingValue)) ?? serverErrors[d.key];
    if (e) errors[d.key] = e;
  }
  const canSave = editable && changed.length > 0 && changed.every((d) => !errors[d.key]) && !busy;

  async function save() {
    if (!snap) return;
    setBusy(true);
    try {
      let current = snap;
      for (const d of changed) {
        await saveSetting(ds, d.key, draft[d.key] as SettingValue, current);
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
      } else toast("error", e instanceof Error ? e.message : String(e));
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
      <Panel title={t(`settings.group.${group}` as TextKey)} icon={GROUP_ICON[group]}>
        <p className="hint group-sub">{t(`settings.group.${group}.sub` as TextKey)}</p>
        {!editable ? <p className="notice">{t("common.readOnly")}</p> : null}
        <div className="setting-list">
          {defs.map((d) => {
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
                  {d.kind === "bool" || d.kind === "choice" || (d.kind === "list" && d.options) ? (
                    <span className="setting-label" id={`set-${d.key}-label`}>
                      {t(`setting.${d.key}.label` as TextKey)}
                    </span>
                  ) : (
                    <label className="setting-label" htmlFor={`set-${d.key}`}>
                      {t(`setting.${d.key}.label` as TextKey)}
                    </label>
                  )}
                  <span className="hint" id={helpId}>
                    {t(`setting.${d.key}.help` as TextKey)}
                  </span>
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
                    value={draft[d.key]}
                    disabled={!editable || busy}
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
                  {editable && JSON.stringify(draft[d.key]) !== JSON.stringify(d.default) ? (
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
      {editable && changed.length ? (
        <div className="save-bar" role="region" aria-label={t("common.unsaved", { count: changed.length })}>
          <span>{t("common.unsaved", { count: changed.length })}</span>
          <div className="spacer" />
          <button type="button" className="btn" disabled={busy} onClick={() => void reload()}>
            {t("common.discard")}
          </button>
          <button type="submit" className="btn-primary" disabled={!canSave}>
            {busy ? t("common.saving") : t("common.save")}
          </button>
        </div>
      ) : null}
    </form>
  );
}
