import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Field, Input, PageHeading, PrimaryButton } from "../components/ui";
import { usePreferences } from "../context/PreferencesContext";

export function ForgotPasswordPage() {
  const { t } = usePreferences();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email });
    } finally {
      setLoading(false);
      setSent(true);
    }
  };

  return (
    <AuthLayout>
      <PageHeading title={t("forgot.title")} subtitle={t("forgot.subtitle")} />
      {sent ? (
        <div className="rounded-xl border border-navy-200 bg-navy-50 p-6 text-sm text-navy-800 dark:border-navy-800 dark:bg-navy-900/60 dark:text-navy-200">
          <p className="font-semibold">{t("forgot.sentTitle")}</p>
          <p className="mt-2 text-navy-700 dark:text-navy-300">{t("forgot.sentBody", { email })}</p>
          <p className="mt-4 text-xs text-navy-500 dark:text-navy-400">{t("forgot.devNote")}</p>
          <Link to="/login" className="mt-6 inline-block font-semibold text-navy-700 hover:text-navy-900 dark:text-navy-300 dark:hover:text-navy-100">
            {t("forgot.backToSignIn")}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5">
          <Field label={t("fields.email")}>
            <Input type="email" required placeholder={t("forgot.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <PrimaryButton loading={loading}>{t("forgot.submit")}</PrimaryButton>
          <p className="text-center text-sm text-slate-500 dark:text-slate-400">
            {t("forgot.remembered")}{" "}
            <Link to="/login" className="font-semibold text-navy-600 hover:text-navy-800 dark:text-navy-300 dark:hover:text-navy-100">
              {t("forgot.signIn")}
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
