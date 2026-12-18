import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { api } from "../api/client";
import { Card } from "../components/StatCard";
import { Field, FormError, Input, PrimaryButton } from "../components/ui";
import { usePreferences } from "../context/PreferencesContext";
import { District } from "../types";

const CATEGORIES = ["MEDICAL", "FIRE", "CRIME", "TRAFFIC", "HAZMAT", "OTHER"] as const;

export function ReportFormPage() {
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [districts, setDistricts] = useState<District[]>([]);
  const [form, setForm] = useState({ category: "OTHER", description: "", location_text: "", district_id: "" });
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get<District[]>("/districts").then((r) => setDistricts(r.data)).catch(() => {});
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (form.description.trim().length < 10) {
      setError(t("reports.description") + ": min 10");
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("category", form.category);
      fd.append("description", form.description);
      if (form.location_text) fd.append("location_text", form.location_text);
      if (form.district_id) fd.append("district_id", form.district_id);
      photos.slice(0, 5).forEach((p) => fd.append("photos", p));
      await api.post("/reports", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setSuccess(t("reports.submitSuccess"));
      setForm({ category: "OTHER", description: "", location_text: "", district_id: "" });
      setPhotos([]);
      setTimeout(() => navigate("/reports"), 1200);
    } catch (err) {
      setError(axios.isAxiosError(err) ? String(err.response?.data?.detail ?? t("common.errorGeneric")) : t("common.errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const selectCls =
    "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

  return (
    <div className="mx-auto max-w-2xl">
      <Card title={t("reports.newReport")}>
        <form onSubmit={onSubmit} className="space-y-5">
          {error && <FormError message={error} />}
          {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">{success}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("reports.category")}>
              <select className={selectCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>
                ))}
              </select>
            </Field>
            <Field label={t("reports.district")}>
              <select className={selectCls} value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">—</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("reports.description")}>
            <textarea
              className={`${selectCls} min-h-32`}
              required
              minLength={10}
              placeholder={t("reports.description")}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <Field label={t("reports.location")}>
            <Input placeholder={t("reports.location")} value={form.location_text} onChange={(e) => setForm({ ...form, location_text: e.target.value })} />
          </Field>
          <Field label={t("reports.photos")}>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-navy-700 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-navy-800 dark:text-slate-300"
              onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 5))}
            />
            <span className="mt-1 block text-xs text-slate-400">{photos.length}/5 · JPG, PNG, WebP · max 8 MB each</span>
          </Field>
          <PrimaryButton type="submit" loading={loading}>{t("reports.submitReport")}</PrimaryButton>
        </form>
      </Card>
    </div>
  );
}
