/**
 * Browser storage that never throws (private mode, storage full, blocked in an iframe): a value that cannot be
 * read is null, a value that cannot be written is simply not remembered. `local` survives a restart, `session`
 * lasts for the tab. All keys start with "sap.".
 */
type Area = "local" | "session";
const area = (a: Area): Storage => (a === "local" ? localStorage : sessionStorage);

export function readStored(key: string, where: Area = "local"): string | null {
  try {
    return area(where).getItem(key);
  } catch {
    return null;
  }
}

/** null removes the key. */
export function writeStored(key: string, value: string | null, where: Area = "local"): void {
  try {
    if (value === null) area(where).removeItem(key);
    else area(where).setItem(key, value);
  } catch {
    // not remembered
  }
}

/** A JSON value, or `fallback` when missing or unreadable. */
export function readJson<T>(key: string, fallback: T, where: Area = "local"): T {
  const raw = readStored(key, where);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const writeJson = (key: string, value: unknown, where: Area = "local") =>
  writeStored(key, JSON.stringify(value), where);
