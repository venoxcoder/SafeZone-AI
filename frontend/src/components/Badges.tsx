import { usePreferences } from "../context/PreferencesContext";

const STATUS_STYLES: Record<string, string> = {
  NEW: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  ASSIGNED: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
  IN_PROGRESS: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  RESOLVED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  CLOSED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const PRIORITY_STYLES: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  MEDIUM: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  HIGH: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  CRITICAL: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = usePreferences();
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status] ?? STATUS_STYLES.CLOSED}`}>
      {t(`reports.statuses.${status}`)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const { t } = usePreferences();
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.LOW}`}>
      {t(`reports.priorities.${priority}`)}
    </span>
  );
}

export function CategoryLabel({ category }: { category: string }) {
  const { t } = usePreferences();
  return <>{t(`reports.categories.${category}`)}</>;
}
