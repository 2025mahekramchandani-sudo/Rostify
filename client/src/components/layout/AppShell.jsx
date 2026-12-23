import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  FileBarChart2,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Network,
  Settings,
  ShoppingBag,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useUi } from '../../context/UiContext';
import { currentMonth, initials, isMonth, monthLabel, shiftMonth } from '../../utils/format';
import BrandMark from '../BrandMark';
import { IconButton } from '../ui';

export const NAV_SECTIONS = [
  {
    label: 'Plan',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, title: 'Dashboard', subtitle: 'Live staffing pulse and actions for the selected month', usesMonth: true },
      { to: '/roster', label: 'Roster Board', icon: CalendarDays, title: 'Roster board', subtitle: 'Build, review and publish monthly schedules', usesMonth: true },
      { to: '/coverage', label: 'Coverage Radar', icon: CalendarDays, title: 'Coverage radar', subtitle: 'Find staffing gaps before they become problems', usesMonth: true },
    ],
  },
  {
    label: 'People',
    items: [
      { to: '/employees', label: 'People', icon: Users, title: 'People', subtitle: 'Team members, skills and availability', usesMonth: false },
      { to: '/allocations', label: 'Assignments', icon: Network, title: 'Assignments', subtitle: 'Who is mapped to which client work', usesMonth: false },
      { to: '/leave', label: 'Leave', icon: CalendarOff, title: 'Leave', subtitle: 'Leave requests, holidays and comp-offs', usesMonth: true },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/pods', label: 'Teams', icon: Layers, title: 'Teams', subtitle: 'Pods and ownership', usesMonth: false },
      { to: '/brands', label: 'Clients', icon: ShoppingBag, title: 'Clients', subtitle: 'Brands, calendars and service setup', usesMonth: false },
      { to: '/reports', label: 'Insights', icon: FileBarChart2, title: 'Insights', subtitle: 'Exports and activity trail', usesMonth: true, managerOnly: true },
      { to: '/settings', label: 'Settings', icon: Settings, title: 'Settings', subtitle: 'Rules and access', usesMonth: false, managerOnly: true },
    ],
  },
];

const ALL_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

export default function AppShell() {
  const { user, isManager, logout } = useAuth();
  const { month, setMonth, theme, toggleTheme } = useUi();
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
      <a className="skip-link" href="#main-content">Skip to main content</a>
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
          <IconButton icon={theme === 'dark' ? Sun : Moon} label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} className="theme-toggle bordered" onClick={toggleTheme} />
          <div className="user-chip" title={`${user?.name || ''} · ${user?.email || ''}`}>
            <span className="avatar">{initials(user?.name)}</span>
            <span className="user-chip-text">
              <span className="user-chip-name">{user?.name}</span>
              <span className="user-chip-role">{roleLabel}{user?.podName ? ` · ${user.podName}` : ''}</span>
            </span>
          </div>
          <IconButton icon={LogOut} label="Sign out" className="bordered" onClick={handleLogout} />
        </header>
        <main className="page" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
