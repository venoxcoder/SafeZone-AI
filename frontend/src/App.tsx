import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { CitizenShell, ReportDetailShell } from "./components/Shells";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { RoleGuard } from "./components/RoleGuard";
import { DashboardPage } from "./pages/DashboardPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { LoginPage } from "./pages/LoginPage";
import { MyReportsPage } from "./pages/MyReportsPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ReportFormPage } from "./pages/ReportFormPage";
import { AdminAuditPage } from "./pages/admin/AdminAuditPage";
import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import { AdminDistrictsPage } from "./pages/admin/AdminDistrictsPage";
import { AdminOfficersPage } from "./pages/admin/AdminOfficersPage";
import { AdminReportsPage } from "./pages/admin/AdminReportsPage";
import { AdminUsersPage } from "./pages/admin/AdminUsersPage";
import { OfficerDashboardPage } from "./pages/officer/OfficerDashboardPage";
import { OfficerReportsPage } from "./pages/officer/OfficerReportsPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route element={<ProtectedRoute />}>
          {/* Citizen area */}
          <Route
            path="/dashboard"
            element={
              <RoleGuard roles={["CITIZEN"]}>
                <CitizenShell>
                  <DashboardPage />
                </CitizenShell>
              </RoleGuard>
            }
          />
          <Route
            path="/reports/new"
            element={
              <RoleGuard roles={["CITIZEN"]}>
                <CitizenShell>
                  <ReportFormPage />
                </CitizenShell>
              </RoleGuard>
            }
          />
          <Route
            path="/reports"
            element={
              <RoleGuard roles={["CITIZEN"]}>
                <CitizenShell>
                  <MyReportsPage />
                </CitizenShell>
              </RoleGuard>
            }
          />
          {/* Shared report detail — shell adapts to the user's role */}
          <Route path="/reports/:id" element={<ReportDetailShell />} />
          {/* Officer area */}
          <Route
            path="/officer"
            element={
              <RoleGuard roles={["OFFICER", "ADMIN"]}>
                <OfficerDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/officer/reports"
            element={
              <RoleGuard roles={["OFFICER", "ADMIN"]}>
                <OfficerReportsPage />
              </RoleGuard>
            }
          />
          {/* Admin area */}
          <Route
            path="/admin"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminDashboardPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminUsersPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/officers"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminOfficersPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminReportsPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/districts"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminDistrictsPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/audit"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminAuditPage />
              </RoleGuard>
            }
          />
        </Route>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
