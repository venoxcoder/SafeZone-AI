import { useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../api/client";
import { Field, Input, PrimaryButton } from "../components/ui";
import { Card } from "../components/StatCard";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { LOCALES, Locale } from "../i18n";
import { fmtDate } from "../types";
import type { MahallaBrief, Profile } from "../types";
import { citizenNav } from "../components/Shells";
import { officerNav } from "./officer/OfficerDashboardPage";
import { adminNav } from "./admin/AdminUsersPage";
import { RoleShell } from "../components/RoleShell";

const selectCls =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-200 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-100";

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-4 py-3 dark:border-white/10">
      <span className="text-sm font-medium text-navy-900 dark:text-slate-200">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition ${checked ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const { t, locale, setLocale, theme, setTheme, resolvedTheme } = usePreferences();
  const fileRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [fullName, setFullName] = useState("");
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [mahallaQuery, setMahallaQuery] = useState("");
  const [mahallaResults, setMahallaResults] = useState<MahallaBrief[]>([]);
  const [homeMahalla, setHomeMahalla] = useState<MahallaBrief | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // password
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwMsg, setPwMsg] = useState("");

  // email
  const [emailForm, setEmailForm] = useState({ email: "", password: "", token: "" });
  const [emailMsg, setEmailMsg] = useState("");
  const [devToken, setDevToken] = useState("");

  const items = user?.role === "ADMIN" ? adminNav(t) : user?.role === "OFFICER" ? officerNav(t) : citizenNav(t);

  const load = () => {
    api.get<Profile>("/users/me").then((r) => {
      setProfile(r.data);
      setFullName(r.data.full_name);
      setPrefs(r.data.notification_prefs ?? {});
    }).catch(() => {});
    api.get<{ items: MahallaBrief[] }>("/mahallas", { params: { q: mahallaQuery || undefined } })
      .then((r) => setMahallaResults(r.data.items.slice(0, 20)))
      .catch(() => {});
  };
  useEffect(load, [mahallaQuery]);

  useEffect(() => {
    if (profile?.home_mahalla_id) {
      api.get<MahallaBrief>(`/mahallas/${profile.home_mahalla_id}`).then((r) => setHomeMahalla(r.data)).catch(() => {});
    }
  }, [profile?.home_mahalla_id]);

  const saveProfile = async () => {
    setMsg(""); setErr("");
    try {
      const { data } = await api.patch<Profile>("/users/me", { full_name: fullName, notification_prefs: prefs });
      setProfile(data);
      setMsg(t("profile.profileSaved"));
    } catch {
      setErr(t("profile.saveFailed"));
    }
  };

  const uploadAvatar = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const { data } = await api.post<Profile>("/users/me/avatar", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setProfile(data);
      setMsg(t("profile.profileSaved"));
    } catch {
      setErr(t("profile.saveFailed"));
    }
  };

  const setHome = async (m: MahallaBrief | null) => {
    try {
      await api.put("/citizens/me/home-mahalla", { mahalla_id: m?.id ?? null });
      setHomeMahalla(m);
      setProfile((p) => p ? { ...p, home_mahalla_id: m?.id ?? null } : p);
      setMsg(t("profile.profileSaved"));
    } catch {
      setErr(t("profile.saveFailed"));
    }
  };

  const changePassword = async () => {
    setPwMsg("");
    try {
      await api.post("/users/me/password", { current_password: pw.current, new_password: pw.next, confirm_password: pw.confirm });
      setPwMsg(t("profile.passwordChanged"));
      setPw({ current: "", next: "", confirm: "" });
    } catch {
      setPwMsg(t("profile.passwordError"));
    }
  };

  const requestEmail = async () => {
    setEmailMsg(""); setDevToken("");
    try {
      const { data } = await api.post("/users/me/email/request", { new_email: emailForm.email, password: emailForm.password });
      setEmailMsg(t("profile.emailChangeSent"));
      if (data.dev_token) setDevToken(data.dev_token);
      setEmailForm((f) => ({ ...f, email: "", password: "" }));
    } catch {
      setEmailMsg(t("profile.saveFailed"));
    }
  };

  const confirmEmail = async () => {
    setEmailMsg("");
    try {
      const { data } = await api.post<Profile>("/users/me/email/confirm", { token: emailForm.token || devToken });
      setProfile(data);
      setEmailMsg(t("profile.emailChanged"));
      setDevToken(""); setEmailForm((f) => ({ ...f, token: "" }));
    } catch {
      setEmailMsg(t("profile.saveFailed"));
    }
  };

  return (
    <RoleShell title={t("profile.title")} subtitle={t("profile.subtitle")} items={items}>
      <div className="mx-auto max-w-3xl space-y-6">
        {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">{msg}</div>}
        {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">{err}</div>}

        {/* account card */}
        <Card title={t("profile.title")}>
          <div className="flex items-start gap-5">
            <div className="relative">
              {profile?.avatar_url ? (
                <img src={fileUrl(profile.avatar_url)} alt="" className="h-20 w-20 rounded-full object-cover ring-2 ring-slate-200 dark:ring-white/10" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-navy-700 text-2xl font-bold text-white">
                  {(profile?.full_name ?? user?.full_name ?? "?")[0]}
                </div>
              )}
              <button onClick={() => fileRef.current?.click()} className="absolute -bottom-1 -right-1 rounded-full bg-navy-700 p-1.5 text-white shadow" title={t("profile.changePhoto")}>
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" /><circle cx="12" cy="13" r="4" /></svg>
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
            </div>
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field label={t("profile.fullName")}>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </Field>
              <Field label={t("profile.email")}>
                <Input value={profile?.email ?? ""} disabled />
                {profile?.pending_email && <span className="mt-1 block text-xs text-amber-600">{t("profile.pendingEmail")}: {profile.pending_email}</span>}
              </Field>
              <Field label={t("profile.username")}>
                <Input value={profile?.username ?? ""} disabled />
              </Field>
              <Field label={t("profile.role")}>
                <Input value={profile?.role ?? ""} disabled />
              </Field>
              <Field label={t("profile.memberSince")}>
                <Input value={profile ? fmtDate(profile.created_at, locale) : ""} disabled />
              </Field>
            </div>
          </div>
          <div className="mt-4">
            <PrimaryButton onClick={saveProfile} type="button">{t("common.save")}</PrimaryButton>
          </div>
        </Card>

        {/* home mahalla */}
        <Card title={t("profile.homeMahalla")}>
          <p className="mb-3 text-xs text-slate-500">{t("profile.homeMahallaHint")}</p>
          {homeMahalla && (
            <div className="mb-3 flex items-center justify-between rounded-lg bg-navy-50 px-4 py-2.5 dark:bg-navy-900/40">
              <span className="text-sm font-medium">{homeMahalla.name} <span className="text-slate-400">· {homeMahalla.district_name}</span></span>
              <button onClick={() => setHome(null)} className="text-xs text-red-500 hover:underline">{t("common.cancel")}</button>
            </div>
          )}
          <Input value={mahallaQuery} onChange={(e) => setMahallaQuery(e.target.value)} placeholder={t("profile.searchMahalla")} />
          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-white/10">
            {mahallaResults.length === 0 && <p className="p-3 text-sm text-slate-400">{t("profile.noMahallas")}</p>}
            {mahallaResults.map((m) => (
              <button key={m.id} onClick={() => setHome(m)} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                {m.name} <span className="text-xs text-slate-400">· {m.district_name}</span>
              </button>
            ))}
          </div>
        </Card>

        {/* preferences */}
        <Card title={t("profile.notifications")}>
          <div className="space-y-2">
            <Toggle checked={!!prefs.email} onChange={(v) => setPrefs((p) => ({ ...p, email: v }))} label={t("profile.notifEmail")} />
            <Toggle checked={!!prefs.sms} onChange={(v) => setPrefs((p) => ({ ...p, sms: v }))} label={t("profile.notifSms")} />
            <Toggle checked={!!prefs.push} onChange={(v) => setPrefs((p) => ({ ...p, push: v }))} label={t("profile.notifPush")} />
          </div>
        </Card>

        <Card title={t("profile.language")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("profile.language")}>
              <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className={selectCls}>
                {LOCALES.map((l) => <option key={l.code} value={l.code}>{l.nativeName}</option>)}
              </select>
            </Field>
            <Field label={t("profile.theme")}>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as "light" | "dark" | "system")}
                className={selectCls}
              >
                <option value="light">{t("common.themeLight")}</option>
                <option value="dark">{t("common.themeDark")}</option>
                <option value="system">{t("common.themeSystem")}</option>
              </select>
            </Field>
          </div>
          <p className="mt-2 text-xs text-slate-400">{t("common.themeSystem")}: {resolvedTheme}</p>
        </Card>

        {/* password */}
        <Card title={t("profile.changePassword")}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("profile.currentPassword")}>
              <Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            </Field>
            <Field label={t("profile.newPassword")}>
              <Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            </Field>
            <Field label={t("profile.confirmNewPassword")}>
              <Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </Field>
          </div>
          {pwMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{pwMsg}</p>}
          <div className="mt-3">
            <PrimaryButton type="button" onClick={changePassword} disabled={!pw.current || pw.next.length < 8 || pw.next !== pw.confirm}>
              {t("profile.changePasswordBtn")}
            </PrimaryButton>
          </div>
        </Card>

        {/* email change */}
        <Card title={t("profile.changeEmail")}>
          {profile?.pending_email && (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              {t("profile.pendingEmail")}: {profile.pending_email}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("profile.newEmail")}>
              <Input type="email" value={emailForm.email} onChange={(e) => setEmailForm({ ...emailForm, email: e.target.value })} />
            </Field>
            <Field label={t("profile.emailPassword")}>
              <Input type="password" value={emailForm.password} onChange={(e) => setEmailForm({ ...emailForm, password: e.target.value })} />
            </Field>
          </div>
          <div className="mt-3 flex gap-2">
            <PrimaryButton type="button" onClick={requestEmail} disabled={!emailForm.email || !emailForm.password}>
              {t("profile.requestEmailChange")}
            </PrimaryButton>
          </div>
          {devToken && (
            <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm dark:border-sky-900 dark:bg-sky-950/40">
              <p className="text-xs text-sky-700 dark:text-sky-300">{t("profile.emailChangeDevNote")}</p>
              <code className="mt-1 block break-all text-xs">{devToken}</code>
              <div className="mt-2 flex gap-2">
                <Input value={emailForm.token} onChange={(e) => setEmailForm({ ...emailForm, token: e.target.value })} placeholder={t("profile.confirmEmailToken")} />
                <PrimaryButton type="button" onClick={confirmEmail}>{t("profile.confirmEmailBtn")}</PrimaryButton>
              </div>
            </div>
          )}
          {emailMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{emailMsg}</p>}
        </Card>
      </div>
    </RoleShell>
  );
}
