import { ReactNode } from "react";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { RoleShell, navIcon, NavItem } from "./RoleShell";
import { ReportDetailPage } from "../pages/ReportDetailPage";
import { adminNav } from "../pages/admin/AdminUsersPage";
import { officerNav } from "../pages/officer/OfficerDashboardPage";

export function citizenNav(t: (k: string) => string): NavItem[] {
  return [
    { to: "/dashboard", label: t("nav.overview"), icon: navIcon("M3 12l9-9 9 9M5 10v10h14V10") },
    { to: "/reports/new", label: t("nav.newReport"), icon: navIcon("M12 5v14M5 12h14") },
    { to: "/reports", label: t("nav.myReports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
  ];
}

export function CitizenShell({ children }: { children: ReactNode }) {
  const { t } = usePreferences();
  return (
    <RoleShell title={t("nav.overview")} subtitle={t("dashboard.welcome")} items={citizenNav(t)}>
      {children}
    </RoleShell>
  );
}

export function ReportDetailShell() {
  const { user } = useAuth();
  const { t } = usePreferences();
  const items =
    user?.role === "ADMIN" ? adminNav(t)
    : user?.role === "OFFICER" ? officerNav(t)
    : citizenNav(t);
  return (
    <RoleShell title={t("reports.reportDetails")} items={items}>
      <ReportDetailPage />
    </RoleShell>
  );
}
