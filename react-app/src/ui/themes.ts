/** Themes as in ABF Tracker; colour tokens live in styles/abf.css. Personal pick kept in this browser. */
import type { TextKey } from "../i18n/t";

export interface Theme {
  key: "dark" | "light" | "copper" | "hc";
  label: TextKey;
  scheme: "dark" | "light";
  icon: string;
}

export const THEMES: Theme[] = [
  { key: "dark", label: "theme.dark", scheme: "dark", icon: "moon" },
  { key: "light", label: "theme.light", scheme: "light", icon: "sun" },
  { key: "copper", label: "theme.copper", scheme: "dark", icon: "contrast" },
  { key: "hc", label: "theme.hc", scheme: "dark", icon: "contrast" },
];
export const DEFAULT_THEME: Theme["key"] = "dark";
const STORAGE_KEY = "sap.theme";

export const themeByKey = (key?: string | null) => THEMES.find((t) => t.key === key) ?? null;

export function savedTheme(): Theme["key"] {
  try {
    return themeByKey(localStorage.getItem(STORAGE_KEY))?.key ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(key: Theme["key"]) {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // private mode: theme just isn't remembered
  }
}

export function applyTheme(key: Theme["key"]) {
  const theme = themeByKey(key) ?? themeByKey(DEFAULT_THEME)!;
  document.documentElement.dataset.theme = theme.key;
  document.documentElement.style.colorScheme = theme.scheme;
}

export function nextTheme(key: Theme["key"]): Theme {
  const i = THEMES.findIndex((t) => t.key === key);
  return THEMES[(i + 1) % THEMES.length]!;
}
