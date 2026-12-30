import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  GeoJSON,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate } from "../types";
import type {
  DistrictReports,
  DistrictRiskItem,
  DistrictRiskResponse,
  GeoBoundaries,
  GeoFeature,
  LocationContext,
  MahallaDetail,
  MahallaGeoJSON,
  MapPoi,
  MapStats,
  MarkersResponse,
  NewsPublic,
  PublicReportMarker,
  SosMapEvent,
} from "../types";
import { CategoryLabel, StatusBadge } from "../components/Badges";
import { MarkerClusterLayer } from "../components/MarkerClusterLayer";

const UZ_CENTER: [number, number] = [41.3, 64.5];
const UZ_ZOOM = 6;

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";
const btnPrimaryCls =
  "pressable rounded-lg bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60";
const btnSecondaryCls =
  "pressable rounded-lg border border-slate-300 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-white/20 dark:bg-white/10 dark:text-slate-200";
// Safety heatmap palette (spec): green → yellow → orange → red, gray = no data
const COLOR: Record<string, string> = {
  GREEN: "#16A36A", YELLOW: "#E5B52E", ORANGE: "#F28C28", RED: "#E5484D", GRAY: "#64748B",
};
const NEWS_COLORS: Record<string, string> = {
  ROAD: "#3b82f6", FIRE: "#ef4444", INFRASTRUCTURE: "#f97316", UNSAFE_AREA: "#8b5cf6",
  PUBLIC_ORDER: "#eab308", NATURAL_DISASTER: "#14b8a6", OTHER: "#64748b",
};
const NEWS_CAT_KEY: Record<string, string> = {
  ROAD: "map.newsCatRoad", FIRE: "map.newsCatFire", INFRASTRUCTURE: "map.newsCatInfra",
  UNSAFE_AREA: "map.newsCatUnsafe", PUBLIC_ORDER: "map.newsCatOrder",
  NATURAL_DISASTER: "map.newsCatDisaster", OTHER: "map.newsCatOther",
};
const CATEGORY_COLORS: Record<string, string> = {
  MEDICAL: "#ef4444", FIRE: "#f97316", CRIME: "#8b5cf6", TRAFFIC: "#eab308",
  HAZMAT: "#14b8a6", OTHER: "#64748b",
};
const POI_COLORS: Record<string, string> = {
  HOSPITAL: "#ef4444", SCHOOL: "#3b82f6", POLICE_POST: "#1d4ed8",
  FIRE_STATION: "#f97316", MARKET: "#22c55e", TRANSPORT: "#8b5cf6",
  CULTURE: "#ec4899", OTHER: "#64748b",
};
const poiIcon = (category: string) => L.divIcon({
  className: "",
  html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${POI_COLORS[category] ?? POI_COLORS.OTHER};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)"></div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});
const sosIcon = L.divIcon({
  className: "",
  html: `<div style="width:20px;height:20px;border-radius:50%;background:#dc2626;border:3px solid #fff;box-shadow:0 0 0 4px rgba(220,38,38,.35),0 2px 8px rgba(0,0,0,.4)"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});
const newsIcon = (category: string) => L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:50%;background:${NEWS_COLORS[category] ?? NEWS_COLORS.OTHER};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function colorOf(props: Record<string, unknown>, layer: string): string {
  const key = layer === "ai" ? "ai_color" : layer === "officer" ? "officer_color" : "official_color";
  const v = props[key];
  return typeof v === "string" && v in COLOR ? COLOR[v] : "#94a3b8";
}

/* ---------- small map helpers ---------- */

function FitBounds({ bounds }: { bounds: L.LatLngBoundsExpression | null }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [30, 30] });
  }, [bounds, map]);
  return null;
}

function MapClickCatcher({ onClick }: { onClick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onClick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function LocateControl({ onLocate, locating }: { onLocate: () => void; locating: boolean }) {
  const map = useMap();
  return (
    <button
      onClick={() => { map.invalidateSize(); onLocate(); }}
      className="absolute right-3 top-3 z-[1000] flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-slate-800 dark:ring-white/10"
      title="GPS"
    >
      <svg viewBox="0 0 24 24" className={`h-5 w-5 text-navy-700 ${locating ? "animate-pulse" : ""}`} fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        <circle cx="12" cy="12" r="8" />
      </svg>
    </button>
  );
}

function FullscreenControl({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className="absolute right-3 top-28 z-[1000] flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-slate-800 dark:ring-white/10"
      title={active ? "Exit fullscreen" : "Fullscreen"}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-navy-700" fill="none" stroke="currentColor" strokeWidth="2">
        {active ? (
          <path d="M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3" />
        ) : (
          <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
        )}
      </svg>
    </button>
  );
}

function ResetControl({ onReset }: { onReset: () => void }) {
  return (
    <button
      onClick={onReset}
      className="absolute right-3 top-16 z-[1000] flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-lg ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-slate-800 dark:ring-white/10"
      title="Reset"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-navy-700" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" /><path d="M3 3v5h5" />
      </svg>
    </button>
  );
}

const userIcon = L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 2px #2563eb,0 2px 8px rgba(0,0,0,.4)"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

/* ---------- report-at-point form ---------- */

function PointReportForm({
  point, onDone, onCancel,
}: { point: [number, number]; onDone: () => void; onCancel: () => void }) {
  const { t } = usePreferences();
  const [category, setCategory] = useState("OTHER");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const fd = new FormData();
      fd.append("description", description);
      fd.append("category", category);
      fd.append("latitude", String(point[0]));
      fd.append("longitude", String(point[1]));
      photos.slice(0, 5).forEach((p) => fd.append("photos", p));
      await api.post("/reports", fd, { headers: { "Content-Type": "multipart/form-data" } });
      onDone();
    } catch {
      setError(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-white/10 dark:text-slate-300">
        {point[0].toFixed(4)}, {point[1].toFixed(4)}
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{t("map.category")}</label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
          {Object.keys({ MEDICAL: 1, FIRE: 1, CRIME: 1, TRAFFIC: 1, HAZMAT: 1, OTHER: 1 }).map((c) => (
            <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{t("map.description")}</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} minLength={10} className={inputCls} placeholder={t("map.descriptionPlaceholder")} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{t("map.photosOptional")}</label>
        <input type="file" accept="image/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 5))} className="text-xs" />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button onClick={submit} disabled={busy || description.trim().length < 10} className={`${btnPrimaryCls} flex-1`}>{t("map.submitReport")}</button>
        <button onClick={onCancel} className={btnSecondaryCls}>{t("common.cancel")}</button>
      </div>
    </div>
  );
}

/* ---------- selected-territory panel ---------- */

interface Selection {
  kind: "district" | "region" | "mahalla" | "report" | "poi" | "sos" | "news";
  id: string;
  name: string;
  region?: string | null;
  district?: string | null;
  marker?: PublicReportMarker;
  poi?: MapPoi;
  sos?: SosMapEvent;
  news?: NewsPublic;
}

function TerritoryPanel({ selection, role, riskItem, onClose }: {
  selection: Selection;
  role: string;
  riskItem?: DistrictRiskItem | null;
  onClose: () => void;
}) {
  const { t, locale } = usePreferences();
  const [data, setData] = useState<DistrictReports | MahallaDetail | PublicReportMarker | null>(null);
  const [loading, setLoading] = useState(true);
  const [news, setNews] = useState<NewsPublic[]>([]);

  useEffect(() => {
    setLoading(true); setData(null); setNews([]);
    const req =
      selection.kind === "district" || selection.kind === "region"
        ? api.get<DistrictReports>("/geo/district-reports", { params: { feature_id: selection.id } })
        : selection.kind === "mahalla"
          ? api.get<MahallaDetail>(`/mahallas/${selection.id}`)
          : api.get<MarkersResponse>("/reports/markers", { params: { limit: 1 } });
    req.then((r) => setData(r.data as never)).catch(() => setData(null)).finally(() => setLoading(false));
    if (selection.kind === "district") {
      api.get<NewsPublic[]>("/geo/news", { params: { district_id: selection.id, days: 30 } })
        .then((r) => setNews(r.data)).catch(() => {});
    }
  }, [selection]);

  const isMahalla = selection.kind === "mahalla";
  const mah = isMahalla ? (data as MahallaDetail | null) : null;
  const area = !isMahalla ? (data as DistrictReports | null) : null;

  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-[900] max-h-[70vh] overflow-y-auto rounded-2xl border border-white/40 bg-white/90 p-5 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90 md:bottom-auto md:left-auto md:right-4 md:top-20 md:w-96">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-navy-900 dark:text-white">{selection.name}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {[selection.region, selection.district].filter(Boolean).join(" · ") || t(`map.${selection.kind}Info`)}
          </p>
        </div>
        <button onClick={onClose} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10" aria-label={t("map.closePanel")}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>
      </div>

      {loading && <p className="text-sm text-slate-500">{t("common.loading")}</p>}

      {mah && (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-slate-100 p-2 dark:bg-white/10">
              <div className="text-[10px] font-semibold uppercase text-slate-500">{t("mahalla.aiAssessment")}</div>
              <div className="font-bold" style={{ color: COLOR[mah.ai_assessment.color] ?? "#64748b" }}>
                {mah.ai_assessment.score} · {mah.ai_assessment.color}
              </div>
              <div className="text-[10px] text-slate-500">{t(`confidence.${mah.ai_assessment.confidence}`)}</div>
            </div>
            <div className="rounded-lg bg-slate-100 p-2 dark:bg-white/10">
              <div className="text-[10px] font-semibold uppercase text-slate-500">{t("mahalla.officerAssessment")}</div>
              {mah.current_assessment ? (
                <div className="font-bold" style={{ color: COLOR[mah.current_assessment.color] ?? "#64748b" }}>
                  {mah.current_assessment.color} · {mah.current_assessment.officer_name ?? "—"}
                </div>
              ) : <div className="text-slate-400">—</div>}
            </div>
          </div>
          {mah.current_assessment && mah.ai_assessment.color !== mah.current_assessment.color && (
            <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              {t("admin.discrepancy")}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-white/10">{t("map.openReports")}: {mah.unresolved_reports.length}</span>
            {mah.official_color && <span className="rounded-full px-2 py-0.5 text-xs text-white" style={{ background: COLOR[mah.official_color] }}>{t("colors." + mah.official_color)}</span>}
            {mah.status && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                {t(`verification.${mah.status}`)}
              </span>
            )}
          </div>
          {mah.last_verified_at && (
            <p className="text-[10px] text-slate-400">{t("myMahalla.lastVerified")}: {fmtDate(mah.last_verified_at, locale)}</p>
          )}
          {(mah.inspectors ?? []).length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500">{t("mahalla.preventionInspector")}</div>
              {mah.inspectors!.map((i) => (
                <div key={i.id} className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-white/5">
                  <div className="font-semibold">{i.full_name}{i.position ? ` · ${i.position}` : ""}</div>
                  {i.official_work_phone && <div className="text-slate-500">{i.official_work_phone}</div>}
                  {i.reception_schedule && <div className="text-slate-400">{i.reception_schedule}</div>}
                </div>
              ))}
            </div>
          )}
          {mah.territory_officer_name && (
            <p className="text-xs text-slate-500">{t("mahalla.territoryOfficer")}: <b>{mah.territory_officer_name}</b></p>
          )}
          {mah.contacts.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500">{t("mahalla.verifiedContacts")}</div>
              <ul className="space-y-1">
                {mah.contacts.slice(0, 5).map((c) => (
                  <li key={c.id} className="flex items-center justify-between text-xs">
                    <span>{c.name}{c.phone ? ` · ${c.phone}` : ""}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {role === "OFFICER" && <Link to="/officer/territory" className={`${btnSecondaryCls} block text-center text-sm`}>{t("map.manageTerritory")}</Link>}
        </div>
      )}

      {area && (
        <div className="space-y-2 text-sm">
          {riskItem && (
            <div className="rounded-lg border border-slate-200 p-2.5 dark:border-white/10">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-slate-500">{t("map.riskTitle")}</span>
                <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: COLOR[riskItem.level] ?? COLOR.GRAY }}>
                  {t(`colors.${riskItem.level}`)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded bg-slate-100 p-1.5 dark:bg-white/10">
                  <div className="text-sm font-bold text-navy-900 dark:text-white">{riskItem.score}</div>
                  <div className="text-[9px] uppercase text-slate-500">{t("map.riskScore")}</div>
                </div>
                <div className="rounded bg-slate-100 p-1.5 dark:bg-white/10">
                  <div className="text-sm font-bold text-navy-900 dark:text-white">{riskItem.verified_events}</div>
                  <div className="text-[9px] uppercase text-slate-500">{t("map.verifiedEvents")}</div>
                </div>
                <div className="rounded bg-slate-100 p-1.5 dark:bg-white/10">
                  <div className="text-sm font-bold text-navy-900 dark:text-white">{riskItem.reports_open}/{riskItem.reports_total}</div>
                  <div className="text-[9px] uppercase text-slate-500">{t("map.reportsCount")}</div>
                </div>
              </div>
              {riskItem.last_event_at && (
                <div className="mt-1.5 text-[10px] text-slate-400">{t("map.lastUpdate")}: {fmtDate(riskItem.last_event_at, locale)}</div>
              )}
            </div>
          )}
          <p className="text-xs text-slate-500">{t("map.totalReports")}: <b>{area.total}</b></p>
          {news.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500">{t("map.relatedNews")}</div>
              <ul className="space-y-1">
                {news.slice(0, 5).map((n) => (
                  <li key={n.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-white/5">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: NEWS_COLORS[n.category] ?? NEWS_COLORS.OTHER }} />
                      <span className="font-medium">{n.title}</span>
                    </div>
                    <div className="mt-0.5 pl-3.5 text-[10px] text-slate-400">
                      {t((NEWS_CAT_KEY[n.category] ?? "map.newsCatOther") as never)}
                      {" · "}{fmtDate(n.occurred_at, locale)} · {n.source_name}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {area.reports.length === 0 && <p className="text-slate-400">{t("map.noReportsInArea")}</p>}
          <ul className="max-h-56 space-y-1.5 overflow-y-auto">
            {area.reports.slice(0, 30).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-white/5">
                <span className="min-w-0 truncate"><CategoryLabel category={r.category} /> · {r.location_text ?? r.district_name ?? ""}</span>
                <StatusBadge status={r.status} />
              </li>
            ))}
          </ul>
          {area.total > 30 && <p className="text-[10px] text-slate-400">… +{area.total - 30}</p>}
        </div>
      )}
      {!loading && !data && <p className="text-sm text-slate-400">{t("common.noData")}</p>}
    </div>
  );
}

/* ---------- main page ---------- */

export function MapPage() {
  const { user } = useAuth();
  const { t } = usePreferences();
  const role = user?.role ?? "CITIZEN";

  const [boundaries, setBoundaries] = useState<GeoBoundaries | null>(null);
  const [mahallaGeo, setMahallaGeo] = useState<MahallaGeoJSON | null>(null);
  const [markers, setMarkers] = useState<PublicReportMarker[]>([]);
  const [bounds, setBounds] = useState<L.LatLngBoundsExpression | null>(null);

  const [boundaryMode, setBoundaryMode] = useState<"none" | "districts" | "regions" | "risk">("risk");
  const [showMahallas, setShowMahallas] = useState(true);
  const [showReports, setShowReports] = useState(true);
  const [showPois, setShowPois] = useState(true);
  const [showSos, setShowSos] = useState(true);
  const [showNews, setShowNews] = useState(true);
  const [newsItems, setNewsItems] = useState<NewsPublic[]>([]);
  const [riskDays, setRiskDays] = useState<number | null>(30);
  const [riskById, setRiskById] = useState<Record<string, DistrictRiskItem>>({});
  const [riskVersion, setRiskVersion] = useState(0);
  const [pois, setPois] = useState<MapPoi[]>([]);
  const [sosEvents, setSosEvents] = useState<SosMapEvent[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [assessmentLayer, setAssessmentLayer] = useState<"ai" | "officer" | "official">("ai");
  const [activeCats, setActiveCats] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [stats, setStats] = useState<MapStats | null>(null);
  const [regionFilter, setRegionFilter] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");

  const [selection, setSelection] = useState<Selection | null>(null);
  const [pickMode, setPickMode] = useState(false);
  const [pickPoint, setPickPoint] = useState<[number, number] | null>(null);
  const [reportDone, setReportDone] = useState(false);
  const [userPos, setUserPos] = useState<{ lat: number; lon: number; accuracy: number | null } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState("");
  const [locationCtx, setLocationCtx] = useState<LocationContext | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const mapRef = useRef<L.Map | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  /* ---------- data ---------- */
  useEffect(() => {
    api.get<GeoBoundaries>("/geo/boundaries").then((r) => setBoundaries(r.data)).catch(() => {});
    api.get<MahallaGeoJSON>("/mahallas/geojson").then((r) => {
      if (r.data.features.length) setMahallaGeo(r.data);
    }).catch(() => {});
    api.get<MapPoi[]>("/geo/pois").then((r) => setPois(r.data)).catch(() => {});
    api.get<MapStats>("/geo/map-stats").then((r) => setStats(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (role === "ADMIN" || role === "OFFICER") {
      api.get<SosMapEvent[]>("/sos/map-events").then((r) => setSosEvents(r.data)).catch(() => {});
    }
  }, [role]);

  /* ---------- safety heatmap + verified news ---------- */
  const loadRisk = useCallback(() => {
    api.get<DistrictRiskResponse>("/geo/district-risk", { params: riskDays ? { days: riskDays } : {} })
      .then((r) => {
        const map: Record<string, DistrictRiskItem> = {};
        for (const it of r.data.items) map[it.feature_id] = it;
        setRiskById(map);
        setRiskVersion((v) => v + 1);
      })
      .catch(() => setRiskVersion((v) => v + 1)); // backend down -> all districts stay GRAY, never hidden
  }, [riskDays]);

  useEffect(() => {
    loadRisk();
    // keep the heatmap in sync with newly verified news/reports
    const iv = setInterval(loadRisk, 60_000);
    const onVis = () => { if (document.visibilityState === "visible") loadRisk(); };
    const onDataChanged = () => loadRisk();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("sz:data-changed", onDataChanged);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("sz:data-changed", onDataChanged);
    };
  }, [loadRisk]);

  useEffect(() => {
    if (!showNews) { setNewsItems([]); return; }
    api.get<NewsPublic[]>("/geo/news", { params: { days: 90 } })
      .then((r) => setNewsItems(r.data)).catch(() => {});
  }, [showNews]);

  /* ---------- fullscreen ---------- */
  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(() => mapRef.current?.invalidateSize(), 120);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    if (!showReports) { setMarkers([]); return; }
    api.get<MarkersResponse>("/reports/markers", { params: { limit: 1000 } })
      .then((r) => setMarkers(r.data.items)).catch(() => {});
  }, [showReports]);

  const regions = boundaries?.regions.features ?? [];
  const districts = useMemo(
    () => (boundaries?.districts.features ?? []).filter((f) => !regionFilter || f.properties.region === regionFilter),
    [boundaries, regionFilter]
  );
  const regionNames = useMemo(() => [...new Set(regions.map((r) => r.properties.shapeName).filter(Boolean))].sort() as string[], [regions]);

  const filteredMarkers = useMemo(() => {
    const from = dateFrom ? new Date(dateFrom + "T00:00:00").getTime() : null;
    const to = dateTo ? new Date(dateTo + "T23:59:59").getTime() : null;
    return markers.filter((r) => {
      if (activeCats.length && !activeCats.includes(r.category)) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (from != null || to != null) {
        const ts = r.created_at ? new Date(r.created_at).getTime() : null;
        if (ts == null) return false;
        if (from != null && ts < from) return false;
        if (to != null && ts > to) return false;
      }
      return true;
    });
  }, [markers, activeCats, statusFilter, dateFrom, dateTo]);

  /* ---------- map search ---------- */
  interface SearchHit {
    key: string;
    label: string;
    sub: string;
    bounds?: L.LatLngBoundsExpression;
    point?: [number, number];
    selection?: Selection;
  }
  const searchHits = useMemo<SearchHit[]>(() => {
    const q = searchQ.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: SearchHit[] = [];
    const boundsOf = (geom: unknown) => {
      try { return L.geoJSON(geom as GeoJSON.GeoJsonObject).getBounds(); } catch { return undefined; }
    };
    for (const f of regions) {
      const name = String(f.properties.shapeName ?? "");
      if (name.toLowerCase().includes(q)) {
        hits.push({
          key: `r-${f.properties.shapeID}`, label: name, sub: t("map.searchRegion"),
          bounds: boundsOf(f.geometry),
          selection: { kind: "region", id: String(f.properties.shapeID ?? ""), name },
        });
      }
    }
    for (const f of districts) {
      const name = String(f.properties.shapeName ?? "");
      const region = String(f.properties.region ?? "");
      if (name.toLowerCase().includes(q) || region.toLowerCase().includes(q)) {
        hits.push({
          key: `d-${f.properties.shapeID}`, label: name, sub: region || t("map.searchDistrict"),
          bounds: boundsOf(f.geometry),
          selection: { kind: "district", id: String(f.properties.shapeID ?? ""), name, region: region || null },
        });
      }
    }
    for (const f of mahallaGeo?.features ?? []) {
      const p = f.properties as { id?: string; name?: string; district?: string | null };
      const name = String(p.name ?? "");
      if (name.toLowerCase().includes(q)) {
        hits.push({
          key: `m-${p.id}`, label: name, sub: p.district ?? t("map.layerMahallas"),
          bounds: boundsOf(f.geometry),
          selection: { kind: "mahalla", id: String(p.id ?? ""), name, district: p.district ?? null },
        });
      }
    }
    for (const p of pois) {
      if (p.name.toLowerCase().includes(q) || (p.address ?? "").toLowerCase().includes(q)) {
        hits.push({
          key: `p-${p.id}`, label: p.name, sub: t(`map.poiCategories.${p.category}`),
          point: [p.latitude, p.longitude],
          selection: { kind: "poi", id: p.id, name: p.name, poi: p },
        });
      }
    }
    for (const r of markers) {
      const label = `${r.report_number} ${r.location_text ?? ""}`.toLowerCase();
      if (label.includes(q) && r.latitude != null && r.longitude != null) {
        hits.push({
          key: `rpt-${r.id}`, label: r.report_number, sub: t(`reports.categories.${r.category}`),
          point: [r.latitude, r.longitude],
          selection: { kind: "report", id: r.id, name: r.report_number, marker: r },
        });
      }
    }
    return hits.slice(0, 10);
  }, [searchQ, regions, districts, mahallaGeo, pois, markers, t]);

  const pickSearchHit = useCallback((h: SearchHit) => {
    setSearchQ(""); setSearchOpen(false);
    if (h.bounds) { setBounds(h.bounds); mapRef.current?.fitBounds(h.bounds, { padding: [40, 40] }); }
    else if (h.point) mapRef.current?.flyTo(h.point, 15);
    if (h.selection) setSelection(h.selection);
  }, []);

  /* ---------- actions ---------- */
  const resetView = useCallback(() => {
    setBounds(null);
    mapRef.current?.flyTo(UZ_CENTER, UZ_ZOOM);
    setSelection(null); setPickMode(false); setPickPoint(null);
  }, []);

  const doLocate = useCallback(() => {
    if (!navigator.geolocation) { setLocNote(t("map.locationUnavailable")); return; }
    setLocating(true); setLocNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocating(false);
        const { latitude, longitude, accuracy } = pos.coords;
        setUserPos({ lat: latitude, lon: longitude, accuracy });
        mapRef.current?.flyTo([latitude, longitude], 13);
        try {
          const [geo, ctx] = await Promise.all([
            api.get("/geo/locate", { params: { lat: latitude, lon: longitude } }),
            api.get<LocationContext>("/citizens/me/location-context", { params: { lat: latitude, lon: longitude, accuracy } }).catch(() => null),
          ]);
          const g = geo.data;
          if (ctx?.data) setLocationCtx(ctx.data);
          if (g.district) {
            setSelection({ kind: "district", id: g.district.id, name: g.district.name, region: g.region?.name ?? null });
          } else if (g.region) {
            setSelection({ kind: "region", id: g.region.id, name: g.region.name });
          } else {
            setLocNote(t("map.outsideCountry"));
          }
        } catch { setLocNote(t("map.locationUnavailable")); }
      },
      (err) => {
        setLocating(false);
        setLocNote(err.code === err.PERMISSION_DENIED ? t("map.locationDenied") : t("map.locationUnavailable"));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }, [t]);

  const onMapClick = useCallback((lat: number, lon: number) => {
    if (pickMode) { setPickPoint([lat, lon]); setPickMode(false); }
  }, [pickMode]);

  const onFeatureClick = useCallback((kind: "district" | "region", f: GeoFeature) => {
    const p = f.properties;
    setSelection({
      kind,
      id: p.shapeID ?? "",
      name: p.shapeName ?? "—",
      region: kind === "district" ? (p.region ?? null) : null,
      district: kind === "region" ? null : p.shapeName ?? null,
    });
  }, []);

  const onMahallaClick = useCallback((f: { properties: { id: string; name: string; district: string | null } }) => {
    setSelection({ kind: "mahalla", id: f.properties.id, name: f.properties.name, district: f.properties.district });
  }, []);

  const boundaryFeatures = boundaryMode === "regions" ? regions
    : boundaryMode === "districts" || boundaryMode === "risk" ? districts : [];
  const boundaryKind = boundaryMode === "regions" ? "region" : "district";

  const styleFn = useCallback((feature?: GeoJSON.Feature, layer: "boundary" | "mahalla" = "boundary") => {
    if (layer === "mahalla" && feature) {
      return {
        fillColor: colorOf(feature.properties as Record<string, unknown>, assessmentLayer),
        fillOpacity: 0.35,
        color: "#475569",
        weight: 1,
        opacity: 0.7,
      };
    }
    if (boundaryMode === "risk" && feature) {
      const sid = String((feature.properties as Record<string, unknown>).shapeID ?? "");
      const level = riskById[sid]?.level ?? "GRAY";
      return {
        fillColor: COLOR[level] ?? COLOR.GRAY,
        // GRAY must stay clearly visible — spec: insufficient data is a color, not transparency
        fillOpacity: level === "GRAY" ? 0.38 : 0.48,
        color: "#0b1220",
        weight: 1.4,
        opacity: 0.95,
      };
    }
    return {
      fillColor: "#0f172a",
      fillOpacity: boundaryMode === "none" ? 0 : 0.04,
      color: "#334155",
      weight: 1.2,
      opacity: 0.8,
    };
  }, [boundaryMode, assessmentLayer, riskById]);

  const onEachBoundary = useCallback((feature?: GeoJSON.Feature, layer?: L.Layer) => {
    if (!feature) return;
    const f = feature as unknown as GeoFeature;
    layer?.on?.("click", () => onFeatureClick(boundaryKind as "district" | "region", f));
    if (boundaryMode === "risk") {
      const p = f.properties as Record<string, unknown>;
      const sid = String(p.shapeID ?? "");
      const item = riskById[sid];
      const path = layer as L.Path | undefined;
      path?.bindTooltip?.(
        `${String(p.shapeName ?? "")} — ${item ? `${item.level} · ${item.score}` : "GRAY"}`,
        { sticky: true }
      );
      // hover highlight
      const base = styleFn(feature);
      path?.on?.("mouseover", () => path.setStyle({ ...base, weight: 2.2, fillOpacity: Math.min(0.75, (base.fillOpacity ?? 0.4) + 0.18) }));
      path?.on?.("mouseout", () => path.setStyle(base));
    }
  }, [boundaryKind, onFeatureClick, boundaryMode, riskById, styleFn]);

  const onEachMahalla = useCallback((feature?: GeoJSON.Feature, layer?: L.Layer) => {
    if (!feature) return;
    const f = feature as unknown as { properties: { id: string; name: string; district: string | null } };
    layer?.on?.("click", () => onMahallaClick(f));
  }, [onMahallaClick]);

  return (
    <div
      ref={wrapRef}
      className={`relative w-full overflow-hidden border border-slate-200 shadow-lg dark:border-white/10 ${
        isFullscreen ? "fixed inset-0 z-[2000] h-screen rounded-none border-0" : "h-[calc(100vh-8.5rem)] min-h-[480px] rounded-2xl"
      }`}
    >
      <MapContainer
        center={UZ_CENTER}
        zoom={UZ_ZOOM}
        className="h-full w-full"
        ref={(m) => { mapRef.current = m; }}
        zoomControl={true}
        attributionControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds bounds={bounds} />
        <MapClickCatcher onClick={onMapClick} />

        {/* admin boundaries */}
        {boundaryMode !== "none" && boundaryFeatures.length > 0 && (
          <GeoJSON
            key={`b-${boundaryMode}-${regionFilter}-${districtFilter}-v${riskVersion}`}
            data={{ type: "FeatureCollection", features: boundaryFeatures } as GeoJSON.GeoJsonObject}
            style={styleFn}
            onEachFeature={onEachBoundary}
          />
        )}

        {/* verified mahalla polygons with assessment coloring */}
        {showMahallas && mahallaGeo && mahallaGeo.features.length > 0 && (
          <GeoJSON
            key={`m-${assessmentLayer}`}
            data={mahallaGeo as unknown as GeoJSON.GeoJsonObject}
            style={(f) => styleFn(f, "mahalla")}
            onEachFeature={onEachMahalla}
          />
        )}

        {/* report markers — clustered at low zoom */}
        {showReports && filteredMarkers.length > 0 && (
          <MarkerClusterLayer
            points={filteredMarkers
              .filter((r) => r.latitude != null && r.longitude != null)
              .map((r) => ({
                id: r.id,
                lat: r.latitude!,
                lon: r.longitude!,
                color: CATEGORY_COLORS[r.category] ?? CATEGORY_COLORS.OTHER,
                onClick: () => setSelection({ kind: "report", id: r.id, name: r.report_number, marker: r }),
              }))}
          />
        )}

        {/* verified public facilities (admin-managed) */}
        {showPois && pois.map((p) => (
          <Marker
            key={p.id}
            position={[p.latitude, p.longitude]}
            icon={poiIcon(p.category)}
            eventHandlers={{ click: () => setSelection({ kind: "poi", id: p.id, name: p.name, poi: p }) }}
          />
        ))}

        {/* SOS / backup events — staff only */}
        {(role === "ADMIN" || role === "OFFICER") && showSos && sosEvents.map((e) => (
          <Marker
            key={e.id}
            position={[e.latitude, e.longitude]}
            icon={sosIcon}
            eventHandlers={{ click: () => setSelection({ kind: "sos", id: e.id, name: e.id.slice(0, 8), sos: e }) }}
          />
        ))}

        {/* verified news events */}
        {showNews && newsItems.filter((n) => n.latitude != null && n.longitude != null).map((n) => (
          <Marker
            key={n.id}
            position={[n.latitude!, n.longitude!]}
            icon={newsIcon(n.category)}
            eventHandlers={{ click: () => setSelection({ kind: "news", id: n.id, name: n.title, district: n.district_name, news: n }) }}
          />
        ))}

        {/* user position */}
        {userPos && (
          <Marker position={[userPos.lat, userPos.lon]} icon={userIcon} />
        )}

        <LocateControl onLocate={doLocate} locating={locating} />
        <ResetControl onReset={resetView} />
        <FullscreenControl active={isFullscreen} onToggle={toggleFullscreen} />
      </MapContainer>

      {/* ---- live stats strip (real DB counts) ---- */}
      {stats && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-[900] flex -translate-x-1/2 gap-1.5 overflow-x-auto rounded-full border border-white/40 bg-white/85 px-2 py-1 shadow backdrop-blur-md dark:border-white/10 dark:bg-slate-900/85 max-md:max-w-[calc(100vw-6rem)]">
          {[
            { label: t("map.statObjects"), value: stats.reports_total + stats.pois_total, color: "#1677ff" },
            { label: t("map.statNew"), value: stats.reports_by_status.NEW ?? 0, color: "#eab308" },
            { label: t("map.statInProgress"), value: (stats.reports_by_status.ASSIGNED ?? 0) + (stats.reports_by_status.IN_PROGRESS ?? 0), color: "#3b82f6" },
            { label: t("map.statResolved"), value: stats.reports_resolved, color: "#16a34a" },
            ...(stats.sos_open != null ? [{ label: t("map.statSos"), value: stats.sos_open, color: "#dc2626" }] : []),
          ].map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.value} {s.label}
            </span>
          ))}
        </div>
      )}

      {/* ---- left control panel ---- */}
      <div className="pointer-events-none absolute left-3 top-3 z-[900] flex max-w-[calc(100%-6rem)] flex-col gap-2 md:max-w-xs max-md:inset-x-3 max-md:top-auto max-md:bottom-3">
        {filtersOpen ? (
          <div className="pointer-events-auto w-64 max-h-[70vh] space-y-2 overflow-y-auto rounded-2xl border border-white/40 bg-white/90 p-3 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90 max-md:w-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("map.layers")}</span>
              <button onClick={() => setFiltersOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            {/* search */}
            <div className="relative">
              <input
                className={inputCls + " !py-1.5 text-xs"}
                placeholder={t("common.searchPlaceholder")}
                value={searchQ}
                onChange={(e) => { setSearchQ(e.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
              />
              {searchOpen && searchHits.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-white/10 dark:bg-slate-900">
                  {searchHits.map((h) => (
                    <li key={h.key}>
                      <button
                        className="block w-full px-3 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-white/10"
                        onClick={() => pickSearchHit(h)}
                      >
                        <span className="font-medium text-navy-900 dark:text-white">{h.label}</span>
                        <span className="ml-1 text-slate-400">{h.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchOpen && searchQ.trim().length >= 2 && searchHits.length === 0 && (
                <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-400 shadow-lg dark:border-white/10 dark:bg-slate-900">
                  {t("common.noData")}
                </div>
              )}
            </div>

            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerBoundaries")}</span>
              <select value={boundaryMode} onChange={(e) => setBoundaryMode(e.target.value as never)} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-slate-800">
                <option value="none">{t("map.layerNone")}</option>
                <option value="districts">{t("map.searchDistrict")}</option>
                <option value="regions">{t("map.searchRegion")}</option>
                <option value="risk">{t("map.layerHeatmap")}</option>
              </select>
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerMahallas")}</span>
              <input type="checkbox" checked={showMahallas} onChange={(e) => setShowMahallas(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerReports")}</span>
              <input type="checkbox" checked={showReports} onChange={(e) => setShowReports(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerPois")}</span>
              <input type="checkbox" checked={showPois} onChange={(e) => setShowPois(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerNews")}</span>
              <input type="checkbox" checked={showNews} onChange={(e) => setShowNews(e.target.checked)} />
            </label>
            {(role === "ADMIN" || role === "OFFICER") && (
              <label className="flex items-center justify-between text-xs">
                <span>{t("map.layerSos")}</span>
                <input type="checkbox" checked={showSos} onChange={(e) => setShowSos(e.target.checked)} />
              </label>
            )}
            {boundaryMode === "risk" && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span>{t("map.riskWindow")}</span>
                <div className="flex items-center gap-1">
                  <select value={riskDays ?? ""} onChange={(e) => setRiskDays(e.target.value === "" ? null : Number(e.target.value))} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-slate-800">
                    <option value="1">{t("map.window24h")}</option>
                    <option value="7">{t("map.window7d")}</option>
                    <option value="30">{t("map.window30d")}</option>
                    <option value="">{t("map.windowAll")}</option>
                  </select>
                  <button
                    onClick={loadRisk}
                    title={t("map.refreshRisk")}
                    className="rounded border border-slate-300 px-1.5 py-0.5 text-xs hover:bg-slate-100 dark:border-white/20 dark:hover:bg-white/10"
                  >⟳</button>
                </div>
              </div>
            )}
            {showMahallas && (
              <label className="flex items-center justify-between text-xs">
                <span>{t("map.assessmentLayer")}</span>
                <select value={assessmentLayer} onChange={(e) => setAssessmentLayer(e.target.value as never)} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-slate-800">
                  <option value="ai">{t("map.layerAi")}</option>
                  <option value="officer">{t("map.layerOfficer")}</option>
                  <option value="official">{t("map.layerOfficial")}</option>
                </select>
              </label>
            )}

            {boundaryMode !== "none" && (
              <>
                <select value={regionFilter} onChange={(e) => { setRegionFilter(e.target.value); setDistrictFilter(""); }} className={inputCls + " !py-1 text-xs"}>
                  <option value="">{t("map.allRegions")}</option>
                  {regionNames.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                {boundaryMode === "districts" && (
                  <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} className={inputCls + " !py-1 text-xs"}>
                    <option value="">{t("map.allDistricts")}</option>
                    {districts.slice(0, 200).map((d) => (
                      <option key={d.properties.shapeID} value={d.properties.shapeID ?? ""}>
                        {d.properties.shapeName}{d.properties.region ? ` (${d.properties.region})` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}

            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500">{t("map.filterCategory")}</div>
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => setActiveCats([])}
                  className={`pressable rounded-full px-2 py-0.5 text-[11px] font-semibold ${activeCats.length === 0 ? "bg-navy-600 text-white" : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`}
                >{t("common.all")}</button>
                {Object.keys(CATEGORY_COLORS).map((c) => {
                  const on = activeCats.includes(c);
                  return (
                    <button
                      key={c}
                      onClick={() => setActiveCats(on ? activeCats.filter((x) => x !== c) : [...activeCats, c])}
                      className={`pressable flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${on ? "text-white" : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`}
                      style={on ? { background: CATEGORY_COLORS[c] } : undefined}
                    >
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: on ? "#fff" : CATEGORY_COLORS[c] }} />
                      {t(`reports.categories.${c}`)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls + " !py-1 text-xs"}>
                <option value="">{t("map.filterStatus")}: {t("common.all")}</option>
                {["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => <option key={s} value={s}>{t(`reports.statuses.${s}`)}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-1">
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputCls + " !py-1 text-[11px]"} title={t("map.filterFrom")} />
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputCls + " !py-1 text-[11px]"} title={t("map.filterTo")} />
              </div>
            </div>

            {role === "CITIZEN" && (
              <button
                onClick={() => { setPickMode(true); setPickPoint(null); }}
                className={`pressable rounded-lg px-2 py-1.5 text-xs font-semibold ${pickMode ? "bg-red-600 text-white" : "bg-navy-700 text-white"}`}
              >
                {pickMode ? t("map.reportHereHint") : t("map.reportHere")}
              </button>
            )}
          </div>
        ) : (
          <button onClick={() => setFiltersOpen(true)} className="pointer-events-auto rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold shadow-lg backdrop-blur dark:bg-slate-900/90">
            {t("map.layers")} ▸
          </button>
        )}
      </div>

      {/* ---- legend ---- */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[900] rounded-xl border border-white/40 bg-white/85 px-3 py-2 text-[10px] shadow backdrop-blur dark:border-white/10 dark:bg-slate-900/85">
        <div className="mb-1 font-bold uppercase tracking-wide text-slate-500">{t("map.legend")}</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {Object.entries(COLOR).map(([k, v]) => (
            <span key={k} className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: v }} /> {t(`colors.${k}`)}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-white" style={{ background: "#2563eb" }} /> {t("map.youAreHere")}
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-white" style={{ background: POI_COLORS.OTHER }} /> {t("map.layerPois")}
          </span>
          {showNews && (
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-white" style={{ background: NEWS_COLORS.OTHER }} /> {t("map.layerNews")}
            </span>
          )}
          {(role === "ADMIN" || role === "OFFICER") && (
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-white" style={{ background: "#dc2626" }} /> {t("map.layerSos")}
            </span>
          )}
          <span className="text-slate-400">· {t("map.sourceAttribution").split(",")[0]}</span>
        </div>
      </div>

      {/* ---- status toasts ---- */}
      {locNote && (
        <div className="absolute left-1/2 top-16 z-[950] -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-1.5 text-xs text-white shadow">
          {locNote}
        </div>
      )}
      {reportDone && (
        <div className="absolute left-1/2 top-16 z-[950] -translate-x-1/2 rounded-full bg-emerald-600/90 px-4 py-1.5 text-xs text-white shadow">
          {t("map.reportCreated")}
        </div>
      )}
      {locating && (
        <div className="absolute left-1/2 top-16 z-[950] -translate-x-1/2 rounded-full bg-navy-700/90 px-4 py-1.5 text-xs text-white shadow">
          {t("map.locating")}
        </div>
      )}

      {/* ---- pick point marker + form ---- */}
      {pickPoint && (
        <div className="absolute bottom-4 left-1/2 top-auto z-[950] w-[min(92vw,26rem)] -translate-x-1/2 rounded-2xl border border-white/40 bg-white/95 p-4 shadow-2xl backdrop-blur dark:border-white/10 dark:bg-slate-900/95">
          <PointReportForm
            point={pickPoint}
            onDone={() => { setReportDone(true); setPickPoint(null); setTimeout(() => setReportDone(false), 3000); }}
            onCancel={() => setPickPoint(null)}
          />
        </div>
      )}

      {/* ---- selected panel ---- */}
      {selection && ["district", "region", "mahalla"].includes(selection.kind) && (
        <TerritoryPanel
          selection={selection}
          role={role}
          riskItem={selection.kind === "district" ? riskById[selection.id] ?? null : null}
          onClose={() => setSelection(null)}
        />
      )}
      {selection?.kind === "news" && selection.news && (
        <NewsPeek selection={selection} onClose={() => setSelection(null)} />
      )}
      {selection?.kind === "report" && (
        <ReportPeek selection={selection} onClose={() => setSelection(null)} />
      )}
      {selection?.kind === "poi" && selection.poi && (
        <PoiPeek selection={selection} onClose={() => setSelection(null)} />
      )}
      {selection?.kind === "sos" && selection.sos && (
        <SosPeek selection={selection} onClose={() => setSelection(null)} />
      )}

      {/* location context mini-card */}
      {locationCtx && !selection && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-[900] w-64 rounded-xl border border-white/40 bg-white/85 p-3 text-xs shadow backdrop-blur dark:border-white/10 dark:bg-slate-900/85">
          <div className="font-bold text-navy-800 dark:text-white">{t("map.yourLocation")}</div>
          {locationCtx.current_mahalla ? (
            <div className="mt-1">{t("map.currentMahalla")}: <b>{locationCtx.current_mahalla.name}</b></div>
          ) : (
            <div className="mt-1 text-slate-500">{t("map.mahallaNotDetected")}</div>
          )}
          {locationCtx.home_mahalla && (
            <div className="mt-0.5 text-slate-500">{t("map.homeMahalla")}: {locationCtx.home_mahalla.name}</div>
          )}
          {locationCtx.accuracy != null && <div className="mt-0.5 text-slate-400">{t("map.accuracy")}: ±{Math.round(locationCtx.accuracy)} m</div>}
        </div>
      )}
    </div>
  );
}

function ReportPeek({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const r = selection.marker;
  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-[900] rounded-2xl border border-white/40 bg-white/90 p-4 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90 md:left-auto md:right-4 md:w-80">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-bold text-navy-900 dark:text-white">{selection.name}</h3>
          {r && (
            <p className="text-xs text-slate-500">
              <CategoryLabel category={r.category} /> · <StatusBadge status={r.status} />
              {r.district_name ? ` · ${r.district_name}` : ""}
              {r.location_text ? ` · ${r.location_text}` : ""}
            </p>
          )}
        </div>
        <button onClick={onClose} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
      </div>
      {r?.created_at && <p className="mt-1 text-[11px] text-slate-400">{fmtDate(r.created_at, locale)}</p>}
      {r?.latitude != null && r?.longitude != null && (
        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}</p>
      )}
      <p className="mt-2 text-xs text-slate-500">{t("map.dataNote")}</p>
      <Link to={`/reports/${selection.id}`} className={`${btnSecondaryCls} mt-3 block text-center text-sm`}>{t("map.viewDetails")}</Link>
    </div>
  );
}

function PoiPeek({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const p = selection.poi!;
  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-[900] rounded-2xl border border-white/40 bg-white/90 p-4 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90 md:left-auto md:right-4 md:w-80">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-bold text-navy-900 dark:text-white">{p.name}</h3>
          <p className="text-xs text-slate-500">
            {t(`map.poiCategories.${p.category}`)}
            {p.created_at ? ` · ${fmtDate(p.created_at, locale)}` : ""}
          </p>
        </div>
        <button onClick={onClose} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
      </div>
      <p className="mt-0.5 font-mono text-[11px] text-slate-400">{p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</p>
      {p.address && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{p.address}</p>}
      {p.phone && (
        <a href={`tel:${p.phone}`} className={`${btnSecondaryCls} mt-2 block text-center text-sm`}>
          {p.phone}
        </a>
      )}
      {p.description && <p className="mt-2 text-xs text-slate-500">{p.description}</p>}
    </div>
  );
}

function SosPeek({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const e = selection.sos!;
  const statusColor: Record<string, string> = {
    CREATED: "#d97706", SENT: "#2563eb", ACKNOWLEDGED: "#16a34a", CLOSED: "#64748b",
  };
  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-[900] rounded-2xl border border-red-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:border-red-900/50 dark:bg-slate-900/95 md:left-auto md:right-4 md:w-80">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-bold text-red-700 dark:text-red-400">
            {e.kind === "OFFICER_BACKUP" ? t("sos.backupRequest") : t("sos.title")}
          </h3>
          <p className="text-xs text-slate-500">
            <span className="font-semibold" style={{ color: statusColor[e.status] }}>{e.status}</span>
            {e.created_at ? ` · ${fmtDate(e.created_at, locale)}` : ""}
          </p>
        </div>
        <button onClick={onClose} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
      </div>
      <p className="mt-0.5 font-mono text-[11px] text-slate-400">{e.latitude.toFixed(5)}, {e.longitude.toFixed(5)}</p>
      {e.category && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{e.category}</p>}
      {e.description && <p className="mt-1 text-xs text-slate-500">{e.description}</p>}
      {e.accuracy != null && <p className="mt-1 text-[11px] text-slate-400">±{Math.round(e.accuracy)} m</p>}
    </div>
  );
}

function NewsPeek({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const n = selection.news!;
  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 right-4 z-[900] rounded-2xl border border-white/40 bg-white/90 p-4 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90 md:left-auto md:right-4 md:w-80">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-bold text-navy-900 dark:text-white">{n.title}</h3>
          <p className="text-xs text-slate-500">
            <span className="inline-block h-2 w-2 rounded-full align-middle" style={{ background: NEWS_COLORS[n.category] ?? NEWS_COLORS.OTHER }} />{" "}
            {t((NEWS_CAT_KEY[n.category] ?? "map.newsCatOther") as never)}
            {n.occurred_at ? ` · ${fmtDate(n.occurred_at, locale)}` : ""}
          </p>
        </div>
        <button onClick={onClose} className="pressable rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10">✕</button>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        {n.district_name ? `${n.district_name} · ` : ""}{t("map.layerNews")} · {n.source_name}
      </p>
      {n.latitude != null && n.longitude != null && (
        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{n.latitude.toFixed(5)}, {n.longitude.toFixed(5)}</p>
      )}
    </div>
  );
}
