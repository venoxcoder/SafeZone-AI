import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import { api, fileUrl } from "../api/client";
import { CategoryLabel, PriorityBadge, StatusBadge } from "../components/Badges";
import { Card, StatCard } from "../components/StatCard";
import { Field, FormError, PrimaryButton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate, ReportDetail, UserAdmin } from "../types";

const STATUSES = ["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t, locale } = usePreferences();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  // officer action state
  const [newStatus, setNewStatus] = useState("");
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // admin assign state
  const [officers, setOfficers] = useState<UserAdmin[]>([]);
  const [assignId, setAssignId] = useState("");

  const load = async () => {
    try {
      const { data } = await api.get<ReportDetail>(`/reports/${id}`);
      setReport(data);
    } catch (e) {
      setError(axios.isAxiosError(e) ? (e.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      api.get<UserAdmin[]>("/admin/officers").then((r) => setOfficers(r.data)).catch(() => {});
    }
  }, [user?.role]);

  if (loading) return <div className="py-20 text-center text-slate-500 dark:text-slate-400">{t("common.loading")}</div>;
  if (!report) return <FormError message={error || t("common.errorGeneric")} />;

  const isOfficer = user?.role === "OFFICER";
  const isAdmin = user?.role === "ADMIN";
  const canUpdate = isOfficer && report.assigned_officer_id === user?.id;
  const canAccept = isOfficer && report.assigned_officer_id === null;
  const canAssign = isAdmin;

  const accept = async () => {
    setBusy(true);
    setActionMsg("");
    try {
      await api.post(`/officer/reports/${report.id}/accept`);
      await load();
    } catch (e) {
      setActionMsg(axios.isAxiosError(e) ? String(e.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const submitUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newStatus && !note && !resolution) return;
    setBusy(true);
    setActionMsg("");
    try {
      await api.patch(`/officer/reports/${report.id}`, {
        status: newStatus || undefined,
        note: note || undefined,
        resolution: resolution || undefined,
      });
      setNewStatus("");
      setNote("");
      setResolution("");
      await load();
    } catch (err) {
      setActionMsg(axios.isAxiosError(err) ? String(err.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const assign = async () => {
    if (!assignId) return;
    setBusy(true);
    try {
      await api.post(`/admin/reports/${report.id}/assign`, { officer_id: assignId });
      setAssignId("");
      await load();
    } catch {
      setActionMsg(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to={user?.role === "OFFICER" ? "/officer/reports" : user?.role === "ADMIN" ? "/admin/reports" : "/reports"} className="text-sm font-medium text-navy-600 hover:text-navy-800 dark:text-navy-300">
          ← {t("common.back")}
        </Link>
        <div className="flex items-center gap-3">
          <StatusBadge status={report.status} />
          <PriorityBadge priority={report.priority} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("reports.reportNumber")} value={report.report_number} />
        <StatCard label={t("reports.category")} value={<CategoryLabel category={report.category} />} />
        <StatCard label={t("reports.assignedTo")} value={report.assigned_officer_name ?? t("admin.unassigned")} />
        <StatCard label={t("reports.district")} value={report.district_name ?? "—"} />
      </div>

      {actionMsg && <FormError message={actionMsg} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={t("reports.reportDetails")}>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.description")}</dt>
                <dd className="mt-1 whitespace-pre-wrap text-navy-900 dark:text-slate-100">{report.description}</dd>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.location")}</dt>
                  <dd className="mt-1 text-navy-900 dark:text-slate-100">{report.location_text ?? "—"}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.submittedAt")}</dt>
                  <dd className="mt-1 text-navy-900 dark:text-slate-100">{fmtDate(report.created_at, locale)}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.citizen")}</dt>
                  <dd className="mt-1 text-navy-900 dark:text-slate-100">{report.citizen_name ?? "—"}</dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.aiCategory")}</dt>
                  <dd className="mt-1 text-navy-900 dark:text-slate-100">
                    {report.ai_category ? <CategoryLabel category={report.ai_category} /> : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.aiPriority")}</dt>
                  <dd className="mt-1">{report.ai_priority ? <PriorityBadge priority={report.ai_priority} /> : "—"}</dd>
                </div>
                {report.resolution && (
                  <div className="sm:col-span-2">
                    <dt className="font-medium text-slate-500 dark:text-slate-400">{t("reports.resolution")}</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-navy-900 dark:text-slate-100">{report.resolution}</dd>
                  </div>
                )}
              </div>
            </dl>
          </Card>

          {report.photo_urls.length > 0 && (
            <Card title={t("reports.photos")}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {report.photo_urls.map((url) => (
                  <a key={url} href={fileUrl(url)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 dark:border-navy-700">
                    <img src={fileUrl(url)} alt="" className="h-40 w-full object-cover transition hover:scale-105" />
                  </a>
                ))}
              </div>
            </Card>
          )}

          {(isOfficer || isAdmin) && report.notes.length > 0 && (
            <Card title={t("reports.internalNotes")}>
              <ul className="space-y-3">
                {report.notes.map((n) => (
                  <li key={n.id} className="rounded-xl bg-slate-50 p-4 dark:bg-navy-950/60">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {n.author_name} · {fmtDate(n.created_at, locale)}
                    </div>
                    <p className="mt-1 text-sm text-navy-900 dark:text-slate-100">{n.body}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={t("reports.history")}>
            <ul className="space-y-2 text-sm">
              {report.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2 last:border-0 dark:border-navy-800">
                  <span className="text-slate-500 dark:text-slate-400">{fmtDate(h.created_at, locale)}</span>
                  <span className="font-medium text-navy-900 dark:text-slate-100">
                    {h.old_status ? `${t(`reports.statuses.${h.old_status}`)} → ` : ""}
                    {t(`reports.statuses.${h.new_status}`)}
                  </span>
                  {h.changed_by_name && <span className="text-xs text-slate-400">({h.changed_by_name})</span>}
                  {h.note && <span className="text-xs text-slate-500 dark:text-slate-400">— {h.note}</span>}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          {canAccept && (
            <Card>
              <PrimaryButton loading={busy} onClick={accept}>{t("reports.accept")}</PrimaryButton>
            </Card>
          )}

          {canAssign && (
            <Card title={t("admin.assignTo")}>
              <div className="space-y-3">
                <select
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-slate-100"
                  value={assignId}
                  onChange={(e) => setAssignId(e.target.value)}
                >
                  <option value="">{t("common.all")}</option>
                  {officers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.full_name} (@{o.username})
                    </option>
                  ))}
                </select>
                <PrimaryButton loading={busy} onClick={assign} disabled={!assignId}>{t("admin.assign")}</PrimaryButton>
              </div>
            </Card>
          )}

          {canUpdate && (
            <Card title={t("reports.changeStatus")}>
              <form onSubmit={submitUpdate} className="space-y-3">
                <Field label={t("common.status")}>
                  <select
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-slate-100"
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                  >
                    <option value="">{t("reports.currentStatus")}: {t(`reports.statuses.${report.status}`)}</option>
                    {STATUSES.filter((s) => s !== report.status).map((s) => (
                      <option key={s} value={s}>{t(`reports.statuses.${s}`)}</option>
                    ))}
                  </select>
                </Field>
                <Field label={t("reports.addNote")}>
                  <textarea
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-slate-100"
                    rows={2}
                    placeholder={t("reports.notePlaceholder")}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
                <Field label={t("reports.resolution")}>
                  <textarea
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 dark:text-slate-100"
                    rows={2}
                    placeholder={t("reports.resolutionPlaceholder")}
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                  />
                </Field>
                <PrimaryButton type="submit" loading={busy} disabled={!newStatus && !note && !resolution}>
                  {t("common.save")}
                </PrimaryButton>
              </form>
            </Card>
          )}

          {report.assignments.length > 0 && (
            <Card title={t("admin.assigned")}>
              <ul className="space-y-2 text-sm">
                {report.assignments.map((a) => (
                  <li key={a.id} className="text-navy-900 dark:text-slate-200">
                    {a.officer_name} <span className="text-xs text-slate-400">· {fmtDate(a.created_at, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
