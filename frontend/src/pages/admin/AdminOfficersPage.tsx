import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { adminNav } from "./AdminUsersPage";
import { RoleShell } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { Field, Input, PrimaryButton } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { usePreferences } from "../../context/PreferencesContext";
import { District, UserAdmin } from "../../types";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

export function AdminOfficersPage() {
  const { t } = usePreferences();
  const items = adminNav(t);
  const [officers, setOfficers] = useState<UserAdmin[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [editing, setEditing] = useState<UserAdmin | null>(null);
  const [form, setForm] = useState({ district_id: "", badge_number: "", phone: "" });
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    api.get<UserAdmin[]>("/admin/officers").then((r) => setOfficers(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    api.get<District[]>("/admin/districts").then((r) => setDistricts(r.data)).catch(() => {});
  }, [load]);

  const openEdit = (o: UserAdmin) => {
    setEditing(o);
    setForm({ district_id: o.district_id ?? "", badge_number: o.badge_number ?? "", phone: o.phone ?? "" });
  };

  const save = async () => {
    if (!editing) return;
    await api.patch(`/admin/officers/${editing.id}`, {
      district_id: form.district_id || null,
      badge_number: form.badge_number || null,
      phone: form.phone || null,
    });
    setEditing(null);
    setNotice(t("common.save") + " ✓");
    load();
  };

  const toggleActive = async (o: UserAdmin) => {
    if (!confirm(o.is_active ? t("admin.deactivateConfirm") : t("admin.activateConfirm"))) return;
    await api.patch(`/admin/users/${o.id}`, { is_active: !o.is_active });
    load();
  };

  const resetPw = async (o: UserAdmin) => {
    if (!confirm(t("common.resetPassword") + "?")) return;
    const { data } = await api.post(`/admin/users/${o.id}/reset-password`);
    setNotice(`${t("admin.resetDone")} ${data.temp_password}`);
  };

  return (
    <RoleShell title={t("admin.officersTitle")} subtitle={t("admin.subtitle")} items={items}>
      <div className="space-y-4">
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            {notice}
            <button className="ml-2 text-xs underline" onClick={() => setNotice("")}>{t("common.close")}</button>
          </div>
        )}
        <Card>
          {officers.length === 0 ? (
            <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
          ) : (
            <TableShell>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                  <Th>{t("admin.fullName")}</Th>
                  <Th>{t("admin.username")}</Th>
                  <Th>{t("reports.district")}</Th>
                  <Th>{t("admin.badgeNumber")}</Th>
                  <Th>{t("admin.phone")}</Th>
                  <Th>{t("admin.assignedReports")}</Th>
                  <Th>{t("admin.accountStatus")}</Th>
                  <Th>{t("common.actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {officers.map((o) => (
                  <tr key={o.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                    <Td className="font-medium text-navy-900 dark:text-white">{o.full_name}</Td>
                    <Td className="text-slate-500 dark:text-slate-400">@{o.username}</Td>
                    <Td>{o.district_name ?? "—"}</Td>
                    <Td>{o.badge_number ?? "—"}</Td>
                    <Td>{o.phone ?? "—"}</Td>
                    <Td className="font-semibold">{o.assigned_reports}</Td>
                    <Td>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${o.is_active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>
                        {o.is_active ? t("admin.active") : t("admin.inactive")}
                      </span>
                    </Td>
                    <Td>
                      <div className="flex gap-2">
                        <button onClick={() => openEdit(o)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">{t("common.edit")}</button>
                        <button onClick={() => toggleActive(o)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">
                          {o.is_active ? t("common.deactivate") : t("common.activate")}
                        </button>
                        <button onClick={() => resetPw(o)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">{t("common.resetPassword")}</button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </Card>
      </div>

      {editing && (
        <Modal title={`${t("common.edit")} — ${editing.full_name}`} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <Field label={t("reports.district")}>
              <select className={inputCls} value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">—</option>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label={t("admin.badgeNumber")}><Input value={form.badge_number} onChange={(e) => setForm({ ...form, badge_number: e.target.value })} /></Field>
            <Field label={t("admin.phone")}><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <PrimaryButton onClick={save}>{t("common.save")}</PrimaryButton>
          </div>
        </Modal>
      )}
    </RoleShell>
  );
}
