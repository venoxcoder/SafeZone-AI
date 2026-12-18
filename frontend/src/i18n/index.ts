import { en } from "./locales/en";
import { ru } from "./locales/ru";
import { uzCyrl } from "./locales/uzCyrl";
import { uzLatn } from "./locales/uzLatn";
import { Translation } from "./types";

export type Locale = "uz-Latn-new" | "uz-Cyrl" | "ru" | "en";
export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const DEFAULT_LOCALE: Locale = "uz-Latn-new";
export const LOCALE_STORAGE_KEY = "sz_locale";
export const THEME_STORAGE_KEY = "sz_theme";
export const SNOW_STORAGE_KEY = "sz_snow";
export const ANIMATIONS_STORAGE_KEY = "sz_animations";

export const LOCALES: { code: Locale; nativeName: string }[] = [
  { code: "uz-Latn-new", nativeName: "O‘zbekcha (lotin)" },
  { code: "uz-Cyrl", nativeName: "Ўзбекча (кирилл)" },
  { code: "ru", nativeName: "Русский" },
  { code: "en", nativeName: "English" },
];

const DICTIONARIES: Record<Locale, Translation> = {
  en,
  ru,
  "uz-Latn-new": uzLatn,
  "uz-Cyrl": uzCyrl,
};

export function isLocale(value: string | null): value is Locale {
  return value !== null && value in DICTIONARIES;
}

export function getDictionary(locale: Locale): Translation {
  return DICTIONARIES[locale];
}

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? `{${key}}`));
}

export function detectInitialLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    /* storage unavailable */
  }
  const nav = navigator.language || "";
  if (nav.toLowerCase().startsWith("uz")) {
    // Uzbek browsers: Cyrillic is still common on older systems; Latin is default.
    return nav.toLowerCase().includes("cyrl") ? "uz-Cyrl" : "uz-Latn-new";
  }
  if (nav.toLowerCase().startsWith("ru")) return "ru";
  return DEFAULT_LOCALE;
}

export function detectInitialTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    /* storage unavailable */
  }
  return "system";
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref !== "system") return pref;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function detectBool(storageKey: string): boolean {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === "on") return true;
    if (stored === "off") return false;
  } catch {
    /* storage unavailable */
  }
  // Effects default ON, but stay off for users who asked the OS to reduce motion.
  return !prefersReducedMotion();
}

export function detectInitialSnow(): boolean {
  return detectBool(SNOW_STORAGE_KEY);
}

export function detectInitialAnimations(): boolean {
  return detectBool(ANIMATIONS_STORAGE_KEY);
}
