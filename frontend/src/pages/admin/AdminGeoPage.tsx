import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { Modal } from "../../components/Modal";
import { usePreferences } from "../../context/PreferencesContext";
import { fmtDate } from "../../types";
import type { District, GeoBoundaries, InspectorBrief, MahallaContact, MapPoi, NewsEventAdmin, PreventionInspector } from "../../types";
import { adminNav } from "./AdminUsersPage";
import { RoleShell } from "../../components/RoleShell";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";
const btnCls =
  "pressable rounded-lg bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50";

interface MahallaAdmin {
  id: string;
  name: string;
  district_id: string;
  district_name: string | null;
  region: string | null;
  has_boundary: boolean;
  official_color: string | null;
  official_note: string | null;
  ai_color: string;
  ai_score: number;
  officer_color: string | null;
  assessment_status: string | null;
  has_discrepancy: boolean;
  territory_officer_id: string | null;
  territory_officer_name: string | null;
  contacts_count: number;
  status?: string;
  last_verified_at?: string | null;
  inspectors_count?: number;
  inspectors?: InspectorBrief[];
  official_address?: string | null;
  chairman_name?: string | null;
  official_phone?: string | null;
  working_hours?: string | null;
  is_active?: boolean;
  geometry?: unknown;
  contacts?: MahallaContact[];
}

interface Assessment {
  id: string;
  mahalla_id: string;
  officer_name: string | null;
  color: string;
  explanation: string;
  problems: unknown[];
  status: string;
  is_current: boolean;
  created_at: string | null;
}

interface Discrepancy {
  mahalla_id: string;
  mahalla_name: string;
  district_name: string | null;
  ai_color: string;
  ai_score: number;
  officer_color: string;
  assessment_id: string;
  officer_name: string | null;
  created_at: string | null;
}

const COLOR_HEX: Record<string, string> = { GREEN: "#16a34a", YELLOW: "#d97706", RED: "#dc2626" };
const COLOR_DOT: Record<string, string> = { GREEN: "bg-emerald-500", YELLOW: "bg-amber-500", RED: "bg-red-500" };

function ColorDot({ color }: { color: string | null }) {
  if (!color) return <span className="text-slate-300">—</span>;
  return <span className={`inline-block h-3 w-3 rounded-full ${COLOR_DOT[color] ?? "bg-slate-400"}`} title={color} />;
}

export function AdminGeoPage() {
  const { t, locale } = usePreferences();
  const [tab, setTab] = useState<"mahallas" | "discrepancies" | "assessments" | "pois" | "news" | "inspectors">("mahallas");
  const [inspectors, setInspectors] = useState<PreventionInspector[]>([]);
  const [inspOpen, setInspOpen] = useState(false);
  const [editingInsp, setEditingInsp] = useState<PreventionInspector | null>(null);
  const [inspSaving, setInspSaving] = useState(false);
  const [inspForm, setInspForm] = useState({
    full_name: "", position: "", photo_url: "", official_work_phone: "", official_work_email: "",
    office_address: "", reception_schedule: "", responsibilities: "", appointment_information: "",
    status: "UNVERIFIED", mahalla_ids: [] as string[],
  });
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importDistrict, setImportDistrict] = useState("");
  const [importResult, setImportResult] = useState<string>("");
  const [pois, setPois] = useState<MapPoi[]>([]);
  const [poiForm, setPoiForm] = useState({ name: "", category: "OTHER", latitude: "", longitude: "", address: "", phone: "", description: "", is_active: true });
  const [editingPoi, setEditingPoi] = useState<MapPoi | null>(null);
  const [poiOpen, setPoiOpen] = useState(false);
  const [poiSaving, setPoiSaving] = useState(false);
  const [mahallas, setMahallas] = useState<MahallaAdmin[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [q, setQ] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");
  const [detail, setDetail] = useState<MahallaAdmin | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ name: "", district_id: "", region: "", official_color: "", official_note: "", geometry: "", official_address: "", chairman_name: "", official_phone: "", working_hours: "" });
  const [contactForm, setContactForm] = useState({ kind: "SERVICE", name: "", phone: "", address: "", hours: "" });
  const [discrepancies, setDiscrepancies] = useState<Discrepancy[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessFilter, setAssessFilter] = useState("PENDING");
  const [msg, setMsg] = useState("");
  const [news, setNews] = useState<NewsEventAdmin[]>([]);
  const [newsStatusFilter, setNewsStatusFilter] = useState("");
  const [newsOpen, setNewsOpen] = useState(false);
  const [editingNews, setEditingNews] = useState<NewsEventAdmin | null>(null);
  const [newsSaving, setNewsSaving] = useState(false);
  const [newsForm, setNewsForm] = useState({
    title: "", description: "", source_name: "", source_url: "",
    source_reliability: "MEDIUM", category: "OTHER",
    occurred_at: "", latitude: "", longitude: "", district_id: "", region_id: "",
  });
  const [geoDistricts, setGeoDistricts] = useState<{ id: string; name: string; region: string | null }[]>([]);
  const [geoRegions, setGeoRegions] = useState<{ id: string; name: string }[]>([]);

  const loadMahallas = useCallback(() => {
    const params: Record<string, string> = {};
    if (q) params.q = q;
    if (districtFilter) params.district_id = districtFilter;
    api.get<MahallaAdmin[]>("/admin/mahallas", { params }).then((r) => setMahallas(r.data)).catch(() => {});
  }, [q, districtFilter]);
  useEffect(loadMahallas, [loadMahallas]);
  useEffect(() => { api.get<District[]>("/districts").then((r) => setDistricts(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    if (tab === "discrepancies") api.get<Discrepancy[]>("/admin/discrepancies").then((r) => setDiscrepancies(r.data)).catch(() => {});
    if (tab === "assessments") {
      const params: Record<string, string> = {};
      if (assessFilter) params.status = assessFilter;
      api.get<Assessment[]>("/admin/assessments", { params }).then((r) => setAssessments(r.data)).catch(() => {});
    }
    if (tab === "pois") {
      api.get<MapPoi[]>("/admin/pois", { params: { include_inactive: "true" } }).then((r) => setPois(r.data)).catch(() => {});
    }
    if (tab === "news") {
      const params: Record<string, string> = {};
      if (newsStatusFilter) params.status = newsStatusFilter;
      api.get<NewsEventAdmin[]>("/admin/news", { params }).then((r) => setNews(r.data)).catch(() => {});
    }
    if (tab === "inspectors") {
      api.get<PreventionInspector[]>("/admin/inspectors").then((r) => setInspectors(r.data)).catch(() => {});
    }
  }, [tab, assessFilter, newsStatusFilter]);

  useEffect(() => {
    api.get<GeoBoundaries>("/geo/boundaries").then((r) => {
      setGeoDistricts(r.data.districts.features.map((f) => ({
        id: String(f.properties.shapeID ?? ""),
        name: String(f.properties.shapeName ?? ""),
        region: (f.properties.region as string) ?? null,
      })).filter((d) => d.id));
      setGeoRegions(r.data.regions.features.map((f) => ({
        id: String(f.properties.shapeID ?? ""),
        name: String(f.properties.shapeName ?? ""),
      })).filter((r) => r.id));
    }).catch(() => {});
  }, []);

  const NEWS_STATUS_LABEL: Record<string, string> = {
    RAW: t("admin.newsStRaw"), ANALYZED: t("admin.newsStAnalyzed"),
    PENDING_REVIEW: t("admin.newsStPending"), VERIFIED: t("admin.newsStVerified"), REJECTED: t("admin.newsStRejected"),
  };
  const NEWS_STATUS_CLS: Record<string, string> = {
    RAW: "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300",
    ANALYZED: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
    PENDING_REVIEW: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
    VERIFIED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    REJECTED: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300",
  };

  const loadNews = () => {
    const params: Record<string, string> = {};
    if (newsStatusFilter) params.status = newsStatusFilter;
    api.get<NewsEventAdmin[]>("/admin/news", { params }).then((r) => setNews(r.data)).catch(() => {});
  };

  const openNewsCreate = () => {
    setEditingNews(null);
    setNewsForm({ title: "", description: "", source_name: "", source_url: "", source_reliability: "MEDIUM", category: "OTHER", occurred_at: "", latitude: "", longitude: "", district_id: "", region_id: "" });
    setNewsOpen(true);
  };
  const openNewsEdit = (n: NewsEventAdmin) => {
    setEditingNews(n);
    setNewsForm({
      title: n.title, description: n.description ?? "", source_name: n.source_name, source_url: n.source_url ?? "",
      source_reliability: n.source_reliability, category: n.category,
      occurred_at: n.occurred_at ? n.occurred_at.slice(0, 16) : "",
      latitude: n.latitude != null ? String(n.latitude) : "", longitude: n.longitude != null ? String(n.longitude) : "",
      district_id: n.district_id ?? "", region_id: n.region_id ?? "",
    });
    setNewsOpen(true);
  };
  const saveNews = async () => {
    setNewsSaving(true);
    const body: Record<string, unknown> = {
      title: newsForm.title, description: newsForm.description || null,
      source_name: newsForm.source_name, source_url: newsForm.source_url || null,
      source_reliability: newsForm.source_reliability, category: newsForm.category,
      occurred_at: newsForm.occurred_at ? new Date(newsForm.occurred_at).toISOString() : undefined,
      latitude: newsForm.latitude ? Number(newsForm.latitude) : null,
      longitude: newsForm.longitude ? Number(newsForm.longitude) : null,
      district_id: newsForm.district_id || null, region_id: newsForm.region_id || null,
    };
    try {
      if (editingNews) await api.patch(`/admin/news/${editingNews.id}`, body);
      else await api.post("/admin/news", body);
      setNewsOpen(false); setMsg(t("profile.profileSaved")); loadNews();
      window.dispatchEvent(new Event("sz:data-changed"));
    } catch {
      setMsg(t("common.errorGeneric"));
    } finally {
      setNewsSaving(false);
    }
  };
  const newsAction = async (id: string, action: "verify" | "reject") => {
    try {
      const reason = action === "reject" ? (prompt(t("admin.rejectReason")) ?? "") : undefined;
      await api.post(`/admin/news/${id}/${action}`, action === "reject" ? { reason } : {});
      setMsg(t("sos.actionDone")); loadNews();
      window.dispatchEvent(new Event("sz:data-changed"));
    } catch {
      setMsg(t("common.errorGeneric"));
    }
  };
  const [newsFetching, setNewsFetching] = useState(false);
  const fetchExternalNews = async () => {
    setNewsFetching(true);
    try {
      const r = await api.post<{ inserted: number }>("/admin/news/fetch", { verify: false, limit: 50 });
      setMsg(r.data.inserted > 0 ? `${r.data.inserted} — ${t("admin.fetchNewsDone")}` : t("admin.fetchNewsNone"));
      loadNews();
      window.dispatchEvent(new Event("sz:data-changed"));
    } catch {
      setMsg(t("common.errorGeneric"));
    } finally {
      setNewsFetching(false);
    }
  };

  const openPoiCreate = () => {
    setEditingPoi(null);
    setPoiForm({ name: "", category: "OTHER", latitude: "", longitude: "", address: "", phone: "", description: "", is_active: true });
    setPoiOpen(true);
  };
  const openPoiEdit = (p: MapPoi) => {
    setEditingPoi(p);
    setPoiForm({
      name: p.name, category: p.category,
      latitude: String(p.latitude), longitude: String(p.longitude),
      address: p.address ?? "", phone: p.phone ?? "", description: p.description ?? "",
      is_active: p.is_active,
    });
    setPoiOpen(true);
  };
  const savePoi = async () => {
    setPoiSaving(true);
    const body = {
      name: poiForm.name,
      category: poiForm.category,
      latitude: Number(poiForm.latitude),
      longitude: Number(poiForm.longitude),
      address: poiForm.address || null,
      phone: poiForm.phone || null,
      description: poiForm.description || null,
      is_active: poiForm.is_active,
    };
    try {
      if (editingPoi) await api.patch(`/admin/pois/${editingPoi.id}`, body);
      else await api.post("/admin/pois", body);
      setPoiOpen(false); setMsg(t("profile.profileSaved"));
      api.get<MapPoi[]>("/admin/pois", { params: { include_inactive: "true" } }).then((r) => setPois(r.data));
    } catch {
      setMsg(t("common.errorGeneric"));
    } finally {
      setPoiSaving(false);
    }
  };
  const deletePoi = async (id: string) => {
    if (!confirm(t("common.delete") + "?")) return;
    await api.delete(`/admin/pois/${id}`);
    api.get<MapPoi[]>("/admin/pois", { params: { include_inactive: "true" } }).then((r) => setPois(r.data));
  };

  const openDetail = async (id: string) => {
    const { data } = await api.get<MahallaAdmin>(`/admin/mahallas/${id}`);
    setDetail(data);
  };

  const openCreate = () => {
    setForm({ name: "", district_id: districts[0]?.id ?? "", region: "", official_color: "", official_note: "", geometry: "", official_address: "", chairman_name: "", official_phone: "", working_hours: "" });
    setDetail(null);
    setEditOpen(true);
  };
  const openEdit = (m: MahallaAdmin) => {
    setForm({
      name: m.name,
      district_id: m.district_id,
      region: m.region ?? "",
      official_color: m.official_color ?? "",
      official_note: m.official_note ?? "",
      geometry: m.geometry ? JSON.stringify(m.geometry) : "",
      official_address: m.official_address ?? "",
      chairman_name: m.chairman_name ?? "",
      official_phone: m.official_phone ?? "",
      working_hours: m.working_hours ?? "",
    });
    setEditOpen(true);
  };

  const saveMahalla = async () => {
    let geometry: unknown = null;
    if (form.geometry.trim()) {
      try { geometry = JSON.parse(form.geometry); } catch { setMsg(t("common.errorGeneric")); return; }
    }
    const body = {
      name: form.name,
      district_id: form.district_id,
      region: form.region || null,
      official_color: form.official_color || null,
      official_note: form.official_note || null,
      official_address: form.official_address || null,
      chairman_name: form.chairman_name || null,
      official_phone: form.official_phone || null,
      working_hours: form.working_hours || null,
      geometry,
    };
    try {
      if (detail) {
        await api.patch(`/admin/mahallas/${detail.id}`, body);
      } else {
        await api.post("/admin/mahallas", body);
      }
      setEditOpen(false); setMsg(t("profile.profileSaved")); loadMahallas();
      if (detail) openDetail(detail.id);
    } catch {
      setMsg(t("common.errorGeneric"));
    }
  };

  const addContact = async () => {
    if (!detail) return;
    try {
      await api.post(`/admin/mahallas/${detail.id}/contacts`, contactForm);
      setContactForm({ kind: "SERVICE", name: "", phone: "", address: "", hours: "" });
      openDetail(detail.id);
    } catch {
      setMsg(t("common.errorGeneric"));
    }
  };

  const deleteContact = async (cid: string) => {
    await api.delete(`/admin/contacts/${cid}`);
    if (detail) openDetail(detail.id);
  };

  const assessAction = async (id: string, action: "verify" | "reject" | "restore", reason?: string) => {
    try {
      await api.post(`/admin/assessments/${id}/${action}`, action === "reject" ? { reason } : {});
      api.get<Assessment[]>("/admin/assessments", { params: assessFilter ? { status: assessFilter } : {} }).then((r) => setAssessments(r.data));
      setMsg(t("sos.actionDone"));
    } catch {
      setMsg(t("common.errorGeneric"));
    }
  };

  // ---------- verification status ----------
  const VERIF_STATUSES = ["UNVERIFIED", "PENDING_REVIEW", "VERIFIED", "OUTDATED", "REJECTED"];
  const setMahallaStatus = async (id: string, status: string) => {
    try {
      await api.post(`/admin/mahallas/${id}/status`, { status });
      setMsg(t("sos.actionDone")); loadMahallas();
      if (detail?.id === id) openDetail(id);
    } catch { setMsg(t("common.errorGeneric")); }
  };

  // ---------- geojson import ----------
  const runImport = async () => {
    try {
      const data = JSON.parse(importText);
      const { data: res } = await api.post<{ created: number; updated: number; skipped_total: number }>(
        "/admin/mahallas/import-geojson",
        { data, district_id: importDistrict || null },
      );
      setImportResult(`${t("inspectors.importResult")}: +${res.created} / ~${res.updated} / ✗${res.skipped_total}`);
      loadMahallas();
    } catch {
      setImportResult(t("common.errorGeneric"));
    }
  };

  // ---------- inspectors ----------
  const loadInspectors = () => {
    api.get<PreventionInspector[]>("/admin/inspectors").then((r) => setInspectors(r.data)).catch(() => {});
  };
  const openInspCreate = () => {
    setEditingInsp(null);
    setInspForm({ full_name: "", position: "", photo_url: "", official_work_phone: "", official_work_email: "", office_address: "", reception_schedule: "", responsibilities: "", appointment_information: "", status: "UNVERIFIED", mahalla_ids: [] });
    setInspOpen(true);
  };
  const openInspEdit = (i: PreventionInspector) => {
    setEditingInsp(i);
    setInspForm({
      full_name: i.full_name, position: i.position ?? "", photo_url: i.photo_url ?? "",
      official_work_phone: i.official_work_phone ?? "", official_work_email: i.official_work_email ?? "",
      office_address: i.office_address ?? "", reception_schedule: i.reception_schedule ?? "",
      responsibilities: i.responsibilities ?? "", appointment_information: i.appointment_information ?? "",
      status: i.status, mahalla_ids: i.mahallas.map((m) => m.id),
    });
    setInspOpen(true);
  };
  const saveInspector = async () => {
    setInspSaving(true);
    const body = {
      full_name: inspForm.full_name, position: inspForm.position || null, photo_url: inspForm.photo_url || null,
      official_work_phone: inspForm.official_work_phone || null, official_work_email: inspForm.official_work_email || null,
      office_address: inspForm.office_address || null, reception_schedule: inspForm.reception_schedule || null,
      responsibilities: inspForm.responsibilities || null, appointment_information: inspForm.appointment_information || null,
      status: inspForm.status, mahalla_ids: inspForm.mahalla_ids,
    };
    try {
      if (editingInsp) await api.patch(`/admin/inspectors/${editingInsp.id}`, body);
      else await api.post("/admin/inspectors", body);
      setInspOpen(false); setMsg(t("profile.profileSaved")); loadInspectors();
    } catch { setMsg(t("common.errorGeneric")); } finally { setInspSaving(false); }
  };
  const deleteInspector = async (id: string) => {
    if (!confirm(t("common.delete") + "?")) return;
    await api.delete(`/admin/inspectors/${id}`);
    loadInspectors();
  };
  const toggleInspMahalla = (mid: string) => {
    setInspForm((f) => ({
      ...f,
      mahalla_ids: f.mahalla_ids.includes(mid) ? f.mahalla_ids.filter((x) => x !== mid) : [...f.mahalla_ids, mid],
    }));
  };

  const items = adminNav(t);

  return (
    <RoleShell title={t("nav.geoData")} subtitle={t("admin.mahallasTitle")} items={items}>
      <div className="space-y-4">
        <div className="flex gap-2">
          {(["mahallas", "discrepancies", "assessments", "pois", "news", "inspectors"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`pressable rounded-lg px-4 py-2 text-sm font-semibold transition ${tab === k ? "bg-navy-700 text-white" : "border border-slate-300 bg-white/70 text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"}`}
            >
              {k === "mahallas" ? t("nav.mahallas") : k === "discrepancies" ? t("admin.discrepanciesTitle") : k === "assessments" ? t("admin.assessmentHistory") : k === "pois" ? t("admin.poisTitle") : k === "news" ? t("admin.newsTitle") : t("inspectors.title")}
            </button>
          ))}
        </div>
        {msg && <p className="text-sm text-emerald-600">{msg}</p>}

        {tab === "mahallas" && (
          <Card>
            <div className="mb-4 flex flex-wrap gap-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("profile.searchMahalla")} className={`${inputCls} max-w-xs`} />
              <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} className={`${inputCls} max-w-xs`}>
                <option value="">{t("map.allDistricts")}</option>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button onClick={openCreate} className={btnCls}>{t("admin.addMahalla")}</button>
              <button onClick={() => setImportOpen(!importOpen)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-white/20">{t("inspectors.importGeoJson")}</button>
            </div>
            {importOpen && (
              <div className="mb-4 rounded-xl border border-slate-200 p-3 dark:border-white/10">
                <p className="mb-2 text-xs text-slate-500">{t("inspectors.importGeoJsonHint")}</p>
                <div className="flex flex-wrap gap-2">
                  <select value={importDistrict} onChange={(e) => setImportDistrict(e.target.value)} className={`${inputCls} max-w-xs`}>
                    <option value="">—</option>
                    {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <button onClick={runImport} className={btnCls}>{t("inspectors.importGeoJson")}</button>
                </div>
                <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={5} className={`${inputCls} mt-2 font-mono text-xs`} placeholder='{"type":"FeatureCollection","features":[...]}' />
                {importResult && <p className="mt-2 text-xs text-emerald-600">{importResult}</p>}
              </div>
            )}
            <TableShell>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                    <Th>{t("admin.mahallaName")}</Th>
                    <Th>{t("admin.districtName")}</Th>
                    <Th>AI</Th>
                    <Th>{t("admin.officerColor")}</Th>
                    <Th>{t("admin.officialStatus")}</Th>
                    <Th>{t("common.status")}</Th>
                    <Th>{t("admin.boundary")}</Th>
                    <Th>{t("common.actions")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {mahallas.map((m) => (
                    <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
                      <Td className="font-medium">
                        {m.name}
                        {m.has_discrepancy && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">{t("admin.discrepancy")}</span>}
                        <div className="text-xs text-slate-400">{m.region}</div>
                      </Td>
                      <Td className="text-xs">{m.district_name}</Td>
                      <Td><span className="flex items-center gap-1.5"><ColorDot color={m.ai_color} />{m.ai_score}</span></Td>
                      <Td><span className="flex items-center gap-1.5"><ColorDot color={m.officer_color} />{m.territory_officer_name ?? "—"}</span></Td>
                      <Td><ColorDot color={m.official_color} /></Td>
                      <Td>
                        <select
                          value={m.status ?? "UNVERIFIED"}
                          onChange={(e) => setMahallaStatus(m.id, e.target.value)}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-navy-900"
                        >
                          {VERIF_STATUSES.map((s) => <option key={s} value={s}>{t(`verification.${s}`)}</option>)}
                        </select>
                      </Td>
                      <Td className="text-xs">{m.has_boundary ? t("admin.hasBoundary") : t("admin.noBoundary")}</Td>
                      <Td>
                        <div className="flex gap-1.5">
                          <button onClick={() => openDetail(m.id)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-white/20">{t("common.view")}</button>
                          <button onClick={() => openEdit(m)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-white/20">{t("common.edit")}</button>
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          </Card>
        )}

        {tab === "discrepancies" && (
          <Card title={t("admin.discrepanciesTitle")}>
            {discrepancies.length === 0 ? (
              <p className="text-sm text-slate-400">{t("common.noData")}</p>
            ) : (
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                      <Th>{t("admin.mahallaName")}</Th>
                      <Th>{t("admin.aiColor")}</Th>
                      <Th>{t("admin.officerColor")}</Th>
                      <Th>{t("admin.territoryOfficer")}</Th>
                      <Th>{t("common.date")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {discrepancies.map((d) => (
                      <tr key={d.assessment_id} className="border-b border-slate-100 dark:border-white/5">
                        <Td className="font-medium">{d.mahalla_name}<div className="text-xs text-slate-400">{d.district_name}</div></Td>
                        <Td><span className="flex items-center gap-1.5"><ColorDot color={d.ai_color} />{d.ai_score}</span></Td>
                        <Td><ColorDot color={d.officer_color} /></Td>
                        <Td className="text-xs">{d.officer_name}</Td>
                        <Td className="text-xs text-slate-500">{d.created_at ? fmtDate(d.created_at, locale) : "—"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
            )}
          </Card>
        )}

        {tab === "assessments" && (
          <Card>
            <div className="mb-4 flex gap-2">
              {["", "PENDING", "VERIFIED", "REJECTED"].map((s) => (
                <button key={s} onClick={() => setAssessFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${assessFilter === s ? "bg-navy-700 text-white" : "border border-slate-300 dark:border-white/20"}`}>
                  {s === "" ? t("common.all") : t(`assessmentStatus.${s}`)}
                </button>
              ))}
            </div>
            <TableShell>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                    <Th>{t("admin.mahallaName")}</Th>
                    <Th>{t("territory.color")}</Th>
                    <Th>{t("territory.explanation")}</Th>
                    <Th>{t("territory.byOfficer")}</Th>
                    <Th>{t("admin.assessmentHistory") ? t("common.status") : ""}</Th>
                    <Th>{t("common.actions")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {assessments.map((a) => (
                    <tr key={a.id} className="border-b border-slate-100 dark:border-white/5">
                      <Td className="font-mono text-xs">{a.mahalla_id.slice(0, 8)}</Td>
                      <Td><ColorDot color={a.color} /> {t(`colors.${a.color}`)}</Td>
                      <Td className="max-w-xs truncate text-xs">{a.explanation}</Td>
                      <Td className="text-xs">{a.officer_name}</Td>
                      <Td className="text-xs">{t(`assessmentStatus.${a.status}`)}</Td>
                      <Td>
                        <div className="flex gap-1.5">
                          {a.status !== "VERIFIED" && <button onClick={() => assessAction(a.id, "verify")} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white">{t("admin.verify")}</button>}
                          {a.status !== "REJECTED" && <button onClick={() => assessAction(a.id, "reject", "admin review")} className="rounded-lg bg-red-600 px-2 py-1 text-xs text-white">{t("admin.reject")}</button>}
                          {!a.is_current && a.status !== "REJECTED" && <button onClick={() => assessAction(a.id, "restore")} className="rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-white/20">{t("admin.restore")}</button>}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          </Card>
        )}

        {tab === "pois" && (
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <p className="text-xs text-slate-500">{t("map.layerPois")}</p>
              <button onClick={openPoiCreate} className={btnCls}>{t("admin.addPoi")}</button>
            </div>
            {pois.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">{t("common.noData")}</p>
            ) : (
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                      <Th>{t("admin.poiName")}</Th>
                      <Th>{t("common.category")}</Th>
                      <Th>{t("admin.latitude")}</Th>
                      <Th>{t("admin.longitude")}</Th>
                      <Th>{t("admin.phone")}</Th>
                      <Th>{t("admin.accountStatus")}</Th>
                      <Th>{t("common.actions")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {pois.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
                        <Td className="font-medium">{p.name}<div className="text-xs text-slate-400">{p.address}</div></Td>
                        <Td className="text-xs">{t(`map.poiCategories.${p.category}`)}</Td>
                        <Td className="font-mono text-xs">{p.latitude.toFixed(4)}</Td>
                        <Td className="font-mono text-xs">{p.longitude.toFixed(4)}</Td>
                        <Td className="text-xs">{p.phone ?? "—"}</Td>
                        <Td><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.is_active ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" : "bg-slate-200 text-slate-500 dark:bg-white/10"}`}>{p.is_active ? t("admin.active") : t("admin.inactive")}</span></Td>
                        <Td>
                          <div className="flex gap-1.5">
                            <button onClick={() => openPoiEdit(p)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-white/20">{t("common.edit")}</button>
                            <button onClick={() => deletePoi(p.id)} className="rounded-lg border border-red-300 px-2.5 py-1 text-xs text-red-600 dark:border-red-800">{t("common.delete")}</button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
            )}
          </Card>
        )}

        {tab === "news" && (
          <Card>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="flex gap-1.5">
                {["", "PENDING_REVIEW", "VERIFIED", "REJECTED", "RAW"].map((s) => (
                  <button key={s} onClick={() => setNewsStatusFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${newsStatusFilter === s ? "bg-navy-700 text-white" : "border border-slate-300 dark:border-white/20"}`}>
                    {s === "" ? t("common.all") : NEWS_STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              <button onClick={fetchExternalNews} disabled={newsFetching} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-white/20">
                {newsFetching ? "…" : t("admin.fetchNews")}
              </button>
              <button onClick={openNewsCreate} className={`${btnCls} ml-auto`}>{t("admin.addNews")}</button>
            </div>
            {news.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">{t("admin.newsEmpty")}</p>
            ) : (
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                      <Th>{t("admin.newsTitle")}</Th>
                      <Th>{t("admin.newsSource")}</Th>
                      <Th>{t("common.category")}</Th>
                      <Th>{t("admin.newsDistrict")}</Th>
                      <Th>{t("common.date")}</Th>
                      <Th>{t("common.status")}</Th>
                      <Th>{t("admin.aiHint")}</Th>
                      <Th>{t("common.actions")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {news.map((n) => (
                      <tr key={n.id} className="border-b border-slate-100 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
                        <Td className="max-w-xs">
                          <div className="font-medium">{n.title}</div>
                          {n.source_url && <a href={n.source_url} target="_blank" rel="noreferrer" className="text-xs text-navy-500 hover:underline">{t("admin.newsUrl")}</a>}
                          {n.reject_reason && <div className="text-xs text-red-500">{n.reject_reason}</div>}
                        </Td>
                        <Td className="text-xs">{n.source_name}<div className="text-slate-400">{t(`admin.reliability${n.source_reliability === "HIGH" ? "High" : n.source_reliability === "LOW" ? "Low" : "Medium"}`)}</div></Td>
                        <Td className="text-xs">{n.category}</Td>
                        <Td className="text-xs">{n.district_name ?? "—"}</Td>
                        <Td className="text-xs text-slate-500">{fmtDate(n.occurred_at, locale)}</Td>
                        <Td><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${NEWS_STATUS_CLS[n.status] ?? ""}`}>{NEWS_STATUS_LABEL[n.status] ?? n.status}</span></Td>
                        <Td className="text-xs">
                          {n.ai_is_safety != null && (
                            <span className={n.ai_is_safety ? "text-emerald-600" : "text-slate-400"}>
                              {n.ai_is_safety ? "✓" : "✗"} {n.ai_category ?? "—"}{n.ai_confidence != null ? ` ${(n.ai_confidence * 100).toFixed(0)}%` : ""}
                            </span>
                          )}
                        </Td>
                        <Td>
                          <div className="flex gap-1.5">
                            {n.status !== "VERIFIED" && n.status !== "REJECTED" && (
                              <button onClick={() => newsAction(n.id, "verify")} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs text-white">{t("admin.verify")}</button>
                            )}
                            {n.status !== "REJECTED" && (
                              <button onClick={() => newsAction(n.id, "reject")} className="rounded-lg bg-red-600 px-2 py-1 text-xs text-white">{t("admin.reject")}</button>
                            )}
                            <button onClick={() => openNewsEdit(n)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-white/20">{t("common.edit")}</button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
            )}
          </Card>
        )}
        {tab === "inspectors" && (
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <p className="text-xs text-slate-500">{t("inspectors.title")}</p>
              <button onClick={openInspCreate} className={btnCls}>{t("inspectors.addInspector")}</button>
            </div>
            {inspectors.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">{t("inspectors.noInspectors")}</p>
            ) : (
              <TableShell>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                      <Th>{t("inspectors.fullName")}</Th>
                      <Th>{t("inspectors.position")}</Th>
                      <Th>{t("inspectors.workPhone")}</Th>
                      <Th>{t("inspectors.assignMahallas")}</Th>
                      <Th>{t("common.status")}</Th>
                      <Th>{t("common.actions")}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectors.map((i) => (
                      <tr key={i.id} className="border-b border-slate-100 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
                        <Td className="font-medium">{i.full_name}</Td>
                        <Td className="text-xs">{i.position ?? "—"}</Td>
                        <Td className="text-xs">{i.official_work_phone ?? "—"}</Td>
                        <Td className="text-xs">{i.mahallas.map((m) => m.name).join(", ") || "—"}</Td>
                        <Td>
                          <select
                            value={i.status}
                            onChange={async (e) => {
                              await api.patch(`/admin/inspectors/${i.id}`, { status: e.target.value });
                              loadInspectors();
                            }}
                            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-navy-900"
                          >
                            {VERIF_STATUSES.map((s) => <option key={s} value={s}>{t(`verification.${s}`)}</option>)}
                          </select>
                        </Td>
                        <Td>
                          <div className="flex gap-1.5">
                            <button onClick={() => openInspEdit(i)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-white/20">{t("common.edit")}</button>
                            <button onClick={() => deleteInspector(i.id)} className="rounded-lg border border-red-300 px-2.5 py-1 text-xs text-red-600 dark:border-red-500/40">{t("common.delete")}</button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableShell>
            )}
          </Card>
        )}
      </div>

      {inspOpen && (
        <Modal onClose={() => setInspOpen(false)} title={editingInsp ? t("inspectors.editInspector") : t("inspectors.addInspector")} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.fullName")}</span>
              <input value={inspForm.full_name} onChange={(e) => setInspForm({ ...inspForm, full_name: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.position")}</span>
              <input value={inspForm.position} onChange={(e) => setInspForm({ ...inspForm, position: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.photoUrl")}</span>
              <input value={inspForm.photo_url} onChange={(e) => setInspForm({ ...inspForm, photo_url: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("common.status")}</span>
              <select value={inspForm.status} onChange={(e) => setInspForm({ ...inspForm, status: e.target.value })} className={inputCls}>
                {VERIF_STATUSES.map((s) => <option key={s} value={s}>{t(`verification.${s}`)}</option>)}
              </select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.workPhone")}</span>
              <input value={inspForm.official_work_phone} onChange={(e) => setInspForm({ ...inspForm, official_work_phone: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.workEmail")}</span>
              <input value={inspForm.official_work_email} onChange={(e) => setInspForm({ ...inspForm, official_work_email: e.target.value })} className={inputCls} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("inspectors.officeAddress")}</span>
              <input value={inspForm.office_address} onChange={(e) => setInspForm({ ...inspForm, office_address: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("inspectors.reception")}</span>
              <input value={inspForm.reception_schedule} onChange={(e) => setInspForm({ ...inspForm, reception_schedule: e.target.value })} className={inputCls} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("inspectors.responsibilities")}</span>
              <textarea value={inspForm.responsibilities} onChange={(e) => setInspForm({ ...inspForm, responsibilities: e.target.value })} rows={2} className={inputCls} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("inspectors.appointmentInfo")}</span>
              <textarea value={inspForm.appointment_information} onChange={(e) => setInspForm({ ...inspForm, appointment_information: e.target.value })} rows={2} className={inputCls} /></label>
            <div className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium">{t("inspectors.assignMahallas")}</span>
              <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-white/10 sm:grid-cols-3">
                {mahallas.map((m) => (
                  <label key={m.id} className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={inspForm.mahalla_ids.includes(m.id)} onChange={() => toggleInspMahalla(m.id)} />
                    {m.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setInspOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-white/20">{t("common.cancel")}</button>
            <button onClick={saveInspector} disabled={inspSaving || !inspForm.full_name} className={btnCls}>{inspSaving ? "…" : t("common.save")}</button>
          </div>
        </Modal>
      )}

      {newsOpen && (
        <Modal title={editingNews ? t("admin.editNews") : t("admin.addNews")} onClose={() => setNewsOpen(false)}>
          <div className="grid gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsTitle")}</label>
              <input value={newsForm.title} onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("map.description")}</label>
              <textarea value={newsForm.description} onChange={(e) => setNewsForm({ ...newsForm, description: e.target.value })} rows={3} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsSource")}</label>
                <input value={newsForm.source_name} onChange={(e) => setNewsForm({ ...newsForm, source_name: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsReliability")}</label>
                <select value={newsForm.source_reliability} onChange={(e) => setNewsForm({ ...newsForm, source_reliability: e.target.value })} className={inputCls}>
                  <option value="LOW">{t("admin.reliabilityLow")}</option>
                  <option value="MEDIUM">{t("admin.reliabilityMedium")}</option>
                  <option value="HIGH">{t("admin.reliabilityHigh")}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsUrl")}</label>
              <input value={newsForm.source_url} onChange={(e) => setNewsForm({ ...newsForm, source_url: e.target.value })} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("common.category")}</label>
                <select value={newsForm.category} onChange={(e) => setNewsForm({ ...newsForm, category: e.target.value })} className={inputCls}>
                  {["ROAD", "FIRE", "INFRASTRUCTURE", "UNSAFE_AREA", "PUBLIC_ORDER", "NATURAL_DISASTER", "OTHER"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsOccurred")}</label>
                <input type="datetime-local" value={newsForm.occurred_at} onChange={(e) => setNewsForm({ ...newsForm, occurred_at: e.target.value })} className={inputCls} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.latitude")}</label>
                <input value={newsForm.latitude} onChange={(e) => setNewsForm({ ...newsForm, latitude: e.target.value })} placeholder="41.31" className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.longitude")}</label>
                <input value={newsForm.longitude} onChange={(e) => setNewsForm({ ...newsForm, longitude: e.target.value })} placeholder="69.24" className={inputCls} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsDistrict")}</label>
                <select value={newsForm.district_id} onChange={(e) => setNewsForm({ ...newsForm, district_id: e.target.value })} className={inputCls}>
                  <option value="">—</option>
                  {geoDistricts.map((d) => <option key={d.id} value={d.id}>{d.name}{d.region ? ` (${d.region})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("admin.newsRegion")}</label>
                <select value={newsForm.region_id} onChange={(e) => setNewsForm({ ...newsForm, region_id: e.target.value })} className={inputCls}>
                  <option value="">—</option>
                  {geoRegions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setNewsOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-white/20">{t("common.cancel")}</button>
              <button onClick={saveNews} disabled={newsSaving || !newsForm.title || !newsForm.source_name || !newsForm.occurred_at} className={btnCls}>
                {newsSaving ? "…" : t("common.save")}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {poiOpen && (
        <Modal onClose={() => setPoiOpen(false)} title={editingPoi ? t("admin.editPoi") : t("admin.addPoi")} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.poiName")}</span>
              <input value={poiForm.name} onChange={(e) => setPoiForm({ ...poiForm, name: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("common.category")}</span>
              <select value={poiForm.category} onChange={(e) => setPoiForm({ ...poiForm, category: e.target.value })} className={inputCls}>
                {Object.keys({ HOSPITAL: 1, SCHOOL: 1, POLICE_POST: 1, FIRE_STATION: 1, MARKET: 1, TRANSPORT: 1, CULTURE: 1, OTHER: 1 }).map((c) => (
                  <option key={c} value={c}>{t(`map.poiCategories.${c}`)}</option>
                ))}
              </select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.latitude")}</span>
              <input value={poiForm.latitude} onChange={(e) => setPoiForm({ ...poiForm, latitude: e.target.value })} inputMode="decimal" className={inputCls} placeholder="41.3111" /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.longitude")}</span>
              <input value={poiForm.longitude} onChange={(e) => setPoiForm({ ...poiForm, longitude: e.target.value })} inputMode="decimal" className={inputCls} placeholder="69.2797" /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("admin.contactAddress")}</span>
              <input value={poiForm.address} onChange={(e) => setPoiForm({ ...poiForm, address: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.phone")}</span>
              <input value={poiForm.phone} onChange={(e) => setPoiForm({ ...poiForm, phone: e.target.value })} className={inputCls} /></label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={poiForm.is_active} onChange={(e) => setPoiForm({ ...poiForm, is_active: e.target.checked })} />
              {t("admin.active")}
            </label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("map.description")}</span>
              <textarea value={poiForm.description} onChange={(e) => setPoiForm({ ...poiForm, description: e.target.value })} rows={2} className={inputCls} /></label>
          </div>
          <button onClick={savePoi} disabled={poiSaving || !poiForm.name || !poiForm.latitude || !poiForm.longitude} className={`${btnCls} mt-4`}>
            {poiSaving ? "…" : t("common.save")}
          </button>
        </Modal>
      )}

      {/* detail drawer */}
      {detail && !editOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-navy-950/40" onClick={() => setDetail(null)}>
          <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-2xl dark:bg-navy-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold">{detail.name}</h3>
                <p className="text-sm text-slate-500">{detail.district_name} · {detail.region}</p>
              </div>
              <button onClick={() => setDetail(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
            </div>
            <div className="mb-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5"><div className="font-bold text-lg" style={{ color: COLOR_HEX[detail.ai_color] }}>{detail.ai_score}</div>AI</div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5"><div className="font-bold text-lg" style={{ color: COLOR_HEX[detail.officer_color ?? ""] }}>{detail.officer_color ?? "—"}</div>{t("admin.officerColor")}</div>
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-white/5"><ColorDot color={detail.official_color} /><div className="mt-1">{t("admin.officialStatus")}</div></div>
            </div>
            {detail.official_note && <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm dark:bg-white/5">{detail.official_note}</p>}
            <button onClick={() => openEdit(detail)} className={`${btnCls} mb-6`}>{t("common.edit")}</button>

            {(detail.inspectors ?? []).length > 0 && (
              <>
                <h4 className="mb-2 mt-4 text-sm font-bold">{t("inspectors.title")}</h4>
                <div className="mb-3 space-y-1">
                  {(detail.inspectors ?? []).map((i) => (
                    <div key={i.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
                      <span>{i.full_name} <span className="text-xs text-slate-400">{i.position}</span></span>
                      <span className="text-xs text-slate-500">{i.official_work_phone}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
            <h4 className="mb-2 text-sm font-bold">{t("admin.contactsTitle")}</h4>
            <div className="mb-3 space-y-2">
              {(detail.contacts ?? []).map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-xs text-slate-400">{t(`contactKinds.${c.kind}`)}{c.phone ? ` · ${c.phone}` : ""}</span>
                  </div>
                  <button onClick={() => deleteContact(c.id)} className="text-xs text-red-500 hover:underline">{t("admin.deleteContact")}</button>
                </div>
              ))}
              {(detail.contacts ?? []).length === 0 && <p className="text-xs text-slate-400">{t("mahalla.noContacts")}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={contactForm.kind} onChange={(e) => setContactForm({ ...contactForm, kind: e.target.value })} className={inputCls}>
                {["PREVENTION_INSPECTOR", "SEVEN_CONTACT", "SERVICE", "OTHER"].map((k) => <option key={k} value={k}>{t(`contactKinds.${k}`)}</option>)}
              </select>
              <input value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} placeholder={t("admin.contactName")} className={inputCls} />
              <input value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} placeholder={t("admin.contactPhone")} className={inputCls} />
              <input value={contactForm.address} onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })} placeholder={t("admin.contactAddress")} className={inputCls} />
              <input value={contactForm.hours} onChange={(e) => setContactForm({ ...contactForm, hours: e.target.value })} placeholder={t("admin.contactHours")} className={inputCls} />
            </div>
            <button onClick={addContact} disabled={!contactForm.name} className={`${btnCls} mt-2`}>{t("admin.addContact")}</button>
          </div>
        </div>
      )}

      {editOpen && (
        <Modal onClose={() => setEditOpen(false)} title={detail ? t("admin.editMahalla") : t("admin.addMahalla")} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.mahallaName")}</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.districtName")}</span>
              <select value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })} className={inputCls}>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.region")}</span>
              <input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("admin.officialStatus")}</span>
              <select value={form.official_color} onChange={(e) => setForm({ ...form, official_color: e.target.value })} className={inputCls}>
                <option value="">—</option>
                {["GREEN", "YELLOW", "RED"].map((c) => <option key={c} value={c}>{t(`colors.${c}`)}</option>)}
              </select></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("mahalla.address")}</span>
              <input value={form.official_address} onChange={(e) => setForm({ ...form, official_address: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("myMahalla.chairman")}</span>
              <input value={form.chairman_name} onChange={(e) => setForm({ ...form, chairman_name: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("mahalla.phone")}</span>
              <input value={form.official_phone} onChange={(e) => setForm({ ...form, official_phone: e.target.value })} className={inputCls} /></label>
            <label className="block"><span className="mb-1 block text-xs font-medium">{t("mahalla.hours")}</span>
              <input value={form.working_hours} onChange={(e) => setForm({ ...form, working_hours: e.target.value })} className={inputCls} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("admin.officialNote")}</span>
              <input value={form.official_note} onChange={(e) => setForm({ ...form, official_note: e.target.value })} className={inputCls} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-medium">{t("admin.geometryJson")}</span>
              <textarea value={form.geometry} onChange={(e) => setForm({ ...form, geometry: e.target.value })} rows={4} className={`${inputCls} font-mono text-xs`} placeholder='{"type":"Polygon","coordinates":[...]}' />
              <span className="mt-1 block text-[10px] text-slate-400">{t("admin.geometryHint")}</span></label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setEditOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm dark:border-white/20">{t("common.cancel")}</button>
            <button onClick={saveMahalla} disabled={!form.name || !form.district_id} className={btnCls}>{t("common.save")}</button>
          </div>
        </Modal>
      )}
    </RoleShell>
  );
}
