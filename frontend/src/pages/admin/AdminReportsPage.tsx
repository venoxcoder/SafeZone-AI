import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { adminNav } from "./AdminUsersPage";
import { CategoryLabel, PriorityBadge, StatusBadge } from "../../components/Badges";
import { RoleShell } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { Modal } from "../../components/Modal";
import { PrimaryButton } from "../../components/ui";
import { usePreferences } from "../../context/PreferencesContext";
import { District, Report, ReportList, UserAdmin } from "../../types";

const selectCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

const STATUSES = ["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
const CATEGORIES = ["MEDICAL", "FIRE", "CRIME", "TRAFFIC", "HAZMAT", "OTHER"] as const;
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export function AdminReportsPage() {
  const { t } = usePreferences();
  const items = adminNav(t);
  const [data, setData] = useState<ReportList>({ items: [], total: 0, page: 1, page_size: 20 });
  const [filters, setFilters] = useState({ status: "", category: "", district_id: "", priority: "", q: "" });
  const [page, setPage] = useState(1);
  const [districts, setDistricts] = useState<District[]>([]);
  const [officers, setOfficers] = useState<UserAdmin[]>([]);
  const [assignTarget, setAssignTarget] = useState<Report | null>(null);
  const [assignOfficerId, setAssignOfficerId] = useState("");

  const load = useCallback(() => {
    api
      .get<ReportList>("/admin/reports", {
        params: {
          status: filters.status || undefined,
          category: filters.category || undefined,
          district_id: filters.district_id || undefined,
          priority: filters.priority || undefined,
          q: filters.q || undefined,
          page,
          page_size: 20,
        },
      })
      .then((r) => setData(r.data))
      .catch(() => {});
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get<District[]>("/admin/districts").then((r) => setDistricts(r.data)).catch(() => {});
    api.get<UserAdmin[]>("/admin/officers").then((r) => setOfficers(r.data)).catch(() => {});
  }, []);

  const doAssign = async () => {
    if (!assignTarget || !assignOfficerId) return;
    await api.post(`/admin/reports/${assignTarget.id}/assign`, { officer_id: assignOfficerId });
    setAssignTarget(null);
    setAssignOfficerId("");
    load();
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));
  const setF = (k: keyof typeof filters) => (e: { target: { value: string } }) => {
    setFilters({ ...filters, [k]: e.target.value });
    setPage(1);
  };

  return (
    <RoleShell title={t("admin.reportsTitle")} subtitle={t("admin.subtitle")} items={items}>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input className={`${selectCls} min-w-52 flex-1`} placeholder={t("common.searchPlaceholder")} value={filters.q} onChange={setF("q")} />
          <select className={selectCls} value={filters.status} onChange={setF("status")}>
            <option value="">{t("common.status")}: {t("common.all")}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`reports.statuses.${s}`)}</option>)}
          </select>
          <select className={selectCls} value={filters.category} onChange={setF("category")}>
            <option value="">{t("reports.category")}: {t("common.all")}</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>)}
          </select>
          <select className={selectCls} value={filters.priority} onChange={setF("priority")}>
            <option value="">{t("reports.priority")}: {t("common.all")}</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`reports.priorities.${p}`)}</option>)}
          </select>
          <select className={selectCls} value={filters.district_id} onChange={setF("district_id")}>
            <option value="">{t("reports.district")}: {t("common.all")}</option>
            {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>

        {data.items.length === 0 ? (
          <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
        ) : (
          <>
            <TableShell>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                  <Th>{t("reports.reportNumber")}</Th>
                  <Th>{t("reports.category")}</Th>
                  <Th>{t("reports.description")}</Th>
                  <Th>{t("reports.district")}</Th>
                  <Th>{t("reports.assignedTo")}</Th>
                  <Th>{t("reports.priority")}</Th>
                  <Th>{t("common.status")}</Th>
                  <Th>{t("common.actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                    <Td className="font-mono font-semibold text-navy-700 dark:text-navy-300">
                      <Link to={`/reports/${r.id}`} className="hover:underline">{r.report_number}</Link>
                    </Td>
                    <Td><CategoryLabel category={r.category} /></Td>
                    <Td className="max-w-52 truncate">{r.description}</Td>
                    <Td>{r.district_name ?? "вЂ”"}</Td>
                    <Td>{r.assigned_officer_name ?? <span className="text-slate-400">{t("admin.unassigned")}</span>}</Td>
                    <Td><PriorityBadge priority={r.priority} /></Td>
                    <Td><StatusBadge status={r.status} /></Td>
                    <Td>
                      <button onClick={() => { setAssignTarget(r); setAssignOfficerId(""); }} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">
                        {t("admin.assignTo")}
                      </button>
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

      {assignTarget && (
        <Modal title={`${t("admin.assignTo")} вЂ” ${assignTarget.report_number}`} onClose={() => setAssignTarget(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">{assignTarget.description.slice(0, 140)}вЂ¦</p>
            <select className={`${selectCls} w-full`} value={assignOfficerId} onChange={(e) => setAssignOfficerId(e.target.value)}>
              <option value="">вЂ”</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name} (@{o.username}){o.district_name ? ` вЂ” ${o.district_name}` : ""}</option>
              ))}
            </select>
            <div className="flex gap-3">
              <PrimaryButton onClick={doAssign} disabled={!assignOfficerId}>{t("admin.assign")}</PrimaryButton>
              <button onClick={() => setAssignTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800">
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </RoleShell>
  );
}
