import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";

const ROLE_STYLES: Record<string, string> = {
  CITIZEN: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  OFFICER: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ADMIN: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};

export function DashboardPage() {
  const { user } = useAuth();
  const { t, locale } = usePreferences();
  if (!user) return null;

  const roleLabel = t(`dashboard.roles.${user.role}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-navy-900 dark:text-white">{t("dashboard.title")}</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400">{t("dashboard.welcome")}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${ROLE_STYLES[user.role] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
          {roleLabel}
        </span>
      </div>

      {user.role === "CITIZEN" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/sos"
            className="group rounded-2xl bg-gradient-to-br from-red-500 to-red-700 p-6 text-white shadow-lg shadow-red-500/30 transition hover:shadow-xl hover:shadow-red-500/40"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-lg font-black">SOS</span>
              <div>
                <div className="text-lg font-bold">{t("sos.emergencyButton")}</div>
                <p className="text-xs text-red-100">{t("sos.title")}</p>
              </div>
            </div>
          </Link>
          <Link
            to="/map"
            className="group rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 p-6 text-white shadow-sm transition hover:shadow-md"
          >
            <div className="text-lg font-bold">{t("nav.map")}</div>
            <p className="mt-1 text-sm text-emerald-100">{t("map.subtitle")}</p>
          </Link>
          <Link
            to="/reports/new"
            className="group rounded-2xl liftable border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md transition hover:shadow-md dark:border-white/10 dark:bg-navy-900/75"
          >
            <div className="text-lg font-bold text-navy-900 dark:text-white">{t("reports.newReport")}</div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("reports.submitReportDesc")}</p>
          </Link>
          <Link
            to="/reports"
            className="group rounded-2xl liftable border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md transition hover:shadow-md dark:border-white/10 dark:bg-navy-900/75"
          >
            <div className="text-lg font-bold text-navy-900 dark:text-white">{t("reports.myReports")}</div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("reports.myReportsDesc")}</p>
          </Link>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-2xl liftable border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-navy-900/75">
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{t("dashboard.account")}</div>
          <div className="mt-2 break-all text-lg font-semibold text-navy-900 dark:text-white">{user.email}</div>
          <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {t("dashboard.memberSince", { date: new Date(user.created_at).toLocaleDateString(localeTag(locale)) })}
          </div>
        </div>
        <div className="rounded-2xl liftable border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-navy-900/75">
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{t("dashboard.role")}</div>
          <div className="mt-2 text-lg font-semibold text-navy-900 dark:text-white">{roleLabel}</div>
          <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">{t("dashboard.roleNote")}</div>
        </div>
        <div className="rounded-2xl liftable border border-white/40 bg-white/80 p-6 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-navy-900/75">
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{t("dashboard.userId")}</div>
          <div className="mt-2 truncate font-mono text-sm text-navy-900 dark:text-navy-200">{user.id}</div>
        </div>
      </div>
    </div>
  );
}

function localeTag(locale: string): string {
  return locale === "uz-Latn-new" ? "uz-Latn" : locale === "uz-Cyrl" ? "uz-Cyrl" : locale;
}
