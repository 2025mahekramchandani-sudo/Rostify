import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Clock3,
  Flame,
  Radar,
  RefreshCw,
  ShieldCheck,
  Siren,
  UserCheck,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  CHART_COLORS,
  LEAVE_COLORS,
  ROSTER_STATUS_TONES,
  auditActionLabel,
  currentMonth,
  dayNumber,
  longDate,
  monthLabel,
  shortDate,
  timeAgo,
  titleCase,
  todayStr,
} from '../utils/format';
import { Badge, Button, ErrorState, Loading, Panel, ProgressBar, StatCard } from '../components/ui';
import { ColumnChart, DonutChart, Legend, StackedBar } from '../components/charts';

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
  if (pct >= 90) return { label: 'Needs attention', tone: 'warning', icon: AlertTriangle };
  return { label: 'At risk', tone: 'danger', icon: Siren };
}

export default function OverviewPage() {
  const { user, isManager } = useAuth();
  const { month, toast } = useUi();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => defaultDate(month));

  useEffect(() => { setDate(defaultDate(month)); }, [month]);

  const { data, loading, error, reload } = useFetch(() => api.get('/dashboard', { month, date }), [month, date]);

  const monthDays = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { min: `${month}-01`, max: `${month}-${String(total).padStart(2, '0')}` };
  }, [month]);

  const refresh = () => { reload(); toast.info('Control room refreshed.'); };

  if (loading && !data) return <div className="card"><Loading label="Loading control room..." /></div>;
  if (error && !data) return <div className="card"><ErrorState message={error} onRetry={reload} /></div>;
  if (!data) return null;

  const { stats, roster, coverage, todayBreakdown, workloadByPod, staffingByBrand, leaveByType, upcomingIssues, recentChanges, employeesOnLeave } = data;
  const hasRoster = Boolean(roster);
  const health = healthLabel(stats.rosterPct, hasRoster);
  const HealthIcon = health.icon;

  const todaySegments = todayBreakdown
    ? [
        { label: 'Working', value: todayBreakdown.working, color: CHART_COLORS.accent },
        { label: 'Weekly off', value: todayBreakdown.weeklyOff, color: CHART_COLORS.slate },
        { label: 'Leave', value: todayBreakdown.leave, color: CHART_COLORS.danger },
        { label: 'Holiday', value: todayBreakdown.holiday, color: CHART_COLORS.purple },
        { label: 'Unassigned', value: todayBreakdown.notScheduled, color: CHART_COLORS.warning },
      ]
    : [];

  const leaveSeries = leaveByType.map((item, index) => ({ label: item.type, value: item.days, color: LEAVE_COLORS[index % LEAVE_COLORS.length] }));
  const podSeries = workloadByPod.map((pod) => ({ label: pod.name, value: pod.shifts, title: `${pod.name}: ${pod.shifts} working assignments in ${monthLabel(month)}` }));
  const watchlist = [...coverage.processes]
    .sort((a, b) => a.pct - b.pct || b.gaps - a.gaps || a.processCode.localeCompare(b.processCode))
    .slice(0, 7);
  const maxBrandShifts = Math.max(...staffingByBrand.map((brand) => brand.shifts), 1);
  const topBrands = staffingByBrand.slice(0, 7);
  const actionItems = [
    { label: 'Pending leave requests', value: stats.pendingLeaveRequests, tone: stats.pendingLeaveRequests > 0 ? 'warning' : 'success', to: '/leave', icon: CalendarOff, hint: stats.pendingLeaveRequests > 0 ? 'Review and respond' : 'All clear' },
    { label: 'Open critical conflicts', value: stats.openCritical, tone: stats.openCritical > 0 ? 'danger' : 'success', to: '/coverage', icon: Siren, hint: stats.openCritical > 0 ? 'Needs fix in roster/coverage' : 'No critical gaps' },
    { label: 'Roster status', value: roster ? `${titleCase(roster.status)} v${roster.version}` : 'Missing', tone: !hasRoster ? 'danger' : roster.status === 'published' ? 'success' : 'info', to: '/roster', icon: CalendarDays, hint: hasRoster ? `${stats.rosterPct}% coverage` : 'Generate a roster' },
  ];

  return (
    <div className="page-stack control-room">
      <section className="control-hero card">
        <div className="control-hero-main">
          <p className="eyebrow">Control room</p>
          <h2 className="hero-title">{greeting()}, {user?.name?.split(' ')[0] || 'there'}.</h2>
          <p className="hero-sub">
            {isManager ? 'Live staffing pulse for the whole workspace.' : `Live staffing pulse for ${user?.podName || 'your team'}.`} 
            {' '}Tracking <strong>{monthLabel(month)}</strong> as of <strong>{longDate(date)}</strong>.
          </p>
          <div className="control-hero-chips">
            <span className={`health-pill tone-${health.tone}`}><HealthIcon size={14} /> {health.label}</span>
            <Badge tone={roster ? ROSTER_STATUS_TONES[roster.status] || 'neutral' : 'neutral'} dot>
              {roster ? `${titleCase(roster.status)} roster · v${roster.version}` : 'No roster for this month'}
            </Badge>
            <span className="meta-chip"><Users size={12} /> {stats.activeEmployees} active people</span>
            <span className="meta-chip"><CalendarDays size={12} /> {stats.activeBrands} clients</span>
          </div>
        </div>
        <div className="control-hero-side">
          <label className="control-date">
            <span>Focus date</span>
            <input className="input" type="date" value={date} min={monthDays.min} max={monthDays.max} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="control-hero-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={refresh}>Refresh</Button>
            <Button variant="primary" icon={CalendarDays} onClick={() => navigate('/roster')}>Open roster</Button>
          </div>
        </div>
      </section>

      <div className="control-kpis">
        <div className="control-kpi card tone-teal">
          <div className="control-kpi-head"><span className="control-kpi-icon"><ShieldCheck size={18} /></span><span className="stat-label">Coverage health</span></div>
          <div className="control-kpi-value">{hasRoster ? `${stats.rosterPct}%` : '—'}</div>
          <div className="control-kpi-sub">{hasRoster ? `${stats.assignedCount}/${stats.requiredCount} required slots filled` : 'Generate a roster to measure coverage'}</div>
          <div className="control-kpi-bar"><ProgressBar value={hasRoster ? stats.rosterPct : 0} tone={health.tone} /></div>
        </div>
        <div className="control-kpi card tone-accent">
          <div className="control-kpi-head"><span className="control-kpi-icon"><UserCheck size={18} /></span><span className="stat-label">People on duty today</span></div>
          <div className="control-kpi-value">{todayBreakdown?.working ?? '—'}</div>
          <div className="control-kpi-sub">{todayBreakdown ? `${todayBreakdown.weeklyOff} off · ${todayBreakdown.leave} on leave · ${todayBreakdown.holiday} holiday` : 'No roster for this date'}</div>
          <div className="control-kpi-bar"><ProgressBar value={todayBreakdown ? (todayBreakdown.working / Math.max(todayBreakdown.total, 1)) * 100 : 0} tone="accent" /></div>
        </div>
        <div className="control-kpi card tone-amber">
          <div className="control-kpi-head"><span className="control-kpi-icon"><BellRing size={18} /></span><span className="stat-label">Needs action</span></div>
          <div className="control-kpi-value">{stats.pendingLeaveRequests + stats.openCritical}</div>
          <div className="control-kpi-sub">{stats.pendingLeaveRequests} pending leave · {stats.openCritical} critical conflicts</div>
          <div className="control-kpi-actions">
            <Link className="inline-link" to="/leave">Review leave <ArrowUpRight size={13} /></Link>
            <Link className="inline-link" to="/coverage">Open radar <ArrowUpRight size={13} /></Link>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <Panel title="Today's pulse" subtitle={`Where people stand on ${longDate(date)}`} icon={Activity}>
          {todayBreakdown ? (
            <div className="pulse-layout">
              <div className="pulse-donut">
                <DonutChart segments={todaySegments} centerValue={todayBreakdown.working} centerLabel="on duty" />
              </div>
              <div className="pulse-metrics">
                <div className="pulse-metric"><span className="pulse-dot-indicator" style={{ background: CHART_COLORS.accent }} /> <span>Working</span><b>{todayBreakdown.working}</b></div>
                <div className="pulse-metric"><span className="pulse-dot-indicator" style={{ background: CHART_COLORS.slate }} /> <span>Weekly off</span><b>{todayBreakdown.weeklyOff}</b></div>
                <div className="pulse-metric"><span className="pulse-dot-indicator" style={{ background: CHART_COLORS.danger }} /> <span>On leave</span><b>{todayBreakdown.leave}</b></div>
                <div className="pulse-metric"><span className="pulse-dot-indicator" style={{ background: CHART_COLORS.purple }} /> <span>Holiday</span><b>{todayBreakdown.holiday}</b></div>
                <div className="pulse-metric"><span className="pulse-dot-indicator" style={{ background: CHART_COLORS.warning }} /> <span>Unassigned</span><b>{todayBreakdown.notScheduled}</b></div>
                <div className="pulse-total">Total people <strong>{todayBreakdown.total}</strong></div>
              </div>
            </div>
          ) : <div className="chart-empty">No roster exists for {longDate(date)}.</div>}
        </Panel>

        <Panel title="Action queue" subtitle="What needs a human decision right now" icon={Flame}>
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
            <span>{hasRoster ? `Latest roster: ${titleCase(roster.status)} v${roster.version}, generated ${shortDate(roster.generatedAt)}.` : 'No roster generated for this month yet.'}</span>
          </div>
        </Panel>
      </div>

      <div className="grid-2">
        <Panel title="Coverage watchlist" subtitle="Lowest-coverage service lines for the selected roster" icon={Radar}
          actions={<Link className="panel-link" to="/coverage">Open coverage radar</Link>}>
          {watchlist.length ? (
            <div className="watchlist">
              {watchlist.map((process, idx) => (
                <div key={process.processId || process.processCode || idx} className="watch-row">
                  <div className="watch-main">
                    <span className="watch-name">{process.processName}</span>
                    <span className="watch-meta">{process.brandName} · {process.required} required / {process.assigned} staffed</span>
                  </div>
                  <div className="watch-bar"><ProgressBar value={process.pct} tone={process.tone} /></div>
                  <span className={`watch-pct tone-${process.tone}`}>{process.pct}%</span>
                </div>
              ))}
            </div>
          ) : <div className="chart-empty">No coverage data for this scope.</div>}
        </Panel>

        <Panel title="Approved leave this month" subtitle={`Time away scheduled in ${monthLabel(month)}`} icon={CalendarOff}
          actions={<Link className="panel-link" to="/leave">Time off</Link>}>
          {employeesOnLeave.length ? (
            <div className="away-list">
              {employeesOnLeave.map((person) => {
                const name = person.employee || person.name || 'Employee';
                const initials = name.split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
                return (
                  <div key={person.id || `${name}-${person.startDate}`} className="away-row">
                    <span className="away-avatar">{initials || '?'}</span>
                    <span className="away-main">
                      <span className="away-name">{name}</span>
                      <span className="away-meta">{person.leaveType || person.type || 'Leave'} · {shortDate(person.startDate)}{person.endDate && person.endDate !== person.startDate ? ` – ${shortDate(person.endDate)}` : ''}</span>
                    </span>
                    <Badge tone="warning">{person.days || 1}d</Badge>
                  </div>
                );
              })}
            </div>
          ) : <div className="chart-empty">No approved leave for this month.</div>}
        </Panel>
      </div>

      <div className="grid-2">
        <Panel title="Client workload mix" subtitle={`Working assignments by client in ${monthLabel(month)}`} icon={Activity}>
          {topBrands.length ? (
            <div className="brand-mix">
              {topBrands.map((brand, idx) => (
                <div key={brand.brandId || brand.brandName || idx} className="brand-mix-row">
                  <div className="brand-mix-head"><span className="brand-mix-name">{brand.brandName}</span><span className="brand-mix-val">{brand.shifts}</span></div>
                  <div className="brand-mix-track"><span className="brand-mix-fill" style={{ width: `${(brand.shifts / maxBrandShifts) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <div className="chart-empty">No staffing data for this month.</div>}
        </Panel>

        <Panel title="Team load snapshot" subtitle={`Assignments by team for ${monthLabel(month)}`} icon={Users}>
          {podSeries.length ? <ColumnChart data={podSeries} height={230} /> : <div className="chart-empty">No team data for this month.</div>}
        </Panel>
      </div>

      <div className="grid-2">
        <Panel title="Upcoming pressure points" subtitle="Next issues to watch" icon={AlertTriangle}>
          {upcomingIssues.length ? (
            <div className="list">
              {upcomingIssues.slice(0, 7).map((issue, index) => (
                <div key={`${issue.date}-${issue.kind}-${index}`} className="list-row">
                  <span className={`list-dot tone-${issue.tone || 'warning'}`}><AlertTriangle size={14} /></span>
                  <div className="list-main">
                    <div className="list-title">{issue.label}</div>
                    <div className="list-sub">{issue.detail}</div>
                  </div>
                  <span className="meta-chip">{shortDate(issue.date)}</span>
                </div>
              ))}
            </div>
          ) : <div className="chart-empty">No upcoming pressure points detected.</div>}
        </Panel>

        <Panel title="Recent movement" subtitle="Latest actions in this workspace" icon={Clock3}
          actions={isManager ? <Link className="panel-link" to="/reports">Open insights</Link> : null}>
          {recentChanges.length ? (
            <div className="list">
              {recentChanges.slice(0, 8).map((row) => (
                <div key={row._id} className="list-row">
                  <span className="list-dot tone-accent"><Activity size={14} /></span>
                  <div className="list-main">
                    <div className="list-title">{auditActionLabel(row.action)}</div>
                    <div className="list-sub">{row.actorName || 'System'}{row.entityLabel ? ` · ${row.entityLabel}` : ''}</div>
                  </div>
                  <span className="muted small">{timeAgo(row.createdAt)}</span>
                </div>
              ))}
            </div>
          ) : <div className="chart-empty">No recent activity yet.</div>}
        </Panel>
      </div>

      {leaveSeries.length > 0 && (
        <Panel title="Leave mix" subtitle={`Approved leave days in ${monthLabel(month)}`} icon={CalendarOff}>
          <div className="leave-mix-row">
            <DonutChart segments={leaveSeries} centerValue={leaveSeries.reduce((s, x) => s + x.value, 0)} centerLabel="days" size={160} thickness={18} />
            <div className="leave-mix-legend">
              {leaveSeries.map((item) => (
                <div key={item.label} className="legend-row"><span className="legend-dot" style={{ background: item.color }} /> <span className="legend-label">{item.label}</span><b className="legend-val">{item.value}</b></div>
              ))}
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
