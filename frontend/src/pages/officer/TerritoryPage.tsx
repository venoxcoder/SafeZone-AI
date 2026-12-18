import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { Card } from "../../components/StatCard";
import { RoleShell } from "../../components/RoleShell";
import { officerNav } from "./OfficerDashboardPage";
import { usePreferences } from "../../context/PreferencesContext";
import { fmtDate } from "../../types";
import type { TerritoryOut } from "../../types";

const COLORS = ["GREEN", "YELLOW", "RED"] as const;
const COLOR_HEX: Record<string, string> = { GREEN: "#16a34a", YELLOW: "#d97706", RED: "#dc2626" };

export function TerritoryPage() {
  const { t, locale } = usePreferences();
  const [data, setData] = useState<TerritoryOut | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [color, setColor] = useState<string>("");
  const [explanation, setExplanation] = useState("");
  const [problems, setProblems] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = () => {
    api.get<TerritoryOut>("/officer/territory")
      .then((r) => { setData(r.data); setForbidden(false); })
      .catch((e) => { if (e?.response?.status === 403) setForbidden(true); });
  };
  useEffect(load, []);

  const submit = async () => {
    setBusy(true); setMsg("");
    try {
      await api.post("/officer/territory/assessments", {
        color,
        explanation,
        problems: problems.split("\n").map((s) => s.trim()).filter(Boolean),
        photo_urls: [],
      });
      setMsg(t("territory.assessmentSubmitted"));
      setExplanation(""); setProblems(""); setColor("");
      load();
    } catch {
      setMsg(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const items = officerNav(t);

  if (forbidden) {
    return (
      <RoleShell title={t("territory.title")} subtitle={t("territory.subtitle")} items={items}>
        <Card><p className="text-sm text-slate-500">{t("common.errorGeneric")}</p></Card>
      </RoleShell>
    );
  }

  return (
    <RoleShell title={t("territory.title")} subtitle={t("territory.subtitle")} items={items}>
      {!data ? (
        <p className="text-sm text-slate-500">{t("common.loading")}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <Card title={data.mahalla.name}>
              <p className="text-sm text-slate-500">{data.mahalla.district_name} · {data.mahalla.region}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-white/5">
                  <div className="text-xs font-semibold uppercase text-slate-500">{t("territory.aiVsOfficer")} · AI</div>
                  <div className="mt-1 text-2xl font-bold" style={{ color: COLOR_HEX[data.ai_assessment.color] ?? "#64748b" }}>
                    {data.ai_assessment.score}
                  </div>
                  <div className="text-xs text-slate-500">{data.ai_assessment.color} · {t(`confidence.${data.ai_assessment.confidence}`)}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-white/5">
                  <div className="text-xs font-semibold uppercase text-slate-500">{t("mahalla.officerAssessment")}</div>
                  {data.current_assessment ? (
                    <>
                      <div className="mt-1 text-2xl font-bold" style={{ color: COLOR_HEX[data.current_assessment.color] ?? "#64748b" }}>
                        {data.current_assessment.color}
                      </div>
                      <div className="text-xs text-slate-500">
                        {data.current_assessment.officer_name} · {data.current_assessment.status}
                        {data.ai_assessment.color !== data.current_assessment.color && (
                          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">{t("admin.discrepancy")}</span>
                        )}
                      </div>
                    </>
                  ) : <div className="mt-1 text-sm text-slate-400">—</div>}
                </div>
              </div>
              {data.current_assessment?.explanation && (
                <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300">{data.current_assessment.explanation}</p>
              )}
            </Card>

            <Card title={t("territory.submitAssessment")}>
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-sm font-medium text-navy-900 dark:text-slate-200">{t("territory.selectColor")}</div>
                  <div className="flex gap-2">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setColor(c)}
                        className={`pressable flex-1 rounded-xl border-2 px-3 py-3 text-sm font-bold transition ${
                          color === c ? "border-current" : "border-slate-200 dark:border-white/10"
                        }`}
                        style={{ color: COLOR_HEX[c], background: color === c ? `${COLOR_HEX[c]}22` : "transparent" }}
                      >
                        {t(`colors.${c}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-navy-900 dark:text-slate-200">{t("territory.explanation")}</label>
                  <textarea
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    rows={3}
                    minLength={3}
                    placeholder={t("territory.explanationPlaceholder")}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-navy-900 dark:text-slate-200">{t("territory.problems")}</label>
                  <textarea
                    value={problems}
                    onChange={(e) => setProblems(e.target.value)}
                    rows={2}
                    placeholder={t("territory.problemPlaceholder")}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100"
                  />
                </div>
                {msg && <p className="text-sm text-emerald-600">{msg}</p>}
                <button
                  onClick={submit}
                  disabled={busy || !color || explanation.trim().length < 3}
                  className="pressable w-full rounded-lg bg-navy-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-50"
                >
                  {t("territory.submitAssessment")}
                </button>
              </div>
            </Card>
          </div>

          <Card title={t("territory.history")}>
            {data.history.length === 0 ? (
              <p className="text-sm text-slate-400">{t("territory.noAssessments")}</p>
            ) : (
              <ul className="space-y-3">
                {data.history.map((a) => (
                  <li key={a.id} className={`rounded-xl border p-3 text-sm ${a.is_current ? "border-navy-300 bg-navy-50/50 dark:border-navy-700 dark:bg-navy-900/30" : "border-slate-200 dark:border-white/10"}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold" style={{ color: COLOR_HEX[a.color] }}>{t(`colors.${a.color}`)}</span>
                      <span className="text-xs text-slate-400">{fmtDate(a.created_at, locale)}</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{a.explanation}</p>
                    <p className="mt-1 text-xs text-slate-400">{a.officer_name} · {t(`assessmentStatus.${a.status}`)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </RoleShell>
  );
}
