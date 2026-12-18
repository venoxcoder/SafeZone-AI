import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { adminNav } from "./AdminUsersPage";
import { RoleShell } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { usePreferences } from "../../context/PreferencesContext";
import { AuditList } from "../../types";
import { fmtDate } from "../../types";

const selectCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

export function AdminAuditPage() {
  const { t, locale } = usePreferences();
  const items = adminNav(t);
  const [data, setData] = useState<AuditList>({ items: [], total: 0, page: 1, page_size: 50 });
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    api.get<AuditList>("/admin/audit-logs", { params: { action: action || undefined, page, page_size: 50 } })
      .then((r) => setData(r.data))
      .catch(() => {});
  }, [action, page]);

  useEffect(() => {
    load();
  }, [load]);

  const actions = [...new Set(data.items.map((i) => i.action))];
  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <RoleShell title={t("admin.auditTitle")} subtitle={t("admin.subtitle")} items={items}>
      <Card>
        <div className="mb-4 flex items-center gap-3">
          <label className="text-sm font-medium text-slate-600 dark:text-slate-300">{t("admin.filterByAction")}</label>
          <select className={selectCls} value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">{t("common.all")}</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        {data.items.length === 0 ? (
          <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
        ) : (
          <>
            <TableShell>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                  <Th>{t("admin.auditTime")}</Th>
                  <Th>{t("admin.auditActor")}</Th>
                  <Th>{t("admin.auditAction")}</Th>
                  <Th>{t("admin.auditEntity")}</Th>
                  <Th>{t("admin.auditDetails")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                    <Td className="whitespace-nowrap text-slate-500 dark:text-slate-400">{fmtDate(a.created_at, locale)}</Td>
                    <Td>{a.actor_name ?? "—"}</Td>
                    <Td><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-navy-800">{a.action}</code></Td>
                    <Td className="text-slate-500 dark:text-slate-400">{a.entity_type ?? "—"} {a.entity_id ? `#${a.entity_id.slice(0, 8)}` : ""}</Td>
                    <Td className="max-w-64 truncate font-mono text-xs text-slate-500 dark:text-slate-400">{a.details ? JSON.stringify(a.details) : "—"}</Td>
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
