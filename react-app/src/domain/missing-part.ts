/**
 * A part was needed and was not there (decision 130): which machine, how long it stood, and why. Pure; the page is
 * pages/dashboard/MissingParts.tsx.
 */
export const MISSING_REASONS = ["never", "empty", "lost", "wrong", "late"] as const;
export type MissingReason = (typeof MISSING_REASONS)[number];

export interface MissingPart {
  /** YYYY-MM-DD */
  day: string;
  name: string;
  /** its id in the spare part list; null = it is not in there */
  part: string | null;
  machine: string;
  /** the machine stood; 0 = it did not stop */
  hours: number;
  reason: MissingReason;
  solved: string | null;
}
/** As it is stored: with the row it has to be saved on. */
export type SavedMissing = MissingPart & { id: string; version: number };

/** What a person has filled in so far. */
export interface MissingDraft extends Omit<MissingPart, "hours" | "reason"> {
  hours: string;
  reason: MissingReason | null;
}

/** "1,5" and "1.5" -> 1.5; empty, negative or no number -> null. */
export function hoursOf(text: string): number | null {
  const n = /^\d+([.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** The answers that are open or cannot be right: nobody misses a part tomorrow. */
export function openFields(d: MissingDraft, today: string): (keyof MissingDraft)[] {
  const open: [keyof MissingDraft, boolean][] = [
    ["day", !d.day || d.day > today],
    ["name", !d.name.trim()],
    ["machine", !d.machine.trim()],
    ["hours", hoursOf(d.hours) === null],
    ["reason", !d.reason],
  ];
  return open.filter(([, isOpen]) => isOpen).map(([field]) => field);
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** The same part again: by its place in the list, else by its name. */
export const partKey = (m: MissingPart) => m.part ?? key(m.name);

interface Count {
  key: string;
  name: string;
  count: number;
  hours: number;
}
function countBy(
  rows: readonly MissingPart[],
  of: (m: MissingPart) => { key: string; name: string },
): Count[] {
  const groups = new Map<string, Count>();
  for (const m of rows) {
    const { key: k, name } = of(m);
    const g = groups.get(k) ?? { key: k, name, count: 0, hours: 0 };
    g.count++;
    g.hours = Math.round((g.hours + m.hours) * 100) / 100;
    groups.set(k, g);
  }
  return [...groups.values()];
}

export const machineKey = (m: MissingPart) => key(m.machine);
/** Most hours first. */
export const perMachine = (rows: readonly MissingPart[]) =>
  countBy(rows, (m) => ({ key: machineKey(m), name: m.machine.trim() })).sort(
    (a, b) => b.hours - a.hours || b.count - a.count,
  );
/** The most frequent reason first. */
export const perReason = (rows: readonly MissingPart[]) =>
  countBy(rows, (m) => ({ key: m.reason, name: m.reason })).sort(
    (a, b) => b.count - a.count || b.hours - a.hours,
  );
/** Parts that were missing more than once: nothing was learned from the first time. */
export const again = (rows: readonly MissingPart[]) =>
  countBy(rows, (m) => ({ key: partKey(m), name: m.name })).filter((g) => g.count > 1);

export const hoursLost = (rows: readonly MissingPart[]) =>
  Math.round(rows.reduce((n, m) => n + m.hours, 0) * 100) / 100;

/** The last time a machine stood because of a missing part. */
export function lastStop(
  rows: readonly MissingPart[],
  today: string,
): { days: number; case: MissingPart } | null {
  const last = rows
    .filter((m) => m.hours > 0 && m.day <= today)
    .reduce<MissingPart | null>((a, m) => (!a || m.day > a.day ? m : a), null);
  return last && { days: Math.round((Date.parse(today) - Date.parse(last.day)) / 86_400_000), case: last };
}
