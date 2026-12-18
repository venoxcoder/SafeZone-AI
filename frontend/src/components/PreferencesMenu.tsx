import { usePreferences } from "../context/PreferencesContext";
import { LOCALES, ThemePreference } from "../i18n";

const THEME_ORDER: ThemePreference[] = ["light", "dark", "system"];

function ThemeIcon({ theme }: { theme: ThemePreference }) {
  if (theme === "light") {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (theme === "dark") {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

const controlClass =
  "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-navy-900 outline-none transition hover:border-navy-400 focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200";

export function PreferencesMenu({ className = "" }: { className?: string }) {
  const { locale, setLocale, theme, setTheme, t } = usePreferences();

  const cycleTheme = () => {
    const idx = THEME_ORDER.indexOf(theme);
    setTheme(THEME_ORDER[(idx + 1) % THEME_ORDER.length]);
  };

  const themeLabel =
    theme === "light" ? t("common.themeLight") : theme === "dark" ? t("common.themeDark") : t("common.themeSystem");

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <label className="sr-only" htmlFor="sz-language">
        {t("common.language")}
      </label>
      <select
        id="sz-language"
        className={controlClass}
        value={locale}
        onChange={(e) => setLocale(e.target.value as typeof locale)}
        aria-label={t("common.language")}
      >
        {LOCALES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.nativeName}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={cycleTheme}
        className={`${controlClass} flex items-center gap-1.5`}
        title={themeLabel}
        aria-label={themeLabel}
      >
        <ThemeIcon theme={theme} />
        <span className="hidden sm:inline">{themeLabel}</span>
      </button>
    </div>
  );
}
