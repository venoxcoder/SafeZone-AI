import { usePreferences } from "../context/PreferencesContext";

export function Logo({ light = false }: { light?: boolean }) {
  const { t } = usePreferences();
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-navy-500 to-navy-800 shadow-lg shadow-navy-900/20">
        <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className={`text-lg font-bold tracking-tight ${light ? "text-white" : "text-navy-900 dark:text-white"}`}>
          {t("brand.name")}
        </div>
        <div className={`text-[11px] font-medium uppercase tracking-widest ${light ? "text-navy-200" : "text-slate-500 dark:text-navy-300"}`}>
          {t("brand.tagline")}
        </div>
      </div>
    </div>
  );
}
