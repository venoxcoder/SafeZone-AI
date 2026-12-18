import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { AuthLayout } from "../components/AuthLayout";
import { Field, FormError, Input, PageHeading, SubmitButton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";

export function LoginPage() {
  const { login } = useAuth();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(identifier.trim(), password);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 429) {
          setError(t("login.errors.rateLimited"));
        } else {
          setError(t("login.errors.invalidCredentials"));
        }
      } else {
        setError(t("login.errors.generic"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <PageHeading title={t("login.title")} subtitle={t("login.subtitle")} />
      <form onSubmit={onSubmit} className="space-y-5">
        <FormError message={error} />
        <Field label={t("login.identifierLabel")}>
          <Input
            type="text"
            autoComplete="username"
            placeholder={t("login.identifierPlaceholder")}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
        </Field>
        <Field label={t("fields.password")}>
          <Input
            type="password"
            autoComplete="current-password"
            placeholder={t("login.passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm font-medium text-navy-600 hover:text-navy-800 dark:text-navy-300 dark:hover:text-navy-100">
            {t("login.forgotPassword")}
          </Link>
        </div>
        <SubmitButton loading={loading}>{t("login.submit")}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
        {t("login.noAccount")}{" "}
        <Link to="/register" className="font-semibold text-navy-600 hover:text-navy-800 dark:text-navy-300 dark:hover:text-navy-100">
          {t("login.createOne")}
        </Link>
      </p>
    </AuthLayout>
  );
}
