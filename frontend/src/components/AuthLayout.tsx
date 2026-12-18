import { ReactNode } from "react";
import { Logo } from "./Logo";
import { PreferencesMenu } from "./PreferencesMenu";
import { usePreferences } from "../context/PreferencesContext";

const STAT_VALUES = ["24/7", "AI", "RBAC"] as const;

export function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = usePreferences();
  const statLabels = [t("authLayout.statMonitoring"), t("authLayout.statDispatch"), t("authLayout.statRoles")];

  return (
    <div className="flex min-h-screen">
      {/* Brand panel */}
      <div className="relative hidden w-[45%] flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-800 via-navy-900 to-navy-950 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 30%, rgba(79,124,196,0.5) 0%, transparent 40%), radial-gradient(circle at 80% 70%, rgba(47,92,176,0.4) 0%, transparent 40%)",
          }}
        />
        <div className="relative flex items-start justify-between gap-4">
          <Logo light />
          <PreferencesMenu />
        </div>
        <div className="relative space-y-6">
          <h1 className="whitespace-pre-line text-4xl font-bold leading-tight">
            {t("authLayout.heading")}
          </h1>
          <p className="max-w-md text-navy-200">{t("authLayout.subheading")}</p>
          <div className="flex gap-8 pt-4 text-sm text-navy-300">
            {STAT_VALUES.map((value, i) => (
              <div key={value}>
                <div className="text-2xl font-bold text-white">{value}</div>
                <div>{statLabels[i]}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-xs text-navy-400">{t("authLayout.rights", { year: new Date().getFullYear() })}</div>
      </div>

      {/* Form panel */}
      <div className="relative flex flex-1 items-center justify-center px-6 py-12">
        <div className="absolute right-4 top-4 lg:hidden">
          <PreferencesMenu />
        </div>
        <div className="w-full max-w-md animate-fade-up">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <div className="glass rounded-2xl p-8 shadow-xl">{children}</div>
        </div>
      </div>
    </div>
  );
}
