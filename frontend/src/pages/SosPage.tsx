import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import { Card } from "../components/StatCard";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { fmtDate } from "../types";
import type { EmergencyEvent } from "../types";
import { citizenNav } from "../components/Shells";
import { RoleShell } from "../components/RoleShell";
import { officerNav } from "./officer/OfficerDashboardPage";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

const OFFICIAL = [
  { key: "callPolice", number: "102", label: "sos.callPolice" },
  { key: "callAmbulance", number: "103", label: "sos.callAmbulance" },
  { key: "callFire", number: "101", label: "sos.callFire" },
  { key: "callGas", number: "104", label: "sos.callGas" },
] as const;

function StatusChip({ status }: { status: EmergencyEvent["status"] }) {
  const { t } = usePreferences();
  const styles: Record<string, string> = {
    CREATED: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
    SENT: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
    ACKNOWLEDGED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    CLOSED: "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  };
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[status]}`}>{t(`sos.statuses.${status}`)}</span>;
}

function EventsTable({ events }: { events: EmergencyEvent[] }) {
  const { t, locale } = usePreferences();
  if (events.length === 0) return <p className="text-sm text-slate-400">{t("sos.noEvents")}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
            <th className="py-2 pr-3">{t("sos.eventId")}</th>
            <th className="py-2 pr-3">{t("sos.eventKind")}</th>
            <th className="py-2 pr-3">{t("sos.eventStatus")}</th>
            <th className="py-2 pr-3">{t("sos.createdAt")}</th>
            <th className="py-2">{t("map.accuracy")}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} className="border-b border-slate-100 dark:border-white/5">
              <td className="py-2 pr-3 font-mono text-xs">{e.id.slice(0, 8)}</td>
              <td className="py-2 pr-3">{t(e.kind === "CITIZEN_SOS" ? "sos.kindCitizen" : "sos.kindBackup")}</td>
              <td className="py-2 pr-3"><StatusChip status={e.status} /></td>
              <td className="py-2 pr-3 text-xs text-slate-500">{fmtDate(e.created_at, locale)}</td>
              <td className="py-2 text-xs text-slate-500">
                {e.latitude != null ? `${e.latitude.toFixed(4)}, ${e.longitude?.toFixed(4)}` : "—"}
                {e.accuracy != null && ` (±${Math.round(e.accuracy)}m)`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OfficialNumbers() {
  const { t } = usePreferences();
  return (
    <Card title={t("sos.officialNumbers")}>
      <p className="mb-3 text-xs text-slate-500">{t("sos.officialNote")}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {OFFICIAL.map((o) => (
          <a
            key={o.number}
            href={`tel:${o.number}`}
            className="pressable liftable flex flex-col items-center rounded-xl border border-slate-200 bg-white/70 p-4 text-center transition hover:border-red-300 dark:border-white/10 dark:bg-white/5"
          >
            <span className="text-2xl font-black text-red-600">{o.number}</span>
            <span className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">{t(o.label)}</span>
          </a>
        ))}
      </div>
    </Card>
  );
}

export function SosPage() {
  const { user } = useAuth();
  const { t } = usePreferences();
  const isOfficer = user?.role === "OFFICER";
  const items = isOfficer ? officerNav(t) : citizenNav(t);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [pos, setPos] = useState<{ lat: number; lon: number; accuracy: number | null } | null>(null);
  const [locState, setLocState] = useState<"idle" | "loading" | "granted" | "denied">("idle");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [events, setEvents] = useState<EmergencyEvent[]>([]);

  const loadEvents = useCallback(() => {
    api.get<EmergencyEvent[]>("/sos/events/mine").then((r) => setEvents(r.data)).catch(() => {});
  }, []);
  useEffect(loadEvents, [loadEvents]);

  const requestLocation = () => {
    setLocState("loading");
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });
        setLocState("granted");
      },
      () => setLocState("denied"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const submit = async () => {
    setBusy(true); setFeedback("");
    try {
      const endpoint = isOfficer ? "/officer/backup" : "/sos/events";
      const { data } = await api.post<EmergencyEvent>(endpoint, {
        description: description || null,
        category: isOfficer ? null : category,
        latitude: pos?.lat ?? null,
        longitude: pos?.lon ?? null,
        accuracy: pos?.accuracy ?? null,
      });
      setFeedback(`${t(isOfficer ? "sos.backupSent" : "sos.sosSent")} — ${data.id.slice(0, 8)}`);
      setConfirmOpen(false);
      setDescription(""); setPos(null); setLocState("idle");
      loadEvents();
    } catch {
      setFeedback(t("sos.sosFailed"));
    } finally {
      setBusy(false);
    }
  };

  const title = isOfficer ? t("sos.backupTitle") : t("sos.title");
  const subtitle = isOfficer ? t("sos.backupSubtitle") : t("sos.subtitle");

  return (
    <RoleShell title={title} subtitle={subtitle} items={items}>
      <div className="mx-auto max-w-4xl space-y-6">
        {/* hero button */}
        <Card>
          <div className="flex flex-col items-center py-6 text-center">
            <button
              onClick={() => setConfirmOpen(true)}
              className="pressable liftable flex h-36 w-36 items-center justify-center rounded-full bg-gradient-to-br from-red-500 to-red-700 text-3xl font-black tracking-widest text-white shadow-2xl shadow-red-500/40 ring-8 ring-red-100 transition hover:scale-105 dark:ring-red-950"
            >
              {isOfficer ? t("sos.requestBackup") : t("sos.emergencyButton")}
            </button>
            <p className="mt-4 max-w-md text-xs text-slate-500">
              {isOfficer ? t("sos.backupSubtitle") : t("sos.emergencyConfirmBody")}
            </p>
            {feedback && <p className="mt-3 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{feedback}</p>}
          </div>
        </Card>

        <OfficialNumbers />

        <Card title={t("sos.myEvents")}>
          <EventsTable events={events} />
        </Card>
      </div>

      {confirmOpen && (
      <Modal onClose={() => setConfirmOpen(false)} title={isOfficer ? t("sos.requestBackup") : t("sos.emergencyConfirmTitle")}>
        <div className="space-y-4">
          {!isOfficer && (
            <div>
              <label className="mb-1 block text-sm font-medium">{t("sos.categoryLabel")}</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                {Object.keys({ MEDICAL: 1, FIRE: 1, CRIME: 1, TRAFFIC: 1, HAZMAT: 1, OTHER: 1 }).map((c) => (
                  <option key={c} value={c}>{t(`reports.categories.${c}`)}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium">{t("map.description")}</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={inputCls} placeholder={t("sos.descriptionPlaceholder")} />
          </div>

          {/* GPS consent */}
          <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t("sos.getLocation")}</span>
              <button onClick={requestLocation} disabled={locState === "loading"} className="rounded-lg bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                {locState === "loading" ? "…" : pos ? "✓" : "GPS"}
              </button>
            </div>
            {pos && (
              <p className="mt-2 text-xs text-slate-500">
                {pos.lat.toFixed(5)}, {pos.lon.toFixed(5)} · {t("sos.accuracyLabel")}: ±{Math.round(pos.accuracy ?? 0)} m — {t("sos.locationGranted")}
              </p>
            )}
            {locState === "denied" && <p className="mt-2 text-xs text-amber-600">{t("sos.locationDenied")}</p>}
          </div>

          {!isOfficer && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              {t("sos.emergencyConfirmBody")}
            </p>
          )}

          <div className="flex gap-2">
            <button onClick={submit} disabled={busy} className="pressable flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50">
              {busy ? "…" : t("sos.submitSos")}
            </button>
            <button onClick={() => setConfirmOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm dark:border-white/20">{t("common.cancel")}</button>
          </div>
        </div>
      </Modal>
      )}
    </RoleShell>
  );
}
