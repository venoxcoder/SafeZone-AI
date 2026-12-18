import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const HOME: Record<string, string> = {
  CITIZEN: "/dashboard",
  OFFICER: "/officer",
  ADMIN: "/admin",
};

export function roleHome(role?: string): string {
  return HOME[role ?? ""] ?? "/dashboard";
}

export function RoleGuard({ roles, children }: { roles: string[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return <Navigate to={roleHome(user?.role)} replace />;
  }
  return <>{children}</>;
}
