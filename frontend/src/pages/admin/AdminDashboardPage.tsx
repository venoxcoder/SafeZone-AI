import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import { RoleShell, navIcon, NavItem } from "../../components/RoleShell";
import { Card, StatCard } from "../../components/StatCard";
import { usePreferences } from "../../context/PreferencesContext";
import { AdminAnalytics } from "../../types";

const PIE_COLORS = ["#1e4590", "#2f5cb0", "#4f7cc4", "#84a6da", "#b3c9ea", "#173a78", "#0f2a5c", "#38bdf8"];

function toRows(obj: Record<string, number> | undefined, labelFn: (k: string) => string) {
  return Object.entries(obj ?? {}).map(([k, v]) => ({ name: labelFn(k), value: v }));
}

export function AdminDashboardPage() {
  const { t } = usePreferences();
  const [data, setData] = useState<AdminAnalytics | null>(null);

  useEffect(() => {
    api.get<AdminAnalytics>("/admin/dashboard").then((r) => setData(r.data)).catch(() => {});
  }, []);

  const items: NavItem[] = [
    { to: "/admin", label: t("nav.analytics"), icon: navIcon("M3 3v18h18M7 14l4-4 4 4 5-6") },
    { to: "/admin/users", label: t("nav.users"), icon: navIcon("M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75") },
    { to: "/admin/officers", label: t("nav.officers"), icon: navIcon("M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z") },
    { to: "/admin/reports", label: t("nav.reports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
    { to: "/admin/districts", label: t("nav.districts"), icon: navIcon("M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0zM12 13a3 3 0 100-6 3 3 0 000 6z") },
    { to: "/admin/audit", label: t("nav.auditLog"), icon: navIcon("M12 8v4l3 3M3 12a9 9 0 1118 0 9 9 0 01-18 0z") },
  ];

  const catData = toRows(data?.reports_by_category, (k) => t(`reports.categories.${k}`));
  const distData = toRows(data?.reports_by_district, (k) => k);
  const statusData = toRows(data?.reports_by_status, (k) => t(`reports.statuses.${k}`));

  return (
    <RoleShell title={t("admin.title")} subtitle={t("admin.subtitle")} items={items}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("admin.totalCitizens")} value={data?.total_citizens ?? "—"} accent="navy" />
          <StatCard label={t("admin.totalOfficers")} value={data?.total_officers ?? "—"} accent="sky" />
          <StatCard label={t("admin.totalReports")} value={data?.total_reports ?? "—"} accent="amber" />
          <StatCard label={t("admin.newReports")} value={data?.new_reports ?? "—"} accent="red" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label={t("admin.inProgressReports")} value={data?.in_progress_reports ?? "—"} />
          <StatCard label={t("admin.resolvedReports")} value={data?.resolved_reports ?? "—"} accent="emerald" />
          <StatCard label={t("admin.totalReports")} value={data?.total_reports ?? "—"} accent="navy" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={t("admin.reportsByCategory")}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={catData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#1e4590" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title={t("admin.reportsByStatus")}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {statusData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <Card title={t("admin.reportsByDistrict")}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#2f5cb0" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </RoleShell>
  );
}
