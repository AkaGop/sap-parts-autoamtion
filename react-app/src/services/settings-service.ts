/**
 * Read and save app settings (settings-registry.ts). Values live in SAP_Settings or in the SAP profile;
 * every save is validated, version-checked and audited through the DataService.
 */
import {
  SETTINGS,
  decodeProfile,
  encodeProfile,
  normaliseSetting,
  settingDef,
  validateSetting,
  type SettingValue,
} from "../domain/settings-registry";
import { ConflictError, ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";
import { loadProfile } from "./sap-profile-service";

export type ProfileValues = Record<string, { value: string; note?: string }>;

export interface SettingState {
  value: SettingValue;
  /** Stored value was not valid; the default is shown instead. */
  invalid: boolean;
  /** Nothing stored yet; the default applies. */
  isDefault: boolean;
}

export interface SettingsSnapshot {
  values: Record<string, SettingState>;
  /** Version of every SAP_Settings row (by key) and of the profile, for the parallel-edit check. */
  versions: {
    rows: Record<string, { id: string; version: number }>;
    profile: { id: string; version: number } | null;
  };
}

export async function loadSettings(ds: DataService): Promise<SettingsSnapshot> {
  const [rows, profile] = await Promise.all([ds.repo("settings").all(), loadProfile(ds)]);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const pv = (profile?.values ?? {}) as ProfileValues;
  const values: Record<string, SettingState> = {};
  for (const def of SETTINGS) {
    if (def.store === "app") {
      const row = byKey.get(def.key);
      if (!row) values[def.key] = { value: def.default, invalid: false, isDefault: true };
      else {
        const ok = validateSetting(def, row.value) === null;
        values[def.key] = {
          value: ok ? (row.value as SettingValue) : def.default,
          invalid: !ok,
          isDefault: false,
        };
      }
    } else {
      const raw = pv[def.profileKey!];
      const { value, invalid } = decodeProfile(def, raw?.value);
      values[def.key] = { value: raw ? value : def.default, invalid: raw ? invalid : false, isDefault: !raw };
    }
  }
  return {
    values,
    versions: {
      rows: Object.fromEntries(rows.map((r) => [r.key, { id: r.id, version: r.version }])),
      profile: profile ? { id: profile.id, version: profile.version } : null,
    },
  };
}

/** Typed value of one setting (default when not stored or not valid). */
export async function getSetting<T extends SettingValue>(ds: DataService, key: string): Promise<T> {
  return (await loadSettings(ds)).values[key]!.value as T;
}

/**
 * Save one setting. `snapshot` is what the user saw: a changed row or profile in the meantime -> ConflictError.
 * Throws ValidationError for invalid values (nothing saved).
 */
export async function saveSetting(
  ds: DataService,
  key: string,
  raw: SettingValue,
  snapshot: SettingsSnapshot,
): Promise<void> {
  requireRight(ds, "settings.edit", "settings", key);
  const def = settingDef(key);
  const value = normaliseSetting(def, raw);
  const problem = validateSetting(def, value);
  if (problem) throw new ValidationError("settings", [{ field: key, message: problem }]);

  if (def.store === "app") {
    const seen = snapshot.versions.rows[key];
    if (seen) await ds.repo("settings").update(seen.id, { value }, seen.version);
    else {
      // Not stored when the user looked: if someone created it meanwhile, that is a parallel edit too.
      const [now] = await ds.repo("settings").all({ key });
      if (now) throw new ConflictError("settings", now.id, 0, now);
      await ds.repo("settings").create({ key, value });
    }
    return;
  }
  const seen = snapshot.versions.profile;
  if (!seen) throw new ValidationError("settings", [{ field: key, message: "There is no SAP profile yet" }]);
  const profile = await ds.repo("sapProfiles").get(seen.id);
  const values = { ...((profile?.values ?? {}) as ProfileValues) };
  const pk = def.profileKey!;
  values[pk] = { ...values[pk], value: encodeProfile(def, value) };
  // update() checks the version, so a profile changed meanwhile fails with ConflictError.
  await ds.repo("sapProfiles").update(seen.id, { values }, seen.version);
}
