import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { CategoryLabel, PriorityBadge, StatusBadge } from "../../components/Badges";
import { RoleShell, navIcon, NavItem } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { usePreferences } from "../../context/PreferencesContext";
import { fmtDate, Report, ReportList } from "../../types";

const STATUSES = ["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
const CATEGORIES = ["MEDICAL", "FIRE", "CRIME", "TRAFFIC", "HAZMAT", "OTHER"] as const;

const selectCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

export function OfficerReportsPage() {
  const { t, locale } = usePreferences();
  const [data, setData] = useState<ReportList>({ items: [], total: 0, page: 1, page_size: 20 });
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const items: NavItem[] = [
    { to: "/officer", label: t("nav.overview"), icon: navIcon("M3 12l9-9 9 9M5 10v10h14V10") },
    { to: "/officer/reports", label: t("nav.reports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
  ];

  const load = useCallback(() => {
    api
      .get<ReportList>("/officer/reports", {
        params: { status: status || undefined, category: category || undefined, q: q || undefined, page, page_size: 20 },
      })
      .then((r) => setData(r.data))
      .catch(() => {});
  }, [status, category, q, page]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <RoleShell title={t("officer.reportsTitle")} subtitle={t("officer.subtitle")} items={items}>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            className={`${selectCls} min-w-52 flex-1`}
            placeholder={t("common.searchPlaceholder")}
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
          <select className={selectCls} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">{t("common.status")}: {t("common.all")}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{t(`reports.statuses.${s}`)}</option>
            ))}
          </select>
          <select className={selectCls} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
            <option value="">{t("reports.category")}: {t("common.all")}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>
            ))}
          </select>
        </div>

        {data.items.length === 0 ? (
          <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("reports.noReports")}</p>
        ) : (
          <>
            <TableShell>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                  <Th>{t("reports.reportNumber")}</Th>
                  <Th>{t("reports.category")}</Th>
                  <Th>{t("reports.description")}</Th>
                  <Th>{t("reports.location")}</Th>
                  <Th>{t("reports.submittedAt")}</Th>
                  <Th>{t("reports.priority")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((r: Report) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                    <Td className="font-mono font-semibold text-navy-700 dark:text-navy-300">{r.report_number}</Td>
                    <Td><CategoryLabel category={r.category} /></Td>
                    <Td className="max-w-56 truncate">{r.description}</Td>
                    <Td className="max-w-40 truncate">{r.location_text ?? "—"}</Td>
                    <Td className="whitespace-nowrap text-slate-500 dark:text-slate-400">{fmtDate(r.created_at, locale)}</Td>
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
            <div className="mt-4 flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
              <span>{t("common.total")}: {data.total}</span>
              <div className="flex gap-2">
                <button className={selectCls} disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("common.previous")}</button>
                <span className="self-center">{page} / {totalPages}</span>
                <button className={selectCls} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>{t("common.next")}</button>
              </div>
            </div>
          </>
        )}
      </Card>
    </RoleShell>
  );
}
