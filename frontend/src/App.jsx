// eslint-disable-next-line no-unused-vars -- Router components are referenced in JSX.
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
// eslint-disable-next-line no-unused-vars -- ProtectedRoute is referenced in JSX.
import ProtectedRoute from "./auth/ProtectedRoute";
// eslint-disable-next-line no-unused-vars -- Footer is rendered in JSX.
import Footer from "./components/layout/Footer";

// Auth imports
// eslint-disable-next-line no-unused-vars -- Login is referenced in JSX.
import Login from "./auth/Login";
// eslint-disable-next-line no-unused-vars -- Register is referenced in JSX.
import Register from "./auth/Register";
// eslint-disable-next-line no-unused-vars -- OtpVerification is referenced in JSX.
import OtpVerification from "./auth/OtpVerification";
// eslint-disable-next-line no-unused-vars -- ForgotPassword is referenced in JSX.
import ForgotPassword from "./auth/ForgotPassword";
// eslint-disable-next-line no-unused-vars -- AuthSuccess is referenced in JSX.
import AuthSuccess from "./auth/AuthSuccess";

// eslint-disable-next-line no-unused-vars -- HomePage is rendered as a route element.
import HomePage from "./pages/HomePage";
// eslint-disable-next-line no-unused-vars -- JobsPage is referenced in JSX.
import JobsPage from "./pages/JobsPage";
// eslint-disable-next-line no-unused-vars -- MyApplicationsPage is referenced in JSX.
import MyApplicationsPage from "./pages/MyApplicationsPage";
// eslint-disable-next-line no-unused-vars -- CandidateProfilePage is referenced in JSX.
import CandidateProfilePage from "./pages/CandidateProfilePage";
// eslint-disable-next-line no-unused-vars -- JobDetailsPage is referenced in JSX.
import JobDetailsPage from "./pages/JobDetailsPage";
// eslint-disable-next-line no-unused-vars -- About is referenced in JSX.
import About from "./pages/About";
// eslint-disable-next-line no-unused-vars -- PrivacyPolicy is referenced in JSX.
import PrivacyPolicy from "./pages/PrivacyPolicy";
// eslint-disable-next-line no-unused-vars -- TermsOfService is referenced in JSX.
import TermsOfService from "./pages/TermsOfService";
// eslint-disable-next-line no-unused-vars -- StaffDashboardPage is referenced in JSX.
import StaffDashboardPage from "./pages/StaffDashboardPage";
// eslint-disable-next-line no-unused-vars -- AdminDashboardPage is rendered as a route element.
import AdminDashboardPage from "./pages/AdminDashboardPage";

// eslint-disable-next-line no-unused-vars -- AppRoutes is rendered in JSX.
function AppRoutes() {
  const { pathname } = useLocation();
  const routePath = pathname.replace(/\/+$/, "") || "/";
  const isDashboardRoute = [
    "/my-applications",
    "/candidate/profile",
    "/dashboard",
    "/admin"
  ].includes(routePath);

  return (
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/jobs/:id" element={<JobDetailsPage />} />
        <Route
          path="/my-applications"
          element={(
            <ProtectedRoute allowedRoles={["jobseeker"]}>
              <MyApplicationsPage />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/candidate/profile"
          element={(
            <ProtectedRoute allowedRoles={["jobseeker"]}>
              <CandidateProfilePage />
            </ProtectedRoute>
          )}
        />
        <Route path="/about" element={<About />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route
          path="/dashboard"
          element={(
            <ProtectedRoute allowedRoles={["jobseeker", "employer"]}>
              <StaffDashboardPage />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/admin"
          element={(
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminDashboardPage />
            </ProtectedRoute>
          )}
        />
        
        {/* Auth Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-otp" element={<OtpVerification />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/auth-success" element={<AuthSuccess />} />
      </Routes>
      {!isDashboardRoute && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}