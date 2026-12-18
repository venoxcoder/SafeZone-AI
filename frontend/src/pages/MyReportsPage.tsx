import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { CategoryLabel, PriorityBadge, StatusBadge } from "../components/Badges";
import { Card, TableShell, Td, Th } from "../components/StatCard";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate, Report } from "../types";

export function MyReportsPage() {
  const { t, locale } = usePreferences();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Report[]>("/reports/mine").then((r) => setReports(r.data)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <Card title={t("reports.myReports")}>
      {loading ? (
        <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.loading")}</p>
      ) : reports.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-slate-500 dark:text-slate-400">{t("reports.noReports")}</p>
          <Link to="/reports/new" className="mt-4 inline-block font-semibold text-navy-600 hover:text-navy-800 dark:text-navy-300">
            {t("reports.newReport")} →
          </Link>
        </div>
      ) : (
        <TableShell>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
              <Th>{t("reports.reportNumber")}</Th>
              <Th>{t("reports.category")}</Th>
              <Th>{t("reports.description")}</Th>
              <Th>{t("reports.submittedAt")}</Th>
              <Th>{t("common.status")}</Th>
              <Th>{t("reports.priority")}</Th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                <Td className="font-mono font-semibold text-navy-700 dark:text-navy-300">
                  <Link to={`/reports/${r.id}`} className="hover:underline">{r.report_number}</Link>
                </Td>
                <Td><CategoryLabel category={r.category} /></Td>
                <Td className="max-w-64 truncate">{r.description}</Td>
                <Td className="whitespace-nowrap text-slate-500 dark:text-slate-400">{fmtDate(r.created_at, locale)}</Td>
                <Td><StatusBadge status={r.status} /></Td>
                <Td><PriorityBadge priority={r.priority} /></Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}
    </Card>
  );
}
