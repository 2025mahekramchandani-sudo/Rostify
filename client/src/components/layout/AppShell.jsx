import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Boxes,
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Network,
  Radar,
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
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, title: 'Operations overview', subtitle: 'Live workforce picture for the selected month', usesMonth: true },
      { to: '/roster', label: 'Roster', icon: CalendarDays, title: 'Roster planner', subtitle: 'Generate, edit, validate and publish monthly rosters', usesMonth: true },
      { to: '/coverage', label: 'Coverage Intelligence', icon: Radar, title: 'Coverage intelligence', subtitle: 'Process-level coverage, gaps and explainable conflicts', usesMonth: true },
      { to: '/simulator', label: 'Scenario Simulator', icon: FlaskConical, managerOnly: true, title: 'Scenario simulator', subtitle: 'What-if planning without touching the live roster', usesMonth: true },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/employees', label: 'Employees', icon: Users, title: 'Employees', subtitle: 'People, skills, capacity and availability', usesMonth: false },
      { to: '/pods', label: 'Pods', icon: Layers, title: 'Pods', subtitle: 'Delivery teams, leads and client ownership', usesMonth: false },
      { to: '/brands', label: 'Brands', icon: ShoppingBag, title: 'Brands', subtitle: 'Client brands, resource model and operating calendar', usesMonth: false },
      { to: '/processes', label: 'Processes', icon: Workflow, title: 'Processes', subtitle: 'Delivery processes, staffing rules and calendars', usesMonth: false },
      { to: '/allocations', label: 'Resource Allocation', icon: Network, title: 'Resource allocation', subtitle: 'Who is trained and allocated to which process', usesMonth: false },
      { to: '/leave', label: 'Leave Management', icon: CalendarOff, title: 'Leave management', subtitle: 'Leave requests, impact preview, comp-offs and holidays', usesMonth: true },
    ],
  },
  {
    label: 'Insights',
    items: [
      { to: '/reports', label: 'Reports', icon: FileBarChart2, title: 'Reports', subtitle: 'Monthly summaries, utilisation, exports and audit trail', usesMonth: true },
      { to: '/settings', label: 'Settings', icon: Settings, title: 'Settings', subtitle: 'Operating rules, accounts and access', usesMonth: false },
    ],
  },
];

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
        <path d="M5 7h14" />
        <path d="M5 12h9" />
        <path d="M5 17h12" />
        <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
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

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMobileOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const current = useMemo(() => {
    const path = location.pathname;
    return (
      ALL_ITEMS.find((item) => (item.end ? path === item.to : path === item.to || path.startsWith(`${item.to}/`))) ||
      ALL_ITEMS[0]
    );
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      {mobileOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${mobileOpen ? ' open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-brand">
          <BrandMark />
          <div>
            <div className="brand-name">RoStar</div>
            <div className="brand-sub">Workforce OS</div>
          </div>
          <IconButton icon={X} label="Close navigation" className="menu-toggle" onClick={() => setMobileOpen(false)} />
        </div>
        <nav className="sidebar-nav">
          {NAV_SECTIONS.map((section) => {
            const items = section.items.filter((item) => !item.managerOnly || isManager);
            if (!items.length) return null;
            return (
              <div key={section.label}>
                <div className="nav-section-label">{section.label}</div>
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                    >
                      <Icon />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-foot-row">
            <span className="pulse-dot" />
            <span className="capitalize">{isManager ? 'Manager access' : 'Pod lead access'}</span>
          </div>
          <div>{isManager ? 'Organisation-wide visibility' : `Scoped to ${user?.podName || 'your pod'}`}</div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <IconButton icon={Menu} label="Open navigation" className="menu-toggle bordered" onClick={() => setMobileOpen(true)} />
          <div className="topbar-heading">
            <span className="topbar-title">{current?.title || 'RoStar'}</span>
            <span className="topbar-sub">{current?.subtitle}</span>
          </div>
          <div className="topbar-spacer" />
          {current?.usesMonth && (
            <div className="month-nav" aria-label="Selected month">
              <button type="button" aria-label="Previous month" title="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
                <ChevronLeft size={15} />
              </button>
              <input
                type="month"
                aria-label="Month"
                value={month}
                onChange={(event) => {
                  if (isMonth(event.target.value)) setMonth(event.target.value);
                }}
              />
              <button type="button" aria-label="Next month" title="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
                <ChevronRight size={15} />
              </button>
              {month !== currentMonth() && (
                <button type="button" title={`Jump to ${monthLabel(currentMonth())}`} aria-label="Jump to current month" onClick={() => setMonth(currentMonth())} style={{ width: 'auto', padding: '0 7px', fontSize: 11, fontWeight: 650 }}>
                  Today
                </button>
              )}
            </div>
          )}
          <div className="user-chip" title={`${user?.name} · ${user?.email}`}>
            <span className="avatar">{initials(user?.name)}</span>
            <span className="user-chip-text">
              <span className="user-chip-name">{user?.name}</span>
              <span className="user-chip-role">
                {isManager ? 'Manager' : `Pod Lead · ${user?.podName || 'Pod'}`}
              </span>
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
