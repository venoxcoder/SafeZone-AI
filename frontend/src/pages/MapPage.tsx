import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CircleMarker,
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
  GeoBoundaries,
  GeoFeature,
  LocationContext,
  MahallaDetail,
  MahallaGeoJSON,
  MarkersResponse,
  PublicReportMarker,
} from "../types";
import { CategoryLabel, StatusBadge } from "../components/Badges";

const UZ_CENTER: [number, number] = [41.3, 64.5];
const UZ_ZOOM = 6;

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";
const btnPrimaryCls =
  "pressable rounded-lg bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60";
const btnSecondaryCls =
  "pressable rounded-lg border border-slate-300 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-white/20 dark:bg-white/10 dark:text-slate-200";
const COLOR: Record<string, string> = { RED: "#dc2626", YELLOW: "#d97706", GREEN: "#16a34a" };
const CATEGORY_COLORS: Record<string, string> = {
  MEDICAL: "#ef4444", FIRE: "#f97316", CRIME: "#8b5cf6", TRAFFIC: "#eab308",
  HAZMAT: "#14b8a6", OTHER: "#64748b",
};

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
  kind: "district" | "region" | "mahalla" | "report";
  id: string;
  name: string;
  region?: string | null;
  district?: string | null;
  marker?: PublicReportMarker;
}

function TerritoryPanel({ selection, role, onClose }: {
  selection: Selection;
  role: string;
  onClose: () => void;
}) {
  const { t } = usePreferences();
  const [data, setData] = useState<DistrictReports | MahallaDetail | PublicReportMarker | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true); setData(null);
    const req =
      selection.kind === "district" || selection.kind === "region"
        ? api.get<DistrictReports>("/geo/district-reports", { params: { feature_id: selection.id } })
        : selection.kind === "mahalla"
          ? api.get<MahallaDetail>(`/mahallas/${selection.id}`)
          : api.get<MarkersResponse>("/reports/markers", { params: { limit: 1 } });
    req.then((r) => setData(r.data as never)).catch(() => setData(null)).finally(() => setLoading(false));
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
          </div>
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
          <p className="text-xs text-slate-500">{t("map.totalReports")}: <b>{area.total}</b></p>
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

  const [boundaryMode, setBoundaryMode] = useState<"none" | "districts" | "regions">("districts");
  const [showMahallas, setShowMahallas] = useState(true);
  const [showReports, setShowReports] = useState(true);
  const [assessmentLayer, setAssessmentLayer] = useState<"ai" | "officer" | "official">("ai");
  const [catFilter, setCatFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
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

  /* ---------- data ---------- */
  useEffect(() => {
    api.get<GeoBoundaries>("/geo/boundaries").then((r) => setBoundaries(r.data)).catch(() => {});
    api.get<MahallaGeoJSON>("/mahallas/geojson").then((r) => {
      if (r.data.features.length) setMahallaGeo(r.data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!showReports) { setMarkers([]); return; }
    const params: Record<string, string | number> = { limit: 1000 };
    if (catFilter) params.category = catFilter;
    if (statusFilter) params.status = statusFilter;
    api.get<MarkersResponse>("/reports/markers", { params })
      .then((r) => setMarkers(r.data.items)).catch(() => {});
  }, [showReports, catFilter, statusFilter]);

  const regions = boundaries?.regions.features ?? [];
  const districts = useMemo(
    () => (boundaries?.districts.features ?? []).filter((f) => !regionFilter || f.properties.region === regionFilter),
    [boundaries, regionFilter]
  );
  const regionNames = useMemo(() => [...new Set(regions.map((r) => r.properties.shapeName).filter(Boolean))].sort() as string[], [regions]);

  const filteredMarkers = markers;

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

  const boundaryFeatures = boundaryMode === "districts" ? districts : boundaryMode === "regions" ? regions : [];
  const boundaryKind = boundaryMode === "districts" ? "district" : "region";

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
    return {
      fillColor: "#0f172a",
      fillOpacity: boundaryMode === "none" ? 0 : 0.04,
      color: "#334155",
      weight: 1.2,
      opacity: 0.8,
    };
  }, [boundaryMode, assessmentLayer]);

  const onEachBoundary = useCallback((feature?: GeoJSON.Feature, layer?: L.Layer) => {
    if (!feature) return;
    const f = feature as unknown as GeoFeature;
    layer?.on?.("click", () => onFeatureClick(boundaryKind as "district" | "region", f));
  }, [boundaryKind, onFeatureClick]);

  const onEachMahalla = useCallback((feature?: GeoJSON.Feature, layer?: L.Layer) => {
    if (!feature) return;
    const f = feature as unknown as { properties: { id: string; name: string; district: string | null } };
    layer?.on?.("click", () => onMahallaClick(f));
  }, [onMahallaClick]);

  return (
    <div className="relative h-[calc(100vh-8.5rem)] min-h-[480px] w-full overflow-hidden rounded-2xl border border-slate-200 shadow-lg dark:border-white/10">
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
            key={`b-${boundaryMode}-${regionFilter}-${districtFilter}`}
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

        {/* report markers */}
        {showReports && filteredMarkers.map((r) =>
          r.latitude != null && r.longitude != null ? (
            <CircleMarker
              key={r.id}
              center={[r.latitude, r.longitude]}
              radius={7}
              pathOptions={{
                color: "#fff",
                weight: 1.5,
                fillColor: CATEGORY_COLORS[r.category] ?? CATEGORY_COLORS.OTHER,
                fillOpacity: 0.9,
              }}
              eventHandlers={{ click: () => setSelection({ kind: "report", id: r.id, name: r.report_number, marker: r }) }}
            />
          ) : null
        )}

        {/* user position */}
        {userPos && (
          <Marker position={[userPos.lat, userPos.lon]} icon={userIcon} />
        )}

        <LocateControl onLocate={doLocate} locating={locating} />
        <ResetControl onReset={resetView} />
      </MapContainer>

      {/* ---- left control panel ---- */}
      <div className="pointer-events-none absolute left-3 top-3 z-[900] flex max-w-[calc(100%-6rem)] flex-col gap-2 md:max-w-xs">
        {filtersOpen ? (
          <div className="pointer-events-auto w-64 space-y-2 rounded-2xl border border-white/40 bg-white/90 p-3 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/90">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("map.layers")}</span>
              <button onClick={() => setFiltersOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>

            <label className="flex items-center justify-between text-xs">
              <span>{t("map.layerBoundaries")}</span>
              <select value={boundaryMode} onChange={(e) => setBoundaryMode(e.target.value as never)} className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-white/20 dark:bg-slate-800">
                <option value="none">{t("map.layerNone")}</option>
                <option value="districts">{t("map.searchDistrict")}</option>
                <option value="regions">{t("map.searchRegion")}</option>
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

            <div className="grid grid-cols-2 gap-1.5">
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={inputCls + " !py-1 text-xs"}>
                <option value="">{t("map.filterCategory")}: {t("common.all")}</option>
                {Object.keys(CATEGORY_COLORS).map((c) => <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>)}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls + " !py-1 text-xs"}>
                <option value="">{t("map.filterStatus")}: {t("common.all")}</option>
                {["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((s) => <option key={s} value={s}>{t(`reports.statuses.${s}`)}</option>)}
              </select>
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
      {selection && selection.kind !== "report" && (
        <TerritoryPanel
          selection={selection}
          role={role}
          onClose={() => setSelection(null)}
        />
      )}
      {selection?.kind === "report" && (
        <ReportPeek selection={selection} onClose={() => setSelection(null)} />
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
      <p className="mt-2 text-xs text-slate-500">{t("map.dataNote")}</p>
      <Link to={`/reports/${selection.id}`} className={`${btnSecondaryCls} mt-3 block text-center text-sm`}>{t("map.viewDetails")}</Link>
    </div>
  );
}
