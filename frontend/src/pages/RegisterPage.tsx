import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { AuthLayout } from "../components/AuthLayout";
import { Field, FormError, Input, PageHeading, SubmitButton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";

export function RegisterPage() {
  const { register, login } = useAuth();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    username: "",
    password: "",
    confirm_password: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (form.full_name.trim().length < 2) next.full_name = t("validation.fullNameRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = t("validation.emailInvalid");
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(form.username)) next.username = t("validation.usernameInvalid");
    if (form.password.length < 8) next.password = t("validation.passwordTooShort");
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
      next.password = t("validation.passwordComplexity");
    if (form.confirm_password !== form.password) next.confirm_password = t("validation.passwordsMismatch");
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!validate()) return;
    setLoading(true);
    try {
      await register(form);
      await login(form.email, form.password);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const detail = err.response?.data?.detail;
        const detailStr = typeof detail === "string" ? detail.toLowerCase() : "";
        if (detailStr.includes("email")) {
          setFormError(t("register.errors.duplicateEmail"));
        } else if (detailStr.includes("username")) {
          setFormError(t("register.errors.duplicateUsername"));
        } else if (Array.isArray(detail)) {
          // Pydantic 422 details — field errors already covered client-side; show generic.
          setFormError(t("register.errors.generic"));
        } else {
          setFormError(t("register.errors.generic"));
        }
      } else {
        setFormError(t("register.errors.generic"));
      }
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <PageHeading title={t("register.title")} subtitle={t("register.subtitle")} />
      <form onSubmit={onSubmit} className="space-y-4">
        <FormError message={formError} />
        <Field label={t("fields.fullName")} error={errors.full_name}>
          <Input placeholder={t("register.placeholders.fullName")} value={form.full_name} onChange={set("full_name")} invalid={!!errors.full_name} />
        </Field>
        <Field label={t("fields.email")} error={errors.email}>
          <Input type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={set("email")} invalid={!!errors.email} />
        </Field>
        <Field label={t("fields.username")} error={errors.username}>
          <Input autoComplete="username" placeholder={t("register.placeholders.username")} value={form.username} onChange={set("username")} invalid={!!errors.username} />
        </Field>
        <Field label={t("fields.password")} error={errors.password}>
          <Input type="password" autoComplete="new-password" placeholder={t("register.placeholders.password")} value={form.password} onChange={set("password")} invalid={!!errors.password} />
        </Field>
        <Field label={t("fields.confirmPassword")} error={errors.confirm_password}>
          <Input type="password" autoComplete="new-password" placeholder={t("register.placeholders.confirmPassword")} value={form.confirm_password} onChange={set("confirm_password")} invalid={!!errors.confirm_password} />
        </Field>
        <SubmitButton loading={loading}>{t("register.submit")}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
        {t("register.alreadyRegistered")}{" "}
        <Link to="/login" className="font-semibold text-navy-600 hover:text-navy-800 dark:text-navy-300 dark:hover:text-navy-100">
          {t("register.signIn")}
        </Link>
      </p>
    </AuthLayout>
  );
}
