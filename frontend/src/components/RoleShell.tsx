import { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { Logo } from "./Logo";
import { PreferencesMenu } from "./PreferencesMenu";

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

const iconCls = "h-4 w-4 shrink-0";

export function RoleShell({ title, subtitle, items, children }: { title: string; subtitle?: string; items: NavItem[]; children: ReactNode }) {
  const { user, logout } = useAuth();
  const { t } = usePreferences();

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-navy-950">
      {/* Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-900">
        <div className="border-b border-slate-200 p-5 dark:border-navy-800">
          <Logo />
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.split("/").length <= 2}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-navy-700 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-navy-800 dark:text-slate-300 dark:hover:bg-navy-800 dark:hover:text-white"
                }`
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 dark:border-navy-800">
          <div className="mb-3">
            <PreferencesMenu />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-navy-900 dark:text-white">{user?.full_name}</div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.role}</div>
            </div>
            <button
              onClick={logout}
              className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
              title={t("common.signOut")}
            >
              {t("common.signOut")}
            </button>
          </div>
        </div>
      </aside>

      {/* Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white px-8 py-5 dark:border-navy-800 dark:bg-navy-900">
          <h1 className="text-xl font-bold text-navy-900 dark:text-white">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </header>
        <main className="flex-1 p-8">{children}</main>
      </div>
    </div>
  );
}

export function navIcon(path: string) {
  return (
    <svg viewBox="0 0 24 24" className={iconCls} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}
