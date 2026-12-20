import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Settings,
  ShoppingBag,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useUi } from '../../context/UiContext';
import { currentMonth, initials, isMonth, monthLabel, shiftMonth } from '../../utils/format';
import { IconButton } from '../ui';

export const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, title: 'Overview', subtitle: 'Your workspace at a glance', usesMonth: true },
      { to: '/roster', label: 'Roster', icon: CalendarDays, title: 'Roster', subtitle: 'Plan and review monthly schedules', usesMonth: true },
      { to: '/coverage', label: 'Coverage', icon: CalendarDays, title: 'Coverage', subtitle: 'See where staffing is tight', usesMonth: true },
      { to: '/simulator', label: 'Simulator', icon: FlaskConical, title: 'Scenario simulator', subtitle: 'Test roster changes safely before applying', usesMonth: true, managerOnly: true },
    ],
  },
  {
    label: 'Team',
    items: [
      { to: '/employees', label: 'Employees', icon: Users, title: 'Employees', subtitle: 'People and availability', usesMonth: false },
      { to: '/allocations', label: 'Allocations', icon: Network, title: 'Allocations', subtitle: 'Who is assigned to what', usesMonth: false },
      { to: '/leave', label: 'Leave', icon: CalendarOff, title: 'Leave', subtitle: 'Requests, holidays and comp-offs', usesMonth: true },
    ],
  },
  {
    label: 'Setup',
    items: [
      { to: '/pods', label: 'Pods', icon: Layers, title: 'Pods', subtitle: 'Teams and ownership', usesMonth: false },
      { to: '/brands', label: 'Brands', icon: ShoppingBag, title: 'Brands', subtitle: 'Clients and calendars', usesMonth: false },
      { to: '/processes', label: 'Processes', icon: Workflow, title: 'Processes', subtitle: 'Workflows and staffing rules', usesMonth: false },
      { to: '/reports', label: 'Reports', icon: FileBarChart2, title: 'Reports', subtitle: 'Exports and audit trail', usesMonth: true, managerOnly: true },
      { to: '/settings', label: 'Settings', icon: Settings, title: 'Settings', subtitle: 'Rules and access', usesMonth: false, managerOnly: true },
    ],
  },
];

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M5 7h14" />
        <path d="M5 12h9" />
        <path d="M5 17h12" />
        <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

export default function AppShell() {
  const { user, isManager, logout } = useAuth();
  const { month, setMonth } = useUi();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMobileOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const isEmployee = user?.role === 'employee';
  const employeeNav = [{ to: '/roster', label: 'My Roster', icon: CalendarDays, end: false, title: 'My roster', subtitle: 'Your schedule for the selected month', usesMonth: true }];

  const current = useMemo(() => {
    const path = location.pathname;
    const items = isEmployee ? employeeNav : ALL_ITEMS;
    return items.find((item) => (item.end ? path === item.to : path === item.to || path.startsWith(`${item.to}/`))) || items[0];
  }, [location.pathname, isEmployee]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const roleLabel = isManager ? 'Manager' : isEmployee ? 'Employee' : 'Pod Lead';
  const footLabel = isManager ? 'Manager access' : isEmployee ? 'Employee access' : 'Pod lead access';
  const footSub = isManager ? 'Full workspace access' : isEmployee ? 'Your personal roster only' : `Scoped to ${user?.podName || 'your pod'}`;

  return (
    <div className="app-shell">
      {mobileOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${mobileOpen ? ' open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <BrandMark />
          <div className="brand-copy">
            <div className="brand-name">RostIfy</div>
            <div className="brand-sub">Workforce workspace</div>
          </div>
          <IconButton icon={X} label="Close navigation" className="menu-toggle mobile-only" onClick={() => setMobileOpen(false)} />
        </div>

        <nav className="sidebar-nav">
          {isEmployee ? (
            <div className="nav-section">
              <div className="nav-section-label">My space</div>
              {employeeNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                    <Icon size={18} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ) : (
            NAV_SECTIONS.map((section) => {
              const items = section.items.filter((item) => !item.managerOnly || isManager);
              if (!items.length) return null;
              return (
                <div key={section.label} className="nav-section">
                  <div className="nav-section-label">{section.label}</div>
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                        <Icon size={18} />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              );
            })
          )}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-foot-row">
            <span className="pulse-dot" />
            <span>{footLabel}</span>
          </div>
          <div className="sidebar-foot-sub">{footSub}</div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <IconButton icon={Menu} label="Open navigation" className="menu-toggle mobile-only bordered" onClick={() => setMobileOpen(true)} />
          <div className="topbar-heading">
            <div className="topbar-title">{current?.title || 'RostIfy'}</div>
            <div className="topbar-sub">{current?.subtitle}</div>
          </div>
          <div className="topbar-spacer" />
          {current?.usesMonth && (
            <div className="month-nav" aria-label="Selected month">
              <button type="button" className="month-nav-btn" aria-label="Previous month" title="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
                <ChevronLeft size={16} />
              </button>
              <div className="month-nav-pill">
                <span className="month-nav-label">{monthLabel(month)}</span>
                <input type="month" aria-label="Month" value={month} onChange={(event) => { if (isMonth(event.target.value)) setMonth(event.target.value); }} />
              </div>
              <button type="button" className="month-nav-btn" aria-label="Next month" title="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
                <ChevronRight size={16} />
              </button>
              {month !== currentMonth() && (
                <button type="button" className="month-today-btn" onClick={() => setMonth(currentMonth())}>Today</button>
              )}
            </div>
          )}
          <div className="user-chip" title={`${user?.name || ''} · ${user?.email || ''}`}>
            <span className="avatar">{initials(user?.name)}</span>
            <span className="user-chip-text">
              <span className="user-chip-name">{user?.name}</span>
              <span className="user-chip-role">{roleLabel}{user?.podName ? ` · ${user.podName}` : ''}</span>
            </span>
          </div>
          <IconButton icon={LogOut} label="Sign out" className="bordered" onClick={handleLogout} />
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
