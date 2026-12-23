import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  RefreshCw,
  ShieldCheck,
  Siren,
  UserCheck,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  ROSTER_STATUS_TONES,
  longDate,
  monthLabel,
  shortDate,
  titleCase,
  todayStr,
} from '../utils/format';
import { Badge, Button, ErrorState, Loading, Panel, ProgressBar } from '../components/ui';

function defaultDate(month) {
  const today = todayStr();
  if (today.startsWith(month)) return today;
  return `${month}-15`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function healthLabel(pct, hasRoster) {
  if (!hasRoster) return { label: 'No roster yet', tone: 'neutral', icon: CalendarClock };
  if (pct >= 99) return { label: 'Healthy', tone: 'success', icon: ShieldCheck };
  if (pct >= 90) return { label: 'Needs attention', tone: 'warning', icon: ShieldCheck };
  return { label: 'At risk', tone: 'danger', icon: Siren };
}

export default function OverviewPage() {
  const { user, isManager } = useAuth();
  const { month, toast } = useUi();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => defaultDate(month));

  useEffect(() => {
    setDate(defaultDate(month));
  }, [month]);

  const { data, loading, error, reload } = useFetch(() => api.get('/dashboard', { month, date }), [month, date]);

  const monthDays = (() => {
    const [y, m] = month.split('-').map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { min: `${month}-01`, max: `${month}-${String(total).padStart(2, '0')}` };
  })();

  const refresh = () => {
    reload();
    toast.info('Dashboard refreshed.');
  };

  if (loading && !data) return <div className="card"><Loading label="Loading dashboard..." /></div>;
  if (error && !data) return <div className="card"><ErrorState message={error} onRetry={reload} /></div>;
  if (!data) return null;

  const { stats, roster, coverage, todayBreakdown } = data;
  const hasRoster = Boolean(roster);
  const health = healthLabel(stats.rosterPct, hasRoster);
  const HealthIcon = health.icon;

  const watchlist = [...coverage.processes]
    .sort((a, b) => a.pct - b.pct || b.gaps - a.gaps || a.processCode.localeCompare(b.processCode))
    .slice(0, 7);

  const actionItems = [
    {
      label: 'Pending leave requests',
      value: stats.pendingLeaveRequests,
      tone: stats.pendingLeaveRequests > 0 ? 'warning' : 'success',
      to: '/leave',
      icon: CalendarOff,
      hint: stats.pendingLeaveRequests > 0 ? 'Review leave requests' : 'No leave requests waiting',
    },
    {
      label: 'Open critical conflicts',
      value: stats.openCritical,
      tone: stats.openCritical > 0 ? 'danger' : 'success',
      to: '/coverage',
      icon: Siren,
      hint: stats.openCritical > 0 ? 'Fix in roster or coverage' : 'No critical gaps',
    },
    {
      label: 'Roster status',
      value: roster ? titleCase(roster.status) : 'Missing',
      tone: !hasRoster ? 'danger' : roster.status === 'published' ? 'success' : 'info',
      to: '/roster',
      icon: CalendarDays,
      hint: hasRoster ? `${stats.rosterPct}% coverage` : 'Generate a roster',
    },
  ];

  return (
    <div className="page-stack dashboard-page">
      <section className="dashboard-hero card">
        <div className="dashboard-hero-main">
          <p className="eyebrow">Dashboard</p>
          <h2 className="hero-title">{greeting()}, {user?.name?.split(' ')[0] || 'there'}.</h2>
          <p className="hero-sub">
            {isManager ? 'Live staffing pulse for the whole workspace.' : `Live staffing pulse for ${user?.podName || 'your team'}.`}{' '}
            Tracking <strong>{monthLabel(month)}</strong> as of <strong>{longDate(date)}</strong>.
          </p>
          <div className="dashboard-hero-chips">
            <span className={`health-pill tone-${health.tone}`}><HealthIcon size={14} /> {health.label}</span>
            <Badge tone={roster ? ROSTER_STATUS_TONES[roster.status] || 'neutral' : 'neutral'} dot>
              {roster ? `${titleCase(roster.status)} roster` : 'No roster for this month'}
            </Badge>
            <span className="meta-chip">{stats.activeEmployees} active people</span>
            <span className="meta-chip">{stats.activeBrands} clients</span>
          </div>
        </div>
        <div className="dashboard-hero-side">
          <label className="dashboard-date">
            <span>Focus date</span>
            <input className="input" type="date" value={date} min={monthDays.min} max={monthDays.max} onChange={(event) => setDate(event.target.value)} />
          </label>
          <div className="dashboard-hero-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={refresh}>Refresh</Button>
            <Button variant="primary" icon={CalendarDays} onClick={() => navigate('/roster')}>Open roster</Button>
          </div>
        </div>
      </section>

      <div className="dashboard-kpis">
        <div className="dashboard-kpi card tone-teal">
          <div className="dashboard-kpi-head">
            <span className="dashboard-kpi-icon"><ShieldCheck size={18} /></span>
            <span className="stat-label">Coverage health</span>
          </div>
          <div className="dashboard-kpi-value">{hasRoster ? `${stats.rosterPct}%` : '-'}</div>
          <div className="dashboard-kpi-sub">
            {hasRoster ? `${stats.filledShifts}/${stats.requiredShifts} required slots filled` : 'Generate a roster to measure coverage'}
          </div>
          <div className="dashboard-kpi-bar"><ProgressBar value={hasRoster ? stats.rosterPct : 0} tone={health.tone} /></div>
        </div>

        <div className="dashboard-kpi card tone-accent">
          <div className="dashboard-kpi-head">
            <span className="dashboard-kpi-icon"><UserCheck size={18} /></span>
            <span className="stat-label">People on duty today</span>
          </div>
          <div className="dashboard-kpi-value">{todayBreakdown?.working ?? '-'}</div>
          <div className="dashboard-kpi-sub">
            {todayBreakdown
              ? `${todayBreakdown.weeklyOff} off · ${todayBreakdown.leave} on leave · ${todayBreakdown.holiday} holiday`
              : 'No roster for this date'}
          </div>
          <div className="dashboard-kpi-bar">
            <ProgressBar value={todayBreakdown ? (todayBreakdown.working / Math.max(todayBreakdown.total, 1)) * 100 : 0} tone="accent" />
          </div>
        </div>

        <div className="dashboard-kpi card tone-amber">
          <div className="dashboard-kpi-head">
            <span className="dashboard-kpi-icon"><BellRing size={18} /></span>
            <span className="stat-label">Needs action</span>
          </div>
          <div className="dashboard-kpi-value">{stats.pendingLeaveRequests + stats.openCritical}</div>
          <div className="dashboard-kpi-sub">{stats.pendingLeaveRequests} pending leave · {stats.openCritical} critical conflicts</div>
          <div className="dashboard-kpi-actions">
            <Link className="inline-link" to="/leave">Review leave <ArrowUpRight size={13} /></Link>
            <Link className="inline-link" to="/coverage">Open radar <ArrowUpRight size={13} /></Link>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <Panel
          title="Coverage watchlist"
          subtitle="Lowest-coverage service lines for the selected month"
          icon={ShieldCheck}
          actions={<Link className="panel-link" to="/coverage">Open coverage radar</Link>}
        >
          {watchlist.length ? (
            <div className="watchlist">
              {watchlist.map((process, index) => (
                <div key={process.processId || process.processCode || index} className="watch-row">
                  <div className="watch-main">
                    <span className="watch-name">{process.processName}</span>
                    <span className="watch-meta">
                      {process.brandName} · {process.required} required / {process.filled ?? process.assigned ?? 0} staffed
                    </span>
                  </div>
                  <div className="watch-bar"><ProgressBar value={process.pct} tone={process.tone} /></div>
                  <span className={`watch-pct tone-${process.tone}`}>{process.pct}%</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="chart-empty">No coverage data for this scope.</div>
          )}
        </Panel>

        <Panel title="Action queue" subtitle="What needs a decision right now" icon={BellRing}>
          <div className="action-queue">
            {actionItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.label} to={item.to} className={`action-card tone-${item.tone}`}>
                  <span className="action-card-icon"><Icon size={18} /></span>
                  <span className="action-card-body">
                    <span className="action-card-label">{item.label}</span>
                    <span className="action-card-hint">{item.hint}</span>
                  </span>
                  <span className="action-card-value">{item.value}</span>
                  <ArrowUpRight size={16} className="action-card-arrow" />
                </Link>
              );
            })}
          </div>
          <div className="action-note">
            <ShieldCheck size={15} />
            <span>
              {hasRoster
                ? `Latest roster: ${titleCase(roster.status)}, generated ${shortDate(roster.generatedAt)}.`
                : 'No roster generated for this month yet.'}
            </span>
          </div>
        </Panel>
      </div>
    </div>
  );
}
