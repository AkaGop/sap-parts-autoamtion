/** SAP profile editor (M1.2): the Defaults values in MM01 order, with "check!" notes and SAP field rules. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  PROFILE_SECTIONS,
  REQUIRED_PROFILE_KEYS,
  needsCheck,
  normaliseProfileValue,
  profileRule,
  unknownKeys,
  validateProfileValue,
  type ProfileValues,
} from "../../domain/sap-profile";
import { PROFILE_KEYS_IN_SETTINGS } from "../../domain/settings-registry";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { loadProfile, saveProfile, type ProfileChange } from "../../services/sap-profile-service";
import { Empty, Panel } from "../../ui/kit";
import { SaveBar } from "../../ui/SaveBar";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useFirstLoad } from "../../ui/useLoad";

type Draft = Record<string, { value: string; note: string }>;

function toDraft(values: ProfileValues, keys: string[]): Draft {
  return Object.fromEntries(
    keys.map((k) => [k, { value: values[k]?.value ?? "", note: values[k]?.note ?? "" }]),
  );
}

export function SapProfileEditor() {
  const { ds, can } = useApp();
  const toast = useToast();
  const editable = can("settings.edit");
  const [profile, setProfile] = useState<RecordOf<"sapProfiles"> | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>({});
  const [search, setSearch] = useState("");
  const [onlyCheck, setOnlyCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const values = useMemo(() => (profile?.values ?? {}) as ProfileValues, [profile]);
  const sections = useMemo(() => {
    const other = unknownKeys(values);
    return [...PROFILE_SECTIONS, ...(other.length ? [{ id: "other", keys: other }] : [])];
  }, [values]);
  const allKeys = useMemo(() => sections.flatMap((s) => s.keys), [sections]);

  const reload = useCallback(async () => {
    const p = await loadProfile(ds);
    setProfile(p);
    setServerErrors({});
  }, [ds]);
  const { loadError, again } = useFirstLoad(reload);
  useEffect(() => setDraft(toDraft(values, allKeys)), [values, allKeys]);

  if (loadError) return <LoadFailed error={loadError} retry={again} />;
  if (profile === undefined) return <p className="hint">{t("common.loading")}</p>;
  if (profile === null)
    return (
      <div className="panel">
        <div className="panel-body">
          <Empty
            icon="sliders"
            title={t("profile.tab")}
            text={t("profile.noProfile")}
            action={
              <a className="btn btn-primary" href="#/settings/data">
                {t("profile.openData")}
              </a>
            }
          />
        </div>
      </div>
    );

  const changes: Record<string, ProfileChange> = {};
  for (const k of allKeys) {
    const d = draft[k];
    if (!d) continue;
    const c: ProfileChange = {};
    if (normaliseProfileValue(k, d.value) !== (values[k]?.value ?? "")) c.value = d.value;
    if (d.note.trim() !== (values[k]?.note ?? "")) c.note = d.note;
    if (c.value !== undefined || c.note !== undefined) changes[k] = c;
  }
  const changedKeys = Object.keys(changes);
  const errorOf = (k: string) =>
    validateProfileValue(k, normaliseProfileValue(k, draft[k]?.value ?? "")) ?? (serverErrors[k] || null);
  const anyError = allKeys.some((k) => errorOf(k));
  const canSave = editable && changedKeys.length > 0 && !anyError && !busy;
  const toCheck = allKeys.filter((k) => needsCheck(k, draft[k]));
  const q = search.trim().toLowerCase();
  const visible = (k: string) => {
    if (onlyCheck && !needsCheck(k, draft[k])) return false;
    if (!q) return true;
    const d = draft[k];
    return [k, d?.value, d?.note].some((x) => (x ?? "").toLowerCase().includes(q));
  };

  async function save() {
    if (!profile) return;
    setBusy(true);
    try {
      const saved = await saveProfile(ds, profile, changes);
      setProfile(saved);
      toast("success", t("profile.saved", { count: changedKeys.length }));
    } catch (e) {
      if (e instanceof ConflictError) {
        toast("warning", t("common.conflict"));
        await reload();
      } else if (e instanceof ValidationError)
        setServerErrors(Object.fromEntries(e.issues.map((i) => [i.field, i.message])));
      else toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const set = (k: string, part: "value" | "note", v: string) => {
    setDraft((x) => ({ ...x, [k]: { ...(x[k] ?? { value: "", note: "" }), [part]: v } }));
    setServerErrors((x) => ({ ...x, [k]: "" }));
  };

  let shownAny = false;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <div className="profile-head">
        <div>
          <h2 className="profile-title">{t("profile.title", { name: profile.name })}</h2>
          <p className="hint">{t("profile.sub")}</p>
          <p className="hint">{t("profile.inSettings", { count: PROFILE_KEYS_IN_SETTINGS.size })}</p>
        </div>
        <div className="profile-tools">
          <input
            type="search"
            className="profile-search"
            aria-label={t("profile.search")}
            placeholder={t("profile.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="check">
            <input type="checkbox" checked={onlyCheck} onChange={(e) => setOnlyCheck(e.target.checked)} />
            {t("profile.onlyCheck", { count: toCheck.length })}
          </label>
        </div>
      </div>
      {!editable ? <p className="notice">{t("common.readOnly")}</p> : null}
      {sections.map((s) => {
        const keys = s.keys.filter(visible);
        if (!keys.length) return null;
        shownAny = true;
        return (
          <Panel key={s.id} title={t(`profile.section.${s.id}` as TextKey)} icon="sliders">
            <div className="table-wrap">
              <table className="grid profile-grid">
                <thead>
                  <tr>
                    <th scope="col">{t("profile.colKey")}</th>
                    <th scope="col">{t("profile.colValue")}</th>
                    <th scope="col">{t("profile.colNote")}</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <ProfileRow
                      key={k}
                      k={k}
                      d={draft[k] ?? { value: "", note: "" }}
                      error={errorOf(k)}
                      changed={k in changes}
                      disabled={!editable || busy}
                      onChange={set}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        );
      })}
      {!shownAny ? <p className="hint">{t("profile.noMatch")}</p> : null}
      {editable ? (
        <SaveBar
          count={changedKeys.length}
          busy={busy}
          canSave={canSave}
          onDiscard={() => setDraft(toDraft(values, allKeys))}
        />
      ) : null}
    </form>
  );
}

function ProfileRow({
  k,
  d,
  error,
  changed,
  disabled,
  onChange,
}: {
  k: string;
  d: { value: string; note: string };
  error: string | null;
  changed: boolean;
  disabled: boolean;
  onChange: (k: string, part: "value" | "note", v: string) => void;
}) {
  const rule = profileRule(k);
  const id = `pv-${k}`;
  const errId = `${id}-err`;
  const common = {
    id,
    disabled,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errId : undefined,
  } as const;
  let input;
  if (rule.kind === "yn" || rule.kind === "choice") {
    const options = rule.kind === "yn" ? ["Y", "N"] : rule.options;
    input = (
      <select {...common} value={d.value} onChange={(e) => onChange(k, "value", e.target.value)}>
        {!options.includes(d.value) ? <option value={d.value}>{d.value || t("common.empty")}</option> : null}
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (rule.kind === "text" && rule.max > 200) {
    input = (
      <textarea {...common} rows={3} value={d.value} onChange={(e) => onChange(k, "value", e.target.value)} />
    );
  } else {
    input = (
      <input
        {...common}
        type="text"
        className={rule.kind === "text" ? undefined : "mono"}
        value={d.value}
        inputMode={rule.kind === "int" || rule.kind === "decimal" ? "decimal" : undefined}
        onChange={(e) => onChange(k, "value", e.target.value)}
      />
    );
  }
  const check = needsCheck(k, d);
  return (
    <tr className={`${changed ? "is-selected" : ""}${error ? " row-invalid" : ""}`} data-key={k}>
      <th scope="row" className="profile-key">
        <label htmlFor={id} className="mono">
          {k}
        </label>
        {REQUIRED_PROFILE_KEYS.has(k) ? <span className="req-tag">{t("profile.required")}</span> : null}
      </th>
      <td className="profile-value">
        {input}
        {error ? (
          <span className="error" id={errId} role="alert">
            {error}
          </span>
        ) : null}
      </td>
      <td className="profile-note">
        <div className="note-cell">
          {check ? (
            <span className="chip warning" title={t("profile.checkHelp")}>
              {t("profile.checkChip")}
            </span>
          ) : null}
          <input
            type="text"
            aria-label={`${t("profile.colNote")} ${k}`}
            value={d.note}
            disabled={disabled}
            onChange={(e) => onChange(k, "note", e.target.value)}
          />
        </div>
      </td>
    </tr>
  );
}
