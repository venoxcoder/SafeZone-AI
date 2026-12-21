import { FormEvent, useCallback, useEffect, useState } from "react";
import axios from "axios";
import { api } from "../../api/client";
import { RoleShell, navIcon, NavItem } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { Field, FormError, Input, PrimaryButton } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { usePreferences } from "../../context/PreferencesContext";
import { District, fmtDate, UserAdmin, UserList } from "../../types";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";
const selectCls = inputCls;

const ADMIN_NAV: (t: (k: string) => string) => NavItem[] = (t) => [
  { to: "/admin", label: t("nav.analytics"), icon: navIcon("M3 3v18h18M7 14l4-4 4 4 5-6") },
  { to: "/map", label: t("nav.map"), icon: navIcon("M12 21s-7-5.1-7-11a7 7 0 1114 0c0 5.9-7 11-7 11z") },
  { to: "/admin/emergency", label: t("nav.emergency"), icon: navIcon("M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z") },
  { to: "/admin/geo", label: t("nav.geoData"), icon: navIcon("M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7") },
  { to: "/admin/users", label: t("nav.users"), icon: navIcon("M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75") },
  { to: "/admin/officers", label: t("nav.officers"), icon: navIcon("M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z") },
  { to: "/admin/reports", label: t("nav.reports"), icon: navIcon("M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6") },
  { to: "/admin/districts", label: t("nav.districts"), icon: navIcon("M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0zM12 13a3 3 0 100-6 3 3 0 000 6z") },
  { to: "/admin/audit", label: t("nav.auditLog"), icon: navIcon("M12 8v4l3 3M3 12a9 9 0 1118 0 9 9 0 01-18 0z") },
  { to: "/settings", label: t("nav.settings"), icon: navIcon("M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z") },
];

export function adminNav(t: (k: string) => string): NavItem[] {
  return ADMIN_NAV(t);
}

export function AdminUsersPage() {
  const { t, locale } = usePreferences();
  const items = adminNav(t);
  const [data, setData] = useState<UserList>({ items: [], total: 0, page: 1, page_size: 20 });
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [isActive, setIsActive] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [roleTarget, setRoleTarget] = useState<UserAdmin | null>(null);
  const [newRole, setNewRole] = useState("");
  const [roleSaving, setRoleSaving] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [form, setForm] = useState({ full_name: "", email: "", username: "", password: "", district_id: "", badge_number: "", phone: "" });
  const [districts, setDistricts] = useState<District[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .get<UserList>("/admin/users", {
        params: {
          search: search || undefined,
          role: role || undefined,
          is_active: isActive === "" ? undefined : isActive === "true",
          page,
          page_size: 20,
        },
      })
      .then((r) => setData(r.data))
      .catch(() => {});
  }, [search, role, isActive, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get<District[]>("/admin/districts").then((r) => setDistricts(r.data)).catch(() => {});
  }, []);

  const createOfficer = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        full_name: form.full_name,
        email: form.email,
        username: form.username,
        district_id: form.district_id || null,
        badge_number: form.badge_number || null,
        phone: form.phone || null,
      };
      if (form.password) payload.password = form.password;
      const { data } = await api.post("/admin/officers", payload);
      setShowCreate(false);
      setForm({ full_name: "", email: "", username: "", password: "", district_id: "", badge_number: "", phone: "" });
      if (data.temp_password) {
        setTempPassword(data.temp_password);
        setNotice(t("admin.tempPasswordNotice"));
      } else {
        setNotice(t("admin.officerCreated"));
      }
      load();
    } catch (err) {
      setError(axios.isAxiosError(err) ? String(err.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: UserAdmin) => {
    if (!confirm(u.is_active ? t("admin.deactivateConfirm") : t("admin.activateConfirm"))) return;
    await api.patch(`/admin/users/${u.id}`, { is_active: !u.is_active });
    load();
  };

  const changeRole = async () => {
    if (!roleTarget || !newRole || newRole === roleTarget.role) return;
    setRoleSaving(true);
    try {
      await api.patch(`/admin/users/${roleTarget.id}/role`, { role: newRole });
      setRoleTarget(null);
      setNewRole("");
      setNotice(t("admin.roleUpdated"));
      load();
    } catch (err) {
      setError(axios.isAxiosError(err) ? String(err.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setRoleSaving(false);
    }
  };

  const resetPw = async (u: UserAdmin) => {
    if (!confirm(t("common.resetPassword") + "?")) return;
    const { data } = await api.post(`/admin/users/${u.id}/reset-password`);
    setTempPassword(data.temp_password);
    setNotice(t("admin.resetDone"));
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <RoleShell title={t("admin.usersTitle")} subtitle={t("admin.subtitle")} items={items}>
      <div className="space-y-4">
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            {notice}
            {tempPassword && <div className="mt-2 font-mono text-base font-bold">{tempPassword}</div>}
            <button className="mt-2 text-xs underline" onClick={() => { setNotice(""); setTempPassword(""); }}>{t("common.close")}</button>
          </div>
        )}

        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <input className={`${inputCls} min-w-52 flex-1`} placeholder={t("common.searchPlaceholder")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select className={selectCls} value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
              <option value="">{t("common.role")}: {t("common.all")}</option>
              <option value="CITIZEN">{t("dashboard.roles.CITIZEN")}</option>
              <option value="OFFICER">{t("dashboard.roles.OFFICER")}</option>
              <option value="ADMIN">{t("dashboard.roles.ADMIN")}</option>
            </select>
            <select className={selectCls} value={isActive} onChange={(e) => { setIsActive(e.target.value); setPage(1); }}>
              <option value="">{t("admin.accountStatus")}: {t("common.all")}</option>
              <option value="true">{t("admin.active")}</option>
              <option value="false">{t("admin.inactive")}</option>
            </select>
            <PrimaryButton type="button" onClick={() => setShowCreate(true)}>{t("admin.createOfficer")}</PrimaryButton>
          </div>

          {data.items.length === 0 ? (
            <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
          ) : (
            <>
              <TableShell>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                    <Th>{t("admin.fullName")}</Th>
                    <Th>{t("admin.username")}</Th>
                    <Th>{t("common.email")}</Th>
                    <Th>{t("common.role")}</Th>
                    <Th>{t("admin.accountStatus")}</Th>
                    <Th>{t("admin.registeredAt")}</Th>
                    <Th>{t("common.actions")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                      <Td className="font-medium text-navy-900 dark:text-white">{u.full_name}</Td>
                      <Td className="text-slate-500 dark:text-slate-400">@{u.username}</Td>
                      <Td>{u.email}</Td>
                      <Td>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          u.role === "ADMIN" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          : u.role === "OFFICER" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                        }`}>{u.role}</span>
                      </Td>
                      <Td>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${u.is_active ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>
                          {u.is_active ? t("admin.active") : t("admin.inactive")}
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap text-slate-500 dark:text-slate-400">{fmtDate(u.created_at, locale)}</Td>
                      <Td>
                        <div className="flex gap-2">
                          <button onClick={() => toggleActive(u)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">
                            {u.is_active ? t("common.deactivate") : t("common.activate")}
                          </button>
                          <button onClick={() => resetPw(u)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">
                            {t("common.resetPassword")}
                          </button>
                          <button onClick={() => { setRoleTarget(u); setNewRole(u.role); setError(""); }} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">
                            {t("admin.changeRole")}
                          </button>
                        </div>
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
      </div>

      {roleTarget && (
        <Modal title={t("admin.changeRole")} onClose={() => setRoleTarget(null)}>
          <div className="space-y-4">
            <FormError message={error} />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {roleTarget.full_name} <span className="text-slate-400">(@{roleTarget.username})</span>
            </p>
            <Field label={t("common.role")}>
              <select className={inputCls} value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                <option value="CITIZEN">{t("dashboard.roles.CITIZEN")}</option>
                <option value="OFFICER">{t("dashboard.roles.OFFICER")}</option>
                <option value="ADMIN">{t("dashboard.roles.ADMIN")}</option>
              </select>
            </Field>
            <div className="flex gap-2">
              <PrimaryButton type="button" loading={roleSaving} onClick={changeRole}>{t("common.save")}</PrimaryButton>
              <button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-navy-700" onClick={() => setRoleTarget(null)}>{t("common.cancel")}</button>
            </div>
          </div>
        </Modal>
      )}

      {showCreate && (
        <Modal title={t("admin.createOfficer")} onClose={() => setShowCreate(false)}>
          <form onSubmit={createOfficer} className="space-y-4">
            <FormError message={error} />
            <Field label={t("admin.fullName")}><Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label={t("common.email")}><Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label={t("admin.username")}><Input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
            <Field label={`${t("fields.password")} (${t("common.optional")})`}>
              <Input type="password" placeholder={t("common.optional")} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <Field label={t("reports.district")}>
              <select className={inputCls} value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">—</option>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("admin.badgeNumber")}><Input value={form.badge_number} onChange={(e) => setForm({ ...form, badge_number: e.target.value })} /></Field>
              <Field label={t("admin.phone")}><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            </div>
            <PrimaryButton type="submit" loading={saving}>{t("common.create")}</PrimaryButton>
          </form>
        </Modal>
      )}
    </RoleShell>
  );
}
