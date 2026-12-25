import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { usePreferences } from "./context/PreferencesContext";
import { Snowfall } from "./components/Snowfall";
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
import { TerritoryPage } from "./pages/officer/TerritoryPage";
import { MapPage } from "./pages/MapPage";
import { SosPage } from "./pages/SosPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AdminEmergencyPage } from "./pages/admin/AdminEmergencyPage";
import { AdminGeoPage } from "./pages/admin/AdminGeoPage";
import { IncidentsPage } from "./pages/IncidentsPage";
import { MahallaPage } from "./pages/MahallaPage";
import { useAuth } from "./context/AuthContext";
import { RoleShell } from "./components/RoleShell";
import { officerNav } from "./pages/officer/OfficerDashboardPage";
import { adminNav } from "./pages/admin/AdminUsersPage";
import { citizenNav } from "./components/Shells";

function MapRoute() {
  const { user } = useAuth();
  const { t } = usePreferences();
  if (user?.role === "ADMIN") {
    return <RoleShell title={t("map.title")} subtitle={t("map.subtitle")} items={adminNav(t)}><MapPage /></RoleShell>;
  }
  if (user?.role === "OFFICER") {
    return <RoleShell title={t("map.title")} subtitle={t("map.subtitle")} items={officerNav(t)}><MapPage /></RoleShell>;
  }
  return (
    <RoleShell title={t("map.title")} subtitle={t("map.subtitle")} items={citizenNav(t)}>
      <MapPage />
    </RoleShell>
  );
}

function OfficerMahallasRoute() {
  const { t } = usePreferences();
  return (
    <RoleShell title={t("nav.mahallas")} subtitle={t("officer.subtitle")} items={officerNav(t)}>
      <MahallaPage />
    </RoleShell>
  );
}

function OfficerIncidentsRoute() {
  const { t } = usePreferences();
  return (
    <RoleShell title={t("incident.queueTitle")} subtitle={t("officer.subtitle")} items={officerNav(t)}>
      <IncidentsPage staff />
    </RoleShell>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  const { animations } = usePreferences();

  const routes = (
    <Routes location={location}>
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
          <Route
            path="/incidents"
            element={
              <RoleGuard roles={["CITIZEN", "OFFICER", "ADMIN"]}>
                <CitizenShell>
                  <IncidentsPage />
                </CitizenShell>
              </RoleGuard>
            }
          />
          {/* Mahalla & prevention inspector — citizen + officer */}
          <Route
            path="/mahalla"
            element={
              <RoleGuard roles={["CITIZEN", "OFFICER", "ADMIN"]}>
                <CitizenShell>
                  <MahallaPage />
                </CitizenShell>
              </RoleGuard>
            }
          />
          {/* Shared report detail — shell adapts to the user's role */}
          <Route path="/reports/:id" element={<ReportDetailShell />} />
          {/* Interactive national map — all roles */}
          <Route path="/map" element={<MapRoute />} />
          {/* Citizen SOS */}
          <Route
            path="/sos"
            element={
              <RoleGuard roles={["CITIZEN"]}>
                <SosPage />
              </RoleGuard>
            }
          />
          {/* Officer territory + backup */}
          <Route
            path="/officer/mahallas"
            element={
              <RoleGuard roles={["OFFICER", "ADMIN"]}>
                <OfficerMahallasRoute />
              </RoleGuard>
            }
          />
          <Route
            path="/officer/territory"
            element={
              <RoleGuard roles={["OFFICER"]}>
                <TerritoryPage />
              </RoleGuard>
            }
          />
          <Route
            path="/officer/incidents"
            element={
              <RoleGuard roles={["OFFICER", "ADMIN"]}>
                <OfficerIncidentsRoute />
              </RoleGuard>
            }
          />
          <Route
            path="/officer/sos"
            element={
              <RoleGuard roles={["OFFICER"]}>
                <SosPage />
              </RoleGuard>
            }
          />
          {/* Profile settings — all roles */}
          <Route path="/settings" element={<SettingsPage />} />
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
          <Route
            path="/admin/emergency"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminEmergencyPage />
              </RoleGuard>
            }
          />
          <Route
            path="/admin/geo"
            element={
              <RoleGuard roles={["ADMIN"]}>
                <AdminGeoPage />
              </RoleGuard>
            }
          />
        </Route>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );

  if (!animations) return routes;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="min-h-screen"
        >
          {routes}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Snowfall />
      <AnimatedRoutes />
    </BrowserRouter>
  );
}
