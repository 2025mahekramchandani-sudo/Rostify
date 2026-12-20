import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  Clock,
  RefreshCw,
  Radar,
  ShieldAlert,
  TrendingUp,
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
  monthShort,
  shortDate,
  timeAgo,
  titleCase,
  todayStr,
} from '../utils/format';
import { Badge, Button, ErrorState, Loading, Panel, ProgressBar, StatCard } from '../components/ui';
import { CoverageChart, DonutChart, ColumnChart, Legend, StackedBar } from '../components/charts';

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

const SUSTAINED_ICON = { width: 14, height: 14 };

export default function OverviewPage() {
  const { user, isManager } = useAuth();
  const { month, toast } = useUi();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => defaultDate(month));

  useEffect(() => {
    setDate(defaultDate(month));
  }, [month]);

  const { data, loading, error, reload } = useFetch(
    () => api.get('/dashboard', { month, date }),
    [month, date]
  );

  const monthDays = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { min: `${month}-01`, max: `${month}-${String(total).padStart(2, '0')}` };
  }, [month]);

  const refresh = () => {
    reload();
    toast.info('Dashboard refreshed with the latest data.');
  };

  if (loading && !data) {
    return (
      <div className="card">
        <Loading label="Loading operations overview…" />
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="card">
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }
  if (!data) return null;

  const { stats, roster, coverage, todayBreakdown, workloadByPod, staffingByBrand, leaveByType, upcomingIssues, recentChanges, employeesOnLeave } = data;
  const hasRoster = Boolean(roster);
  const coverageTone = !hasRoster ? 'neutral' : stats.rosterPct >= 99 ? 'success' : stats.rosterPct >= 90 ? 'warning' : 'danger';

  const todaySegments = todayBreakdown
    ? [
        { label: 'Working', value: todayBreakdown.working, color: CHART_COLORS.accent },
        { label: 'Weekly off', value: todayBreakdown.weeklyOff, color: CHART_COLORS.slate },
        { label: 'Leave', value: todayBreakdown.leave, color: CHART_COLORS.danger },
        { label: 'Holiday', value: todayBreakdown.holiday, color: CHART_COLORS.purple },
        { label: 'Not scheduled', value: todayBreakdown.notScheduled, color: CHART_COLORS.warning },
      ]
    : [];

  const podSeries = workloadByPod.map((pod) => ({ label: pod.name, value: pod.shifts, title: `${pod.name}: ${pod.shifts} working assignments in ${monthLabel(month)}` }));
  const leaveSeries = leaveByType.map((item, index) => ({ label: item.type, value: item.days, color: LEAVE_COLORS[index % LEAVE_COLORS.length] }));
  const attention = [...coverage.processes].sort((a, b) => a.pct - b.pct || b.gaps - a.gaps || a.processCode.localeCompare(b.processCode)).slice(0, 6);
  const maxBrandShifts = Math.max(...staffingByBrand.map((brand) => brand.shifts), 1);
  const topBrands = staffingByBrand.slice(0, 8);

  return (
    <>
      <div className="hero-strip">
        <div>
          <h2>
            {greeting()}, {user?.name?.split(' ')[0]}.
          </h2>
          <p>
            {isManager ? 'Organisation-wide' : `${user?.podName || 'Pod'} pod`} view for {monthLabel(month)}. Figures are derived live from
            {hasRoster ? ' the current roster, allocations, leave and configuration.' : ' people, allocations and configuration.'}
          </p>
        </div>
        <div className="row">
          <label className="hero-date">
            <CalendarDays size={14} />
            <span className="hide-sm">Day snapshot</span>
            <input
              className="input"
              type="date"
              value={date}
              min={monthDays.min}
              max={monthDays.max}
              onChange={(event) => {
                const next = event.target.value;
                if (next && next.startsWith(`${month}-`)) setDate(next);
              }}
            />
          </label>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refresh} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {!hasRoster && (
        <div className="info-banner warning">
          <AlertTriangle />
          <div className="grow">
            <strong>No roster exists for {monthLabel(month)} yet.</strong> Coverage cards below only reflect people and configuration until a roster is
            generated.
          </div>
          {isManager && (
            <Button size="sm" variant="secondary" onClick={() => navigate('/roster')}>
              Open roster planner
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-5">
        <StatCard
          label="Active employees"
          value={stats.activeEmployees}
          tone="accent"
          icon={Users}
          sub={`${stats.activePods} active pod${stats.activePods === 1 ? '' : 's'} · ${stats.totalEmployees - stats.activeEmployees} inactive`}
          foot={
            <>
              <span><b>{stats.activeBrands}</b> brands</span>
              <span><b>{stats.activeProcesses}</b> processes</span>
            </>
          }
        />
        <StatCard
          label="Roster coverage"
          value={hasRoster ? `${stats.rosterPct}%` : '—'}
          tone={coverageTone}
          icon={Radar}
          sub={
            hasRoster ? (
              <>
                <Badge tone={ROSTER_STATUS_TONES[roster.status] || 'neutral'} dot>
                  {titleCase(roster.status)}
                </Badge>
                <span>v{roster.version}</span>
              </>
            ) : (
              'No roster generated'
            )
          }
          foot={
            hasRoster ? (
              <>
                <span><b>{stats.filledShifts}</b> / {stats.requiredShifts} shifts covered</span>
                <span><b>{stats.coverageGaps}</b> gaps</span>
              </>
            ) : (
              <span>Generate a roster to measure coverage</span>
            )
          }
        />
        <StatCard
          label="Pending leave requests"
          value={stats.pendingLeaveRequests}
          tone="warning"
          icon={CalendarOff}
          sub={`${employeesOnLeave.length} approved leave${employeesOnLeave.length === 1 ? '' : 's'} touching ${monthShort(month)}`}
          foot={
            <Link to="/leave" className="row" style={{ gap: 4, color: 'inherit' }}>
              Review requests <ArrowUpRight {...SUSTAINED_ICON} />
            </Link>
          }
        />
        <StatCard
          label="Open critical conflicts"
          value={stats.openCritical}
          tone={stats.openCritical > 0 ? 'danger' : 'success'}
          icon={ShieldAlert}
          sub={`${stats.openWarnings} open warning${stats.openWarnings === 1 ? '' : 's'} on the current roster`}
          foot={
            <Link to="/coverage" className="row" style={{ gap: 4, color: 'inherit' }}>
              Inspect conflicts <ArrowUpRight {...SUSTAINED_ICON} />
            </Link>
          }
        />
        <StatCard
          label="Comp-off balance"
          value={stats.compOffBalance}
          tone="purple"
          icon={CalendarPlus}
          sub="Available comp-off credits across the team"
          foot={<span>Consumed automatically when a Comp Off leave is approved</span>}
        />
      </div>

      <div className="grid grid-3">
        <Panel
          title="Day snapshot"
          icon={Activity}
          subtitle={todayBreakdown ? longDate(date) : `No roster data for ${shortDate(date)}`}
          actions={
            <Link to="/roster" className="btn btn-ghost btn-sm">
              Open roster <ArrowUpRight size={13} />
            </Link>
          }
        >
          {todayBreakdown ? (
            <>
              <div className="row" style={{ gap: 10 }}>
                <Badge tone="accent" className="badge-lg">
                  {todayBreakdown.working} working
                </Badge>
                <Badge tone="neutral" className="badge-lg">
                  {todayBreakdown.weeklyOff} weekly off
                </Badge>
                {todayBreakdown.onLeaveByRequest > 0 && (
                  <Badge tone="danger" className="badge-lg">
                    {todayBreakdown.onLeaveByRequest} on approved leave
                  </Badge>
                )}
              </div>
              <DonutChart data={todaySegments} size={172} thickness={20} centerValue={`${todayBreakdown.working}/${todayBreakdown.total}`} centerLabel="working" />
              <div className="legend-inline">
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: CHART_COLORS.accent }} /> Multi-process days count each person once
                </span>
              </div>
            </>
          ) : (
            <div className="empty" style={{ padding: '28px 12px' }}>
              <div className="empty-icon">
                <CalendarDays />
              </div>
              <div className="empty-title">{hasRoster ? 'Pick a day inside the roster month' : 'No roster to snapshot'}</div>
              <div className="empty-text">
                {hasRoster
                  ? 'Choose the day snapshot date in the header to see who is working, off or on leave.'
                  : 'Generate a roster for this month to see the daily breakdown of working, weekly off and leave statuses.'}
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Workload by pod" icon={Users} subtitle={`Working assignments across ${monthLabel(month)}`}>
          {podSeries.length ? (
            <>
              <ColumnChart data={podSeries} height={214} color={CHART_COLORS.accent} unit=" shifts" />
              <Legend items={[{ label: 'Working assignments (multi-process days count per assignment)', color: CHART_COLORS.accent }]} />
            </>
          ) : (
            <div className="chart-empty">No working assignments recorded for this month yet.</div>
          )}
        </Panel>

        <Panel title="Leave by type" icon={CalendarOff} subtitle={`Approved and pending leave days overlapping ${monthShort(month)}`}>
          {leaveSeries.length ? (
            <DonutChart data={leaveSeries} size={172} thickness={20} centerValue={leaveSeries.reduce((sum, item) => sum + item.value, 0)} centerLabel="leave days" />
          ) : (
            <div className="chart-empty">No approved or pending leave overlaps this month.</div>
          )}
        </Panel>
      </div>

      <div className="two-col">
        <Panel
          title="Daily coverage trend"
          icon={TrendingUp}
          subtitle={hasRoster ? `Required vs genuinely covered shifts per day · ${monthLabel(month)}` : 'Generate a roster to populate this chart'}
          actions={
            <Link to="/coverage" className="btn btn-ghost btn-sm">
              Coverage intelligence <ArrowUpRight size={13} />
            </Link>
          }
        >
          {coverage.days.length ? (
            <>
              <CoverageChart days={coverage.days} height={224} />
              <Legend
                items={[
                  { label: 'Covered', color: '#3ddc97' },
                  { label: 'Partially covered (shortfall in red)', color: '#f6b756' },
                  { label: 'Required staffing track', color: 'rgba(148,163,255,0.25)' },
                ]}
              />
              <div className="summary-banner">
                <div className="mini-stat">
                  <b>{coverage.summary.filledShifts}</b>
                  <span>Filled shifts</span>
                </div>
                <div className="mini-stat">
                  <b>{coverage.summary.requiredShifts}</b>
                  <span>Required shifts</span>
                </div>
                <div className="mini-stat">
                  <b>{coverage.summary.gaps}</b>
                  <span>Unmet shifts</span>
                </div>
                <div className="mini-stat">
                  <b>{coverage.summary.understaffedDays + coverage.summary.noCoverageDays}</b>
                  <span>Days below target</span>
                </div>
              </div>
            </>
          ) : (
            <div className="chart-empty">No coverage data — there is no roster for {monthLabel(month)}.</div>
          )}
        </Panel>

        <Panel title="Processes needing attention" icon={Radar} subtitle="Lowest coverage first; gaps are unmet required shifts">
          {attention.length ? (
            <div className="stack-sm">
              {attention.map((process) => (
                <div key={process.processId} className="stack-xs">
                  <div className="row row-between" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 7 }}>
                      <span className="code-chip">{process.processCode}</span>
                      <span className="small strong">{process.processName}</span>
                    </div>
                    <span className="small muted nowrap">{process.brandName}</span>
                  </div>
                  <div className="row" style={{ gap: 10 }}>
                    <div className="grow">
                      <ProgressBar value={process.pct} tone={process.pct >= 99 ? 'success' : process.pct >= 90 ? 'warning' : 'danger'} />
                    </div>
                    <span className="mono small">{process.pct}%</span>
                    <Badge tone={process.gaps ? 'danger' : 'success'}>{process.gaps ? `${process.gaps} gap${process.gaps === 1 ? '' : 's'}` : 'Full'}</Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="chart-empty">No processes configured for this scope.</div>
          )}
        </Panel>
      </div>

      <div className="two-col">
        <Panel
          title="Staffing by brand"
          icon={Activity}
          subtitle="Most staffed brands by working assignments this month"
          actions={
            <Link to="/brands" className="btn btn-ghost btn-sm">
              All brands <ArrowUpRight size={13} />
            </Link>
          }
        >
          {topBrands.length ? (
            <div className="rank-list">
              {topBrands.map((brand) => (
                <div key={brand.id} className="rank-row">
                  <span className="rank-name">
                    <span className="code-chip" style={{ marginRight: 6 }}>{brand.code}</span>
                    {brand.name}
                  </span>
                  <ProgressBar value={(brand.shifts / maxBrandShifts) * 100} />
                  <span className="rank-value">{brand.shifts}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="chart-empty">No brand staffing recorded yet.</div>
          )}
        </Panel>

        <div className="stack">
          <Panel title="Upcoming coverage gaps" icon={AlertTriangle} subtitle={`Earliest unmet shifts${upcomingIssues.length ? '' : ' — nothing needs attention'}`}>
            {upcomingIssues.length ? (
              <div>
                {upcomingIssues.map((issue, index) => (
                  <div key={`${issue.date}-${issue.processId}-${index}`} className="list-row">
                    <span className="list-dot" style={{ background: 'rgba(255,107,129,.12)', color: '#ff9fad' }}>
                      <AlertTriangle />
                    </span>
                    <div className="list-row-main">
                      <div className="list-row-title">{issue.process}</div>
                      <div className="list-row-sub">
                        {shortDate(issue.date)} · {issue.brand} · {issue.assigned}/{issue.required} covered
                      </div>
                    </div>
                    <Badge tone={issue.type === 'no_coverage' ? 'danger' : 'warning'}>−{issue.missing} shift{issue.missing === 1 ? '' : 's'}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="info-banner success">
                <CheckCircle2 />
                <span>Every required shift on the current roster is covered by an eligible, available employee.</span>
              </div>
            )}
          </Panel>

          <Panel title="Approved leave in the month" icon={CalendarOff} subtitle={`Approved requests overlapping ${monthShort(month)}`}>
            {employeesOnLeave.length ? (
              <div>
                {employeesOnLeave.map((leave) => (
                  <div key={leave.id} className="list-row">
                    <span className="list-dot" style={{ background: 'rgba(255,107,129,.12)', color: '#ff9fad' }}>
                      <CalendarOff />
                    </span>
                    <div className="list-row-main">
                      <div className="list-row-title">{leave.employee}</div>
                      <div className="list-row-sub">
                        {leave.leaveType} · {shortDate(leave.startDate)} → {shortDate(leave.endDate)}
                      </div>
                    </div>
                    <Badge tone="neutral">{leave.days}d</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="chart-empty">No approved leave overlaps {monthLabel(month)}.</div>
            )}
          </Panel>

          {isManager && (
            <Panel title="Recent activity" icon={Clock} subtitle="Latest audited changes across the workspace">
              {recentChanges.length ? (
                <div>
                  {recentChanges.map((log) => (
                    <div key={log._id} className="list-row">
                      <span className="list-dot">
                        <Clock />
                      </span>
                      <div className="list-row-main">
                        <div className="list-row-title">{auditActionLabel(log.action)}</div>
                        <div className="list-row-sub">
                          {log.entityLabel || log.entityType}
                          {log.actorName ? ` · ${log.actorName}` : ''}
                        </div>
                      </div>
                      <span className="small muted nowrap">{timeAgo(log.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="chart-empty">No audited activity yet.</div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
