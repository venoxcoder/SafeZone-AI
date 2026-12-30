import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate } from "../types";
import type { GeoBoundaries, NewsComment, NewsEventAdmin } from "../types";
import { Card, TableShell, Td, Th } from "../components/StatCard";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";
const btnCls =
  "pressable rounded-lg bg-navy-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50";
const btnGhost =
  "pressable rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/20 dark:text-slate-300 dark:hover:bg-white/10";

const INCIDENT_CATS = ["ROAD", "FIRE", "INFRASTRUCTURE", "UNSAFE_AREA", "PUBLIC_ORDER", "NATURAL_DISASTER", "OTHER"];
const COMPLAINT_REASONS = ["MAYBE_FALSE", "BAD_LOCATION", "DUPLICATE", "INAPPROPRIATE", "OTHER"];

const STATUS_CLS: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  RAW: "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300",
  ANALYZED: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  PENDING_REVIEW: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  UNDER_REVIEW: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
  VERIFIED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300",
  FALSE_INFORMATION: "bg-red-200 text-red-800 dark:bg-red-500/30 dark:text-red-300",
  ARCHIVED: "bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-slate-400",
};

function StatusPill({ status, t }: { status: string; t: (k: string) => string }) {
  const key = `incidentStatus.${status}`;
  const label = t(key) === key ? status : t(key);
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLS[status] ?? STATUS_CLS.RAW}`}>{label}</span>;
}

function catLabel(c: string, t: (k: string) => string) {
  const key = `map.newsCat${c === "ROAD" ? "Road" : c === "FIRE" ? "Fire" : c === "INFRASTRUCTURE" ? "Infra" : c === "UNSAFE_AREA" ? "Unsafe" : c === "PUBLIC_ORDER" ? "Order" : c === "NATURAL_DISASTER" ? "Disaster" : "Other"}`;
  const v = t(key);
  return v === key ? c : v;
}

export function IncidentsPage({ staff = false }: { staff?: boolean }) {
  const { t, locale } = usePreferences();
  const { user } = useAuth();
  const isStaff = staff || user?.role === "OFFICER" || user?.role === "ADMIN";

  const [tab, setTab] = useState<"submit" | "mine" | "queue">(isStaff ? "queue" : "submit");
  const [items, setItems] = useState<NewsEventAdmin[]>([]);
  const [mine, setMine] = useState<NewsEventAdmin[]>([]);
  const [detail, setDetail] = useState<NewsEventAdmin | null>(null);
  const [comments, setComments] = useState<NewsComment[]>([]);
  const [filters, setFilters] = useState({ status: "", category: "", q: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // submit form
  const [form, setForm] = useState({ title: "", description: "", category: "OTHER", occurred_at: "", latitude: "", longitude: "", district_id: "" });
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [geoDistricts, setGeoDistricts] = useState<{ id: string; name: string; region: string | null }[]>([]);

  // detail actions
  const [commentText, setCommentText] = useState("");
  const [internalComment, setInternalComment] = useState(false);
  const [complainOpen, setComplainOpen] = useState(false);
  const [complainReason, setComplainReason] = useState("MAYBE_FALSE");

  const loadMine = useCallback(() => {
    api.get<NewsEventAdmin[]>("/incidents/mine").then((r) => setMine(r.data)).catch(() => {});
  }, []);

  const loadQueue = useCallback(() => {
    const params: Record<string, string> = {};
    if (filters.status) params.status = filters.status;
    if (filters.category) params.category = filters.category;
    if (filters.q) params.q = filters.q;
    api.get<NewsEventAdmin[]>("/incidents", { params }).then((r) => setItems(r.data)).catch(() => {});
  }, [filters]);

  useEffect(() => { if (!isStaff) loadMine(); else loadQueue(); }, [isStaff, loadMine, loadQueue]);
  useEffect(() => {
    api.get<GeoBoundaries>("/geo/boundaries").then((r) => {
      setGeoDistricts(r.data.districts.features.map((f) => ({
        id: String(f.properties.shapeID ?? ""),
        name: String(f.properties.shapeName ?? ""),
        region: (f.properties.region as string) ?? null,
      })).filter((d) => d.id));
    }).catch(() => {});
  }, []);

  const openDetail = async (n: NewsEventAdmin) => {
    setDetail(n); setComments([]); setCommentText(""); setInternalComment(false); setComplainOpen(false);
    api.get<{ items: NewsComment[] }>(`/incidents/${n.id}/comments`).then((r) => setComments(r.data.items)).catch(() => {});
  };

  const locate = () => {
    if (!navigator.geolocation) { setErr(t("map.locationUnavailable")); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setForm((f) => ({ ...f, latitude: pos.coords.latitude.toFixed(5), longitude: pos.coords.longitude.toFixed(5) }));
      },
      () => { setLocating(false); setErr(t("map.locationDenied")); },
      { timeout: 10000 }
    );
  };

  const submit = async () => {
    setBusy(true); setErr(""); setMsg("");
    const fd = new FormData();
    fd.append("title", form.title);
    fd.append("description", form.description);
    fd.append("category", form.category);
    if (form.occurred_at) fd.append("occurred_at", new Date(form.occurred_at).toISOString());
    if (form.latitude) fd.append("latitude", form.latitude);
    if (form.longitude) fd.append("longitude", form.longitude);
    if (form.district_id) fd.append("district_id", form.district_id);
    photos.slice(0, 5).forEach((p) => fd.append("photos", p));
    try {
      await api.post("/incidents", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setMsg(t("incident.submitted"));
      setForm({ title: "", description: "", category: "OTHER", occurred_at: "", latitude: "", longitude: "", district_id: "" });
      setPhotos([]); if (fileRef.current) fileRef.current.value = "";
      setTab("mine"); loadMine();
    } catch (e: unknown) {
      const d = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setErr(typeof d === "string" ? d : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const act = async (path: string, reload = true) => {
    try {
      await api.post(path);
      setMsg(t("sos.actionDone"));
      if (detail) {
        const { data } = await api.get<NewsEventAdmin>(`/incidents/${detail.id}`).catch(() => ({ data: detail }));
        setDetail(data);
      }
      if (reload) { loadQueue(); loadMine(); }
    } catch {
      setErr(t("common.errorGeneric"));
    }
  };

  const addComment = async () => {
    if (!detail || !commentText.trim()) return;
    const fd = new FormData();
    fd.append("text", commentText);
    if (internalComment) fd.append("is_internal", "true");
    try {
      await api.post(`/incidents/${detail.id}/comments`, fd);
      setCommentText("");
      const r = await api.get<{ items: NewsComment[] }>(`/incidents/${detail.id}/comments`);
      setComments(r.data.items);
    } catch { setErr(t("common.errorGeneric")); }
  };

  const complain = async () => {
    if (!detail) return;
    const fd = new FormData();
    fd.append("reason", complainReason);
    try {
      await api.post(`/incidents/${detail.id}/complain`, fd);
      setMsg(t("incident.complaintSent")); setComplainOpen(false);
    } catch (e: unknown) {
      const d = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setErr(typeof d === "string" ? d : t("common.errorGeneric"));
    }
  };

  const visible = isStaff ? items : mine;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {!isStaff && (
          <>
            <button onClick={() => setTab("submit")} className={`pressable rounded-lg px-4 py-2 text-sm font-semibold ${tab === "submit" ? "bg-navy-700 text-white" : "border border-slate-300 bg-white/70 text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"}`}>{t("incident.newMessage")}</button>
            <button onClick={() => setTab("mine")} className={`pressable rounded-lg px-4 py-2 text-sm font-semibold ${tab === "mine" ? "bg-navy-700 text-white" : "border border-slate-300 bg-white/70 text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"}`}>{t("incident.myMessages")}</button>
          </>
        )}
        {isStaff && (
          <button onClick={() => setTab("queue")} className={`pressable rounded-lg px-4 py-2 text-sm font-semibold ${tab === "queue" ? "bg-navy-700 text-white" : "border border-slate-300 bg-white/70 text-slate-600 dark:border-white/20 dark:bg-white/5 dark:text-slate-300"}`}>{t("incident.queueTitle")}</button>
        )}
      </div>
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      {err && <p className="text-sm text-red-500">{err}</p>}

      {/* ---------- citizen submit ---------- */}
      {tab === "submit" && !isStaff && (
        <Card title={t("incident.newMessage")}>
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
            {t("incident.pendingWarning")}
          </p>
          <div className="grid gap-3">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t("incident.title")} className={inputCls} />
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} placeholder={t("map.descriptionPlaceholder")} className={inputCls} />
            <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {INCIDENT_CATS.map((c) => <option key={c} value={c}>{catLabel(c, t)}</option>)}
              </select>
              <input type="datetime-local" value={form.occurred_at} onChange={(e) => setForm({ ...form, occurred_at: e.target.value })} className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
              <select value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })} className={inputCls}>
                <option value="">{t("admin.newsDistrict")}: —</option>
                {geoDistricts.map((d) => <option key={d.id} value={d.id}>{d.name}{d.region ? ` (${d.region})` : ""}</option>)}
              </select>
              <div className="flex gap-2">
                <input value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} placeholder={t("admin.latitude")} className={inputCls} />
                <input value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} placeholder={t("admin.longitude")} className={inputCls} />
                <button type="button" onClick={locate} className={btnGhost}>{locating ? "…" : "GPS"}</button>
              </div>
            </div>
            <div>
              <input ref={fileRef} type="file" accept="image/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 5))} className="text-xs" />
              {photos.length > 0 && <p className="mt-1 text-xs text-slate-400">{photos.length} {t("incident.photos")}</p>}
            </div>
            <button onClick={submit} disabled={busy || form.title.trim().length < 3 || form.description.trim().length < 10} className={btnCls}>
              {busy ? "…" : t("incident.send")}
            </button>
          </div>
        </Card>
      )}

      {/* ---------- citizen my messages / officer queue ---------- */}
      {(tab === "mine" || tab === "queue") && (
        <Card>
          {isStaff && (
            <div className="mb-4 grid grid-cols-3 gap-2 max-md:grid-cols-1">
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={inputCls}>
                <option value="">{t("map.filterStatus")}: {t("common.all")}</option>
                {["PENDING", "UNDER_REVIEW", "PENDING_REVIEW", "VERIFIED", "REJECTED", "FALSE_INFORMATION", "ARCHIVED"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className={inputCls}>
                <option value="">{t("common.category")}: {t("common.all")}</option>
                {INCIDENT_CATS.map((c) => <option key={c} value={c}>{catLabel(c, t)}</option>)}
              </select>
              <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder={t("common.searchPlaceholder")} className={inputCls} />
            </div>
          )}
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">{t("common.noData")}</p>
          ) : (
            <TableShell>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                    <Th>{t("admin.newsTitle")}</Th>
                    <Th>{t("common.category")}</Th>
                    <Th>{isStaff ? t("admin.newsSource") : ""}</Th>
                    <Th>{t("common.date")}</Th>
                    <Th>{t("common.status")}</Th>
                    <Th>{t("common.actions")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((n) => (
                    <tr key={n.id} className="border-b border-slate-100 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
                      <Td className="max-w-xs">
                        <button onClick={() => openDetail(n)} className="text-left font-medium text-navy-800 hover:underline dark:text-slate-200">{n.title}</button>
                        {n.district_name && <div className="text-xs text-slate-400">{n.district_name}</div>}
                        {n.photos && n.photos.length > 0 && <div className="text-xs text-slate-400">📷 {n.photos.length}</div>}
                      </Td>
                      <Td className="text-xs">{catLabel(n.category, t)}</Td>
                      <Td className="text-xs">{isStaff ? `${n.source_name} · ${n.source_type ?? ""}` : ""}</Td>
                      <Td className="text-xs text-slate-500">{fmtDate(n.occurred_at, locale)}</Td>
                      <Td><StatusPill status={n.status} t={t} /></Td>
                      <Td>
                        <button onClick={() => openDetail(n)} className={btnGhost}>{t("common.view")}</button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableShell>
          )}
        </Card>
      )}

      {/* ---------- detail modal ---------- */}
      {detail && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm" onClick={() => setDetail(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-navy-900 dark:text-white">{detail.title}</h3>
                <p className="text-xs text-slate-500">
                  {catLabel(detail.category, t)} · {fmtDate(detail.occurred_at, locale)} · {detail.district_name ?? "—"}
                  {detail.latitude != null && ` · ${detail.latitude.toFixed(4)}, ${detail.longitude?.toFixed(4)}`}
                </p>
              </div>
              <button onClick={() => setDetail(null)} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
            </div>
            <StatusPill status={detail.status} t={t} />
            {detail.description && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{detail.description}</p>}
            {detail.photos && detail.photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {detail.photos.map((p) => (
                  <a key={p} href={p} target="_blank" rel="noreferrer">
                    <img src={p} alt="" className="h-24 w-full rounded-lg object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            {detail.reject_reason && <p className="mt-2 text-xs text-red-500">{detail.reject_reason}</p>}
            {detail.false_reason && <p className="mt-2 text-xs text-red-600">{t("incident.falseReason")}: {detail.false_reason}</p>}

            {/* staff actions */}
            {isStaff && ["PENDING", "PENDING_REVIEW", "RAW", "ANALYZED", "UNDER_REVIEW"].includes(detail.status) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {detail.status !== "UNDER_REVIEW" && (
                  <button onClick={() => act(`/incidents/${detail.id}/review`)} className={btnGhost}>{t("incident.startReview")}</button>
                )}
                <button onClick={() => act(`/incidents/${detail.id}/escalate`)} className={btnGhost}>{t("incident.escalate")}</button>
                {user?.role === "ADMIN" && (
                  <>
                    <button onClick={async () => {
                      try { await api.post(`/admin/news/${detail.id}/verify`); setMsg(t("sos.actionDone")); loadQueue(); window.dispatchEvent(new Event("sz:data-changed")); }
                      catch { setErr(t("common.errorGeneric")); }
                    }} className="pressable rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">{t("admin.verify")}</button>
                    <button onClick={async () => {
                      const reason = prompt(t("admin.rejectReason"));
                      if (reason == null) return;
                      try { await api.post(`/admin/news/${detail.id}/reject`, { reason }); setMsg(t("sos.actionDone")); loadQueue(); window.dispatchEvent(new Event("sz:data-changed")); }
                      catch { setErr(t("common.errorGeneric")); }
                    }} className="pressable rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">{t("admin.reject")}</button>
                    <button onClick={async () => {
                      const reason = prompt(t("incident.falseReasonPrompt"));
                      if (!reason) return;
                      try { await api.post(`/admin/news/${detail.id}/mark-false`, { reason }); setMsg(t("sos.actionDone")); loadQueue(); window.dispatchEvent(new Event("sz:data-changed")); }
                      catch { setErr(t("common.errorGeneric")); }
                    }} className="pressable rounded-lg bg-red-800 px-3 py-1.5 text-xs font-semibold text-white">{t("incident.markFalse")}</button>
                  </>
                )}
              </div>
            )}
            {isStaff && user?.role === "ADMIN" && !["ARCHIVED"].includes(detail.status) && (
              <div className="mt-2">
                <button onClick={async () => {
                  if (!confirm(t("incident.archiveConfirm"))) return;
                  try { await api.post(`/admin/news/${detail.id}/archive`); setMsg(t("sos.actionDone")); loadQueue(); window.dispatchEvent(new Event("sz:data-changed")); }
                  catch { setErr(t("common.errorGeneric")); }
                }} className={btnGhost}>{t("incident.archive")}</button>
              </div>
            )}

            {/* comments */}
            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-white/10">
              <div className="mb-2 text-xs font-semibold uppercase text-slate-500">{t("incident.comments")}</div>
              {comments.length === 0 && <p className="text-xs text-slate-400">{t("common.noData")}</p>}
              <ul className="max-h-48 space-y-2 overflow-y-auto">
                {comments.map((c) => (
                  <li key={c.id} className={`rounded-lg px-2.5 py-1.5 text-xs ${c.is_internal ? "bg-indigo-50 dark:bg-indigo-500/10" : "bg-slate-50 dark:bg-white/5"}`}>
                    <div className="flex items-center gap-2 text-[10px] text-slate-400">
                      <b>{c.author_name}</b><span>{c.author_role}</span>
                      {c.is_internal && <span className="rounded bg-indigo-200 px-1 text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-300">{t("incident.internal")}</span>}
                      <span>{c.created_at ? fmtDate(c.created_at, locale) : ""}</span>
                    </div>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{c.text}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder={t("incident.addComment")} className={inputCls} />
                {isStaff && (
                  <label className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
                    <input type="checkbox" checked={internalComment} onChange={(e) => setInternalComment(e.target.checked)} />
                    {t("incident.internal")}
                  </label>
                )}
                <button onClick={addComment} disabled={!commentText.trim()} className={btnGhost}>{t("common.send")}</button>
              </div>
            </div>

            {/* complain */}
            {!isStaff && detail.author_id !== user?.id && detail.status === "VERIFIED" && (
              <div className="mt-3">
                {!complainOpen ? (
                  <button onClick={() => setComplainOpen(true)} className={btnGhost}>{t("incident.complain")}</button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 dark:bg-white/5">
                    <select value={complainReason} onChange={(e) => setComplainReason(e.target.value)} className={inputCls + " !w-auto"}>
                      {COMPLAINT_REASONS.map((r) => <option key={r} value={r}>{t(`complaintReason.${r}`)}</option>)}
                    </select>
                    <button onClick={complain} className={btnCls}>{t("incident.complainSend")}</button>
                    <button onClick={() => setComplainOpen(false)} className={btnGhost}>{t("common.cancel")}</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
