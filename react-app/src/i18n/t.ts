import { en, type TextKey } from "./en";

/** Text for a key, with {name} placeholders filled from `vars`. */
export function t(key: TextKey, vars?: Record<string, string | number>): string {
  const text: string = en[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

export type { TextKey };
