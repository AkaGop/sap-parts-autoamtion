/**
 * What the management figures were in earlier months (decision 130). The first look of a month keeps the values of that
 * day in one row of SAP_Settings, like the checks against SAP (sap-check-service.ts). Nobody has to do anything for it,
 * but only a person who may write that list keeps them: Admin and Key user.
 */
import type { KpiValues } from "../domain/management";
import { ConflictError } from "../repositories/errors";
import { WRITE_RIGHTS } from "../domain/write-rights";
import type { DataService } from "./data-service";

export const KPI_HISTORY_KEY = "_kpiHistory";
const KEPT_MONTHS = 60;

export interface KpiDay {
  /** YYYY-MM-DD */
  day: string;
  /** a delivery was long above this: other limits give other values */
  longDays: number;
  values: KpiValues;
}

const row = async (ds: DataService) => (await ds.repo("settings").all({ key: KPI_HISTORY_KEY }))[0];
const daysOf = (value: unknown): KpiDay[] => {
  const { days } = (value ?? {}) as { days?: KpiDay[] };
  return Array.isArray(days) ? days : [];
};
const month = (day: string) => day.slice(0, 7);

/** Newest first. */
export const kpiHistory = async (ds: DataService): Promise<KpiDay[]> => daysOf((await row(ds))?.value);

/** The values of the last month that was kept, counted the same way as today. */
export const monthBefore = (history: readonly KpiDay[], today: string, longDays: number): KpiDay | null =>
  history.find((d) => month(d.day) < month(today) && d.longDays === longDays) ?? null;

/** Keeps the values of today when this month has none yet. */
export async function keepKpis(ds: DataService, now: KpiDay): Promise<void> {
  if (!WRITE_RIGHTS.settings.some((right) => ds.can(right))) return;
  const has = (days: readonly KpiDay[]) => days.some((d) => month(d.day) === month(now.day));
  if (has(await kpiHistory(ds))) return;
  ds.refresh();
  const old = await row(ds);
  const days = daysOf(old?.value);
  if (has(days)) return;
  const value = { days: [now, ...days].slice(0, KEPT_MONTHS) };
  try {
    if (old) await ds.repo("settings").update(old.id, { value }, old.version);
    else await ds.repo("settings").create({ key: KPI_HISTORY_KEY, value });
  } catch (e) {
    // somebody else kept this month in the same moment
    if (!(e instanceof ConflictError)) throw e;
  }
}
