import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UiProvider } from './context/UiContext';
import AppShell from './components/layout/AppShell';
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
    <div className="login-page" style={{ display: 'grid', placeItems: 'center', gridTemplateColumns: '1fr' }}>
      <div className="stack" style={{ alignItems: 'center', gap: 12 }}>
        <span className="spinner lg" aria-hidden="true" />
        <span className="muted">Restoring your session…</span>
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

function RequireManager({ children }) {
  const { isManager } = useAuth();
  if (!isManager) return <Navigate to="/" replace />;
  return children;
}

function NotFound() {
  return (
    <div className="card panel" style={{ alignItems: 'center', textAlign: 'center', padding: 48 }}>
      <div className="stat-value">404</div>
      <p className="muted">This page does not exist in the workspace.</p>
      <a className="btn btn-secondary" href="/">Back to overview</a>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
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
              <Route index element={<OverviewPage />} />
              <Route path="roster" element={<RosterPage />} />
              <Route path="employees" element={<EmployeesPage />} />
              <Route path="pods" element={<PodsPage />} />
              <Route path="brands" element={<BrandsPage />} />
              <Route path="processes" element={<ProcessesPage />} />
              <Route path="allocations" element={<AllocationsPage />} />
              <Route path="leave" element={<LeavePage />} />
              <Route path="coverage" element={<CoveragePage />} />
              <Route
                path="simulator"
                element={
                  <RequireManager>
                    <SimulatorPage />
                  </RequireManager>
                }
              />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
          <Toasts />
        </UiProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
