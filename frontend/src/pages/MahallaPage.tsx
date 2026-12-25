import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Card } from "../components/StatCard";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate, InspectorBrief, MahallaBrief, MahallaDetail, MahallaListOut, Profile } from "../types";

const STATUS_COLOR: Record<string, string> = {
  VERIFIED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  PENDING_REVIEW: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  UNVERIFIED: "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300",
  OUTDATED: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
};

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-sm text-slate-800 dark:text-slate-100">{value}</div>
    </div>
  );
}

function InspectorCard({ insp }: { insp: InspectorBrief }) {
  const { t } = usePreferences();
  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
      <div className="flex items-start gap-3">
        {insp.photo_url ? (
          <img src={insp.photo_url} alt={insp.full_name} className="h-12 w-12 rounded-full object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-navy-100 text-lg font-bold text-navy-600 dark:bg-navy-800 dark:text-navy-200">
            {insp.full_name.charAt(0)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-900 dark:text-white">{insp.full_name}</div>
          {insp.position && <div className="text-xs text-slate-500 dark:text-slate-400">{insp.position}</div>}
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_COLOR[insp.status] ?? STATUS_COLOR.UNVERIFIED}`}>
            {t(`verification.${insp.status}`)}
          </span>
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label={t("mahalla.phone")} value={insp.official_work_phone} />
        <Field label={t("mahalla.office")} value={insp.office_address} />
        <Field label={t("mahalla.hours")} value={insp.reception_schedule} />
        <Field label="Email" value={insp.official_work_email} />
      </div>
      {insp.official_work_phone && (
        <a href={`tel:${insp.official_work_phone}`} className="mt-3 inline-block rounded-lg bg-navy-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-700">
          {t("myMahalla.call")} {insp.official_work_phone}
        </a>
      )}
    </div>
  );
}

export function MahallaPage() {
  const { t, locale } = usePreferences();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [detail, setDetail] = useState<MahallaDetail | null>(null);
  const [results, setResults] = useState<MahallaBrief[]>([]);
  const [q, setQ] = useState("");
  const [locNote, setLocNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openMahalla = useCallback((id: string) => {
    setLoading(true);
    api.get<MahallaDetail>(`/mahallas/${id}`)
      .then((r) => setDetail(r.data))
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    api.get<Profile>("/users/me").then((r) => {
      setProfile(r.data);
      if (r.data.home_mahalla_id) openMahalla(r.data.home_mahalla_id);
    }).catch(() => {});
  }, [openMahalla]);

  // debounced search
  useEffect(() => {
    if (!q.trim()) { setResults([]); return; }
    const h = setTimeout(() => {
      api.get<MahallaListOut>("/mahallas", { params: { q: q.trim() } })
        .then((r) => setResults(r.data.items.slice(0, 8)))
        .catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(h);
  }, [q]);

  const locate = () => {
    setLocNote(null);
    if (!navigator.geolocation) { setLocNote(t("map.locationUnavailable")); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        api.get<{ mahalla: MahallaBrief | null; reason: string }>("/mahallas/locate", {
          params: { lat: pos.coords.latitude, lon: pos.coords.longitude },
        }).then((r) => {
          if (r.data.mahalla) openMahalla(r.data.mahalla.id);
          else setLocNote(r.data.reason === "no_boundary_data" ? t("myMahalla.locateNoBoundary") : t("myMahalla.locateOutside"));
        }).catch(() => setLocNote(t("myMahalla.locateError")));
      },
      () => setLocNote(t("map.locationDenied")),
      { timeout: 10000 },
    );
  };

  const shown = detail;
  const isHome = detail && profile?.home_mahalla_id === detail.id;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Card title={t("myMahalla.title")}>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{t("myMahalla.subtitle")}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("myMahalla.searchPlaceholder")}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-navy-900 dark:text-white"
          />
          <button onClick={locate} className="rounded-lg bg-navy-600 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-700">
            {t("myMahalla.locateMe")}
          </button>
        </div>
        {locNote && <p className="mt-2 text-xs text-amber-600 dark:text-amber-300">{locNote}</p>}
        {results.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-white/5 dark:border-white/10">
            {results.map((m) => (
              <li key={m.id}>
                <button onClick={() => { setDetail(null); openMahalla(m.id); setQ(""); setResults([]); }} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="font-medium text-slate-800 dark:text-slate-100">{m.name}</span>
                  <span className="text-xs text-slate-500">{m.district_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {profile?.home_mahalla_id && !detail && !loading && (
          <button
            onClick={() => openMahalla(profile.home_mahalla_id!)}
            className="mt-3 rounded-lg bg-navy-600 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-700"
          >
            {t("myMahalla.profileMahalla")}
          </button>
        )}
      </Card>

      {loading && <p className="py-6 text-center text-sm text-slate-500">{t("common.loading")}</p>}

      {shown && (
        <Card title={shown.name}>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{shown.district_name ?? ""}{shown.region ? ` · ${shown.region}` : ""}</p>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_COLOR[shown.status] ?? STATUS_COLOR.UNVERIFIED}`}>
                {t(`verification.${shown.status}`)}
              </span>
              {shown.last_verified_at && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t("myMahalla.lastVerified")}: {fmtDate(shown.last_verified_at, locale)}
                </span>
              )}
              {isHome && <span className="rounded-full bg-navy-100 px-2.5 py-1 text-xs font-semibold text-navy-700 dark:bg-navy-800 dark:text-navy-200">{t("myMahalla.homeBadge")}</span>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("mahalla.address")} value={shown.official_address} />
              <Field label={t("myMahalla.chairman")} value={shown.chairman_name} />
              <Field label={t("mahalla.phone")} value={shown.official_phone} />
              <Field label="Email" value={shown.official_email} />
              <Field label={t("mahalla.hours")} value={shown.working_hours} />
              <Field label={t("myMahalla.source")} value={shown.information_source} />
            </div>

            {shown.public_services.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">{t("mahalla.services")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {shown.public_services.map((s) => (
                    <span key={s} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-white/10 dark:text-slate-200">{s}</span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-2 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">{t("mahalla.preventionInspector")}</div>
              {shown.inspectors.length === 0 ? (
                <p className="text-sm text-slate-400">{t("myMahalla.noData")}</p>
              ) : (
                <div className="space-y-3">{shown.inspectors.map((i) => <InspectorCard key={i.id} insp={i} />)}</div>
              )}
            </div>

            {shown.contacts.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">{t("mahalla.verifiedContacts")}</div>
                <ul className="space-y-1 text-sm">
                  {shown.contacts.map((c) => (
                    <li key={c.id} className="flex items-center justify-between">
                      <span className="text-slate-800 dark:text-slate-100">{c.name}{c.title ? ` · ${c.title}` : ""}</span>
                      {c.phone && <a className="text-navy-600 hover:underline dark:text-navy-300" href={`tel:${c.phone}`}>{c.phone}</a>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/map" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
                {t("myMahalla.openOnMap")}
              </Link>
              {shown.official_phone && (
                <a href={`tel:${shown.official_phone}`} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
                  {t("myMahalla.call")}
                </a>
              )}
              <Link to="/reports/new" className="rounded-lg bg-navy-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-700">
                {t("myMahalla.sendReport")}
              </Link>
              <Link to="/reports" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
                {t("nav.myReports")}
              </Link>
            </div>
          </div>
        </Card>
      )}

      {!shown && !loading && (
        <Card>
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">{t("myMahalla.empty")}</p>
        </Card>
      )}
    </div>
  );
}
