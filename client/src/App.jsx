import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UiProvider } from './context/UiContext';
import AppShell from './components/layout/AppShell';
import BrandMark from './components/BrandMark';
import { Toasts } from './components/ui';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import RosterPage from './pages/RosterPage';
import EmployeesPage from './pages/EmployeesPage';
import PodsPage from './pages/PodsPage';
import BrandsPage from './pages/BrandsPage';
import ProcessesPage from './pages/ProcessesPage';
import AllocationsPage from './pages/AllocationsPage';
import LeavePage from './pages/LeavePage';
import CoveragePage from './pages/CoveragePage';
import SimulatorPage from './pages/SimulatorPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

function Splash() {
  return (
    <div className="splash-screen" role="status" aria-live="polite">
      <div className="splash-card">
        <BrandMark size={24} />
        <span className="splash-copy">
          <strong>RostIfy</strong>
          <span>Restoring your session…</span>
        </span>
        <span className="spinner" aria-hidden="true" />
      </div>
    </div>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function RequireStaff({ children }) {
  const { user } = useAuth();
  if (user?.role === 'employee') return <Navigate to="/roster" replace />;
  return children;
}

function RequireManager({ children }) {
  const { isManager } = useAuth();
  if (!isManager) return <Navigate to="/roster" replace />;
  return children;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (user?.role === 'employee') return <Navigate to="/roster" replace />;
  return <OverviewPage />;
}

function NotFound() {
  return (
    <div className="card panel" style={{ alignItems: 'center', textAlign: 'center', padding: 48 }}>
      <div className="stat-value">404</div>
      <p className="muted">This page does not exist.</p>
      <a className="btn btn-secondary" href="/">Go home</a>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <UiProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<HomeRedirect />} />
              <Route path="roster" element={<RosterPage />} />
              <Route path="employees" element={<RequireStaff><EmployeesPage /></RequireStaff>} />
              <Route path="pods" element={<RequireStaff><PodsPage /></RequireStaff>} />
              <Route path="brands" element={<RequireStaff><BrandsPage /></RequireStaff>} />
              <Route path="processes" element={<RequireStaff><ProcessesPage /></RequireStaff>} />
              <Route path="allocations" element={<RequireStaff><AllocationsPage /></RequireStaff>} />
              <Route path="leave" element={<RequireStaff><LeavePage /></RequireStaff>} />
              <Route path="coverage" element={<RequireStaff><CoveragePage /></RequireStaff>} />
              <Route path="simulator" element={<RequireManager><SimulatorPage /></RequireManager>} />
              <Route path="reports" element={<RequireStaff><ReportsPage /></RequireStaff>} />
              <Route path="settings" element={<RequireStaff><SettingsPage /></RequireStaff>} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
          <Toasts />
        </UiProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
