import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { Card, TableShell, Td, Th } from "../../components/StatCard";
import { usePreferences } from "../../context/PreferencesContext";
import { fmtDate } from "../../types";
import type { EmergencyEvent } from "../../types";
import { adminNav } from "./AdminUsersPage";
import { RoleShell } from "../../components/RoleShell";

const inputCls =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-navy-900 outline-none focus:border-navy-500 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

const STATUS_STYLE: Record<string, string> = {
  CREATED: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
  SENT: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  ACKNOWLEDGED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  CLOSED: "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
};

export function AdminEmergencyPage() {
  const { t, locale } = usePreferences();
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    const params: Record<string, string> = {};
    if (kind) params.kind = kind;
    if (status) params.status = status;
    api.get<EmergencyEvent[]>("/admin/emergency", { params }).then((r) => setEvents(r.data)).catch(() => {});
  }, [kind, status]);
  useEffect(load, [load]);

  const act = async (id: string, action: string) => {
    setBusy(id + action);
    try {
      await api.post(`/admin/emergency/${id}/${action}`);
      load();
    } finally {
      setBusy("");
    }
  };

  const items = adminNav(t);

  return (
    <RoleShell title={t("sos.dispatcherTitle")} subtitle={t("sos.dispatcherSubtitle")} items={items}>
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls}>
            <option value="">{t("sos.filterKind")}: {t("common.all")}</option>
            <option value="CITIZEN_SOS">{t("sos.kindCitizen")}</option>
            <option value="OFFICER_BACKUP">{t("sos.kindBackup")}</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
            <option value="">{t("sos.filterStatus")}: {t("common.all")}</option>
            {["CREATED", "SENT", "ACKNOWLEDGED", "CLOSED"].map((s) => (
              <option key={s} value={s}>{t(`sos.statuses.${s}`)}</option>
            ))}
          </select>
        </div>

        {events.length === 0 ? (
          <p className="text-sm text-slate-400">{t("sos.noEventsDispatcher")}</p>
        ) : (
          <TableShell>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-white/10">
                  <Th>{t("sos.eventId")}</Th>
                  <Th>{t("sos.requester")}</Th>
                  <Th>{t("sos.eventKind")}</Th>
                  <Th>{t("sos.eventStatus")}</Th>
                  <Th>{t("sos.createdAt")}</Th>
                  <Th>{t("map.accuracy")}</Th>
                  <Th>{t("common.actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 dark:border-white/5">
                    <Td className="font-mono text-xs">{e.id.slice(0, 8)}</Td>
                    <Td>
                      <div className="font-medium">{e.user_name ?? "—"}</div>
                      <div className="text-xs text-slate-400">{e.user_role}</div>
                    </Td>
                    <Td>{t(e.kind === "CITIZEN_SOS" ? "sos.kindCitizen" : "sos.kindBackup")}</Td>
                    <Td>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[e.status]}`}>
                        {t(`sos.statuses.${e.status}`)}
                      </span>
                    </Td>
                    <Td className="text-xs text-slate-500">{fmtDate(e.created_at, locale)}</Td>
                    <Td className="text-xs text-slate-500">
                      {e.latitude != null ? `${e.latitude.toFixed(4)}, ${e.longitude?.toFixed(4)}` : "—"}
                      {e.accuracy != null && ` ±${Math.round(e.accuracy)}m`}
                    </Td>
                    <Td>
                      <div className="flex gap-1.5">
                        {e.status === "CREATED" && (
                          <button onClick={() => act(e.id, "send")} disabled={!!busy} className="rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50">
                            {t("sos.send")}
                          </button>
                        )}
                        {(e.status === "CREATED" || e.status === "SENT") && (
                          <button onClick={() => act(e.id, "acknowledge")} disabled={!!busy} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                            {t("sos.acknowledge")}
                          </button>
                        )}
                        {e.status !== "CLOSED" && (
                          <button onClick={() => act(e.id, "close")} disabled={!!busy} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold dark:border-white/20">
                            {t("sos.close")}
                          </button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        )}
      </Card>
    </RoleShell>
  );
}
