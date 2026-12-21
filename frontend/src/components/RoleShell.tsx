import { ReactNode, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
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

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

export function RoleShell({ title, subtitle, items, children }: { title: string; subtitle?: string; items: NavItem[]; children: ReactNode }) {
  const { user, logout } = useAuth();
  const { t } = usePreferences();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sz_sidebar_collapsed") === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    localStorage.setItem("sz_sidebar_collapsed", collapsed ? "1" : "0");
  }, [collapsed]);

  // Close the mobile drawer on navigation.
  useEffect(() => setMobileOpen(false), [location.pathname]);

  const toggleMenu = () => {
    if (window.innerWidth < 768) setMobileOpen((v) => !v);
    else setCollapsed((v) => !v);
  };

  return (
    <div className="flex min-h-screen">
      {/* mobile backdrop */}
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-navy-950/50 backdrop-blur-sm md:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar: off-canvas drawer on mobile, collapsible rail on desktop */}
      <aside
        className={`glass fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col transition-all duration-200 max-md:shadow-2xl ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } md:static md:z-auto md:translate-x-0 ${collapsed ? "md:w-[4.5rem]" : "md:w-60"}`}
      >
        <div className={`flex items-center border-b border-white/30 p-5 dark:border-white/10 ${collapsed ? "md:justify-center md:px-2" : ""}`}>
          {collapsed ? (
            <div className="hidden md:block" title={t("brand.name")}>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-navy-500 to-navy-800 shadow-lg">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" />
                </svg>
              </div>
            </div>
          ) : (
            <Logo />
          )}
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.split("/").length <= 2}
              title={item.label}
              className={({ isActive }) =>
                `pressable flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  collapsed ? "md:justify-center md:px-0" : ""
                } ${
                  isActive
                    ? "bg-navy-700 text-white shadow-md"
                    : "text-slate-600 hover:bg-white/70 hover:text-navy-800 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                }`
              }
            >
              {item.icon}
              <span className={collapsed ? "md:hidden" : ""}>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={`border-t border-white/30 p-4 dark:border-white/10 ${collapsed ? "md:hidden" : ""}`}>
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
              className="pressable shrink-0 rounded-lg border border-slate-300 bg-white/60 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-white dark:border-white/20 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
              title={t("common.signOut")}
            >
              {t("common.signOut")}
            </button>
          </div>
        </div>
      </aside>

      {/* Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass flex items-center gap-3 border-b px-8 py-5 max-md:px-4">
          <button
            onClick={toggleMenu}
            className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white/70 text-navy-800 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-200 md:hidden"
            aria-label={t("nav.menu")}
          >
            <MenuIcon />
          </button>
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="pressable hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white/70 text-navy-800 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-200 md:flex"
            aria-label={t("nav.menu")}
            title={t("nav.menu")}
          >
            <MenuIcon />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold text-navy-900 dark:text-white">{title}</h1>
            {subtitle && <p className="mt-0.5 truncate text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
        </header>
        <main className="flex-1 p-8 max-md:p-4">{children}</main>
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
