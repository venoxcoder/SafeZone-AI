import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { CategoryLabel, PriorityBadge, StatusBadge } from "../../components/Badges";
import { RoleShell, navIcon, NavItem } from "../../components/RoleShell";
import { Card, StatCard, TableShell, Td, Th } from "../../components/StatCard";
import { usePreferences } from "../../context/PreferencesContext";
import { Report, ReportList } from "../../types";

interface OfficerStats {
  assigned_reports: number;
  new_reports: number;
  in_progress: number;
  resolved: number;
  high_priority: number;
  district_id: string | null;
}

export function officerNav(t: (k: string) => string): NavItem[] {
  return [
    { to: "/officer", label: t("nav.overview"), icon: navIcon("M3 12l9-9 9 9M5 10v10h14V10") },
    { to: "/officer/reports", label: t("nav.reports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
  ];
}

export function OfficerDashboardPage() {
  const { t } = usePreferences();
  const [stats, setStats] = useState<OfficerStats | null>(null);
  const [queue, setQueue] = useState<Report[]>([]);

  useEffect(() => {
    api.get<OfficerStats>("/officer/dashboard").then((r) => setStats(r.data)).catch(() => {});
    api.get<ReportList>("/officer/reports", { params: { status: "NEW", page_size: 8 } })
      .then((r) => setQueue(r.data.items))
      .catch(() => {});
  }, []);

  const items = officerNav(t);

  return (
    <RoleShell title={t("officer.title")} subtitle={t("officer.subtitle")} items={items}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label={t("officer.assignedReports")} value={stats?.assigned_reports ?? "—"} accent="navy" />
          <StatCard label={t("officer.newReports")} value={stats?.new_reports ?? "—"} accent="sky" />
          <StatCard label={t("officer.inProgress")} value={stats?.in_progress ?? "—"} accent="amber" />
          <StatCard label={t("officer.resolved")} value={stats?.resolved ?? "—"} accent="emerald" />
          <StatCard label={t("officer.highPriority")} value={stats?.high_priority ?? "—"} accent="red" />
        </div>

        <Card title={t("officer.districtQueue")}>
          {queue.length === 0 ? (
            <p className="py-6 text-center text-slate-500 dark:text-slate-400">{t("officer.noReports")}</p>
          ) : (
            <TableShell>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                  <Th>{t("reports.reportNumber")}</Th>
                  <Th>{t("reports.category")}</Th>
                  <Th>{t("reports.description")}</Th>
                  <Th>{t("reports.priority")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {queue.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                    <Td className="font-mono font-semibold text-navy-700 dark:text-navy-300">{r.report_number}</Td>
                    <Td><CategoryLabel category={r.category} /></Td>
                    <Td className="max-w-72 truncate">{r.description}</Td>
                    <Td><PriorityBadge priority={r.priority} /></Td>
                    <Td><StatusBadge status={r.status} /></Td>
                    <Td>
                      <Link to={`/reports/${r.id}`} className="font-medium text-navy-600 hover:underline dark:text-navy-300">
                        {t("common.view")}
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>
      </div>
    </RoleShell>
  );
}
