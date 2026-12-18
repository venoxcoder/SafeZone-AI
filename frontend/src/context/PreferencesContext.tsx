import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  ANIMATIONS_STORAGE_KEY,
  Locale,
  SNOW_STORAGE_KEY,
  ThemePreference,
  detectInitialAnimations,
  detectInitialLocale,
  detectInitialSnow,
  detectInitialTheme,
  getDictionary,
  interpolate,
  isLocale,
  LOCALE_STORAGE_KEY,
  prefersReducedMotion,
  resolveTheme,
  THEME_STORAGE_KEY,
} from "../i18n";

type Dict = ReturnType<typeof getDictionary>;

interface PreferencesState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  resolvedTheme: "light" | "dark";
  snow: boolean;
  setSnow: (on: boolean) => void;
  animations: boolean;
  setAnimations: (on: boolean) => void;
  t: (key: keyof Dict | string, vars?: Record<string, string | number>) => string;
}

const PreferencesContext = createContext<PreferencesState | null>(null);

function getByPath(obj: unknown, path: string): string | undefined {
  return path.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[part];
    return undefined;
  }, obj) as string | undefined;
}

function applyThemeClass(resolved: "light" | "dark") {
  document.documentElement.classList.toggle("dark", resolved === "dark");
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);
  const [theme, setThemeState] = useState<ThemePreference>(detectInitialTheme);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(() => resolveTheme(detectInitialTheme()));
  const [snow, setSnowState] = useState<boolean>(detectInitialSnow);
  const [animations, setAnimationsState] = useState<boolean>(detectInitialAnimations);

  // Apply theme class + listen for OS changes when in "system" mode.
  useEffect(() => {
    const resolved = resolveTheme(theme);
    setResolvedTheme(resolved);
    applyThemeClass(resolved);

    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next = resolveTheme("system");
      setResolvedTheme(next);
      applyThemeClass(next);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = next;
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const setSnow = useCallback((on: boolean) => {
    setSnowState(on);
    try {
      localStorage.setItem(SNOW_STORAGE_KEY, on ? "on" : "off");
    } catch {
      /* ignore */
    }
  }, []);

  const setAnimations = useCallback((on: boolean) => {
    setAnimationsState(on);
    try {
      localStorage.setItem(ANIMATIONS_STORAGE_KEY, on ? "on" : "off");
    } catch {
      /* ignore */
    }
  }, []);

  // Global animation kill-switch + live OS reduced-motion tracking.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const off = !animations || prefersReducedMotion();
      root.classList.toggle("sz-no-anim", off);
    };
    apply();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [animations]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const dict = useMemo(() => getDictionary(locale), [locale]);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const raw = getByPath(dict, key);
      return interpolate(raw ?? key, vars);
    },
    [dict]
  );

  const value = useMemo(
    () => ({ locale, setLocale, theme, setTheme, resolvedTheme, snow, setSnow, animations, setAnimations, t }),
    [locale, setLocale, theme, setTheme, resolvedTheme, snow, setSnow, animations, setAnimations, t]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used within PreferencesProvider");
  return ctx;
}

export { isLocale };
