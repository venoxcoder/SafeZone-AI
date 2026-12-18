import { FormEvent, useCallback, useEffect, useState } from "react";
import axios from "axios";
import { api } from "../../api/client";
import { adminNav } from "./AdminUsersPage";
import { RoleShell } from "../../components/RoleShell";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { Field, FormError, Input, PrimaryButton } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { usePreferences } from "../../context/PreferencesContext";
import { District } from "../../types";

export function AdminDistrictsPage() {
  const { t } = usePreferences();
  const items = adminNav(t);
  const [districts, setDistricts] = useState<District[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", code: "" });
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<District | null>(null);

  const load = useCallback(() => {
    api.get<District[]>("/admin/districts").then((r) => setDistricts(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/admin/districts", form);
      setShowAdd(false);
      setForm({ name: "", code: "" });
      load();
    } catch (err) {
      setError(axios.isAxiosError(err) ? String(err.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    await api.patch(`/admin/districts/${editing.id}`, { name: editing.name, code: editing.code });
    setEditing(null);
    load();
  };

  return (
    <RoleShell title={t("admin.districtsTitle")} subtitle={t("admin.subtitle")} items={items}>
      <Card>
        <div className="mb-4 flex justify-end">
          <PrimaryButton type="button" onClick={() => setShowAdd(true)}>{t("admin.addDistrict")}</PrimaryButton>
        </div>
        {districts.length === 0 ? (
          <p className="py-10 text-center text-slate-500 dark:text-slate-400">{t("common.noData")}</p>
        ) : (
          <TableShell>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-navy-800 dark:bg-navy-950/50">
                <Th>{t("admin.districtName")}</Th>
                <Th>{t("admin.districtCode")}</Th>
                <Th>{t("common.actions")}</Th>
              </tr>
            </thead>
            <tbody>
              {districts.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-navy-800 dark:hover:bg-navy-950/40">
                  <Td className="font-medium text-navy-900 dark:text-white">{d.name}</Td>
                  <Td className="font-mono">{d.code}</Td>
                  <Td>
                    <button onClick={() => setEditing(d)} className="text-xs font-medium text-navy-600 hover:underline dark:text-navy-300">{t("common.edit")}</button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </Card>

      {showAdd && (
        <Modal title={t("admin.addDistrict")} onClose={() => setShowAdd(false)}>
          <form onSubmit={create} className="space-y-4">
            <FormError message={error} />
            <Field label={t("admin.districtName")}><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t("admin.districtCode")}><Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field>
            <PrimaryButton type="submit">{t("common.create")}</PrimaryButton>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title={t("common.edit")} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <Field label={t("admin.districtName")}><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label={t("admin.districtCode")}><Input value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value })} /></Field>
            <PrimaryButton onClick={saveEdit}>{t("common.save")}</PrimaryButton>
          </div>
        </Modal>
      )}
    </RoleShell>
  );
}
