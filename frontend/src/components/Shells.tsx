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
    { to: "/map", label: t("nav.map"), icon: navIcon("M12 21s-7-5.1-7-11a7 7 0 1114 0c0 5.9-7 11-7 11z") },
    { to: "/sos", label: t("nav.sos"), icon: navIcon("M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z") },
    { to: "/reports/new", label: t("nav.newReport"), icon: navIcon("M12 5v14M5 12h14") },
    { to: "/incidents", label: t("nav.incidents"), icon: navIcon("M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z") },
    { to: "/mahalla", label: t("myMahalla.title"), icon: navIcon("M3 21h18M5 21V7l8-4 8 4v14M9 21v-6h6v6") },
    { to: "/reports", label: t("nav.myReports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
    { to: "/settings", label: t("nav.settings"), icon: navIcon("M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z") },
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
