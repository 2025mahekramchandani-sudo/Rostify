import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Eye,
  Filter,
  Radar,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  CONFLICT_TYPE_LABELS,
  ROSTER_STATUS_TONES,
  SEVERITY_TONES,
  cx,
  dayLabel,
  dayNumber,
  longDate,
  monthDatesList,
  monthLabel,
  pct,
  shortDate,
  titleCase,
} from '../utils/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  Panel,
  ProgressBar,
  Select,
  StatCard,
} from '../components/ui';
import { CoverageChart, Legend } from '../components/charts';

const HEAT_PERIODS = ['adequate', 'understaffed', 'none', 'closed'];

function CellDetailModal({ rosterId, process, day, conflicts, onClose }) {
  const { data, loading, error, reload } = useFetch(() => (rosterId ? api.get(`/rosters/${rosterId}`) : Promise.resolve(null)), [rosterId]);
  const employees = (data?.entries || [])
    .filter((entry) => entry.date === day.date && entry.status === 'working' && String(entry.process?._id || '') === process.processId)
    .sort((a, b) => String(a.employee?.name || '').localeCompare(String(b.employee?.name || '')));
  const cellConflicts = conflicts.filter((conflict) => conflict.date === day.date && String(conflict.process?._id || '') === process.processId);
  const status = day.status;
  return (
    <Modal
      open
      onClose={onClose}
      icon={Eye}
      title={`${process.processCode} · ${process.processName}`}
      subtitle={`${process.brandName} (${process.brandCode}) · ${longDate(day.date)}`}
      size="md"
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
    >
      <div className="summary-banner">
        <div className="mini-stat"><b>{day.assigned}</b><span>Assigned</span></div>
        <div className="mini-stat"><b>{day.required}</b><span>Required</span></div>
        <div className="mini-stat"><b className={status === 'adequate' ? '' : 'text-danger'}>{Math.max(day.required - day.assigned, 0)}</b><span>Shortfall</span></div>
        <div className="mini-stat">
          <b>
            <Badge tone={status === 'adequate' ? 'success' : status === 'understaffed' ? 'warning' : status === 'none' ? 'danger' : 'neutral'} dot>
              {status === 'adequate' ? 'Covered' : status === 'understaffed' ? 'Understaffed' : status === 'none' ? 'No coverage' : 'Closed'}
            </Badge>
          </b>
          <span>Status</span>
        </div>
      </div>
      {status === 'closed' ? (
        <div className="info-banner">
          <AlertTriangle />
          <span>This process does not operate on {longDate(day.date)} according to the process and brand calendars (including any public holiday policy).</span>
        </div>
      ) : (
        <>
          {cellConflicts.length > 0 && (
            <div className="stack-sm">
              {cellConflicts.map((conflict) => (
                <div key={conflict._id} className={cx('conflict-item', conflict.severity)}>
                  <div className="conflict-head">
                    <Badge tone={SEVERITY_TONES[conflict.severity] || 'neutral'} dot>{titleCase(conflict.severity)}</Badge>
                    <Badge tone="neutral">{CONFLICT_TYPE_LABELS[conflict.type] || titleCase(conflict.type)}</Badge>
                  </div>
                  <div className="conflict-msg">{conflict.message}</div>
                  {conflict.suggestion && <div className="conflict-detail">Suggested fix: {conflict.suggestion}</div>}
                </div>
              ))}
            </div>
          )}
          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Employees counted for coverage on this day</div>
            {loading && !data ? (
              <Loading label="Loading assignments…" />
            ) : error && !data ? (
              <ErrorState message={error} onRetry={reload} />
            ) : employees.length ? (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th className="num">Units</th>
                      <th>Source</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((entry) => (
                      <tr key={entry._id}>
                        <td>
                          <div className="cell-main">{entry.employee?.name}</div>
                          <div className="cell-sub">{entry.employee?.empId} · {entry.employee?.designation || '—'}</div>
                        </td>
                        <td className="num">{entry.workloadUnits}</td>
                        <td><Badge tone={entry.source === 'manual' ? 'purple' : entry.source === 'simulation' ? 'info' : 'neutral'}>{titleCase(entry.source || 'engine')}</Badge></td>
                        <td className="small muted">{entry.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="small muted">Nobody is assigned to this process on this day. {status === 'none' ? 'This shift has no coverage at all.' : ''}</p>
            )}
          </div>
          {employees.length > 0 && employees.length >= day.assigned && status !== 'adequate' && (
            <p className="field-hint">Assigned rows shown here can include entries that do not count toward coverage (for example outside an allocation window or skill mismatch). Open the Roster planner to see the detailed conflict record.</p>
          )}
        </>
      )}
    </Modal>
  );
}

export default function CoveragePage() {
  const { isManager, user } = useAuth();
  const { month, toast } = useUi();
  const [severity, setSeverity] = useState('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedCell, setSelectedCell] = useState(null);
  const [acking, setAcking] = useState('');

  const coverageFetch = useFetch(() => api.get('/coverage', { month }), [month]);
  const data = coverageFetch.data;

  const brandCoverage = useMemo(() => {
    const coverage = data?.coverage;
    if (!coverage) return [];
    if (isManager) return coverage.brands || [];
    const inScope = new Set((coverage.processes || []).map((process) => String(process.brandId)));
    return (coverage.brands || []).filter((brand) => inScope.has(String(brand.brandId)));
  }, [data, isManager]);

  const chartDays = useMemo(() => {
    const coverage = data?.coverage;
    if (!coverage) return [];
    if (isManager) return coverage.days || [];
    const allDates = (coverage.days || []).map((day) => day.date);
    const map = new Map(allDates.map((date) => [date, { date, required: 0, assigned: 0 }]));
    for (const process of coverage.processes || []) {
      for (const day of process.days || []) {
        if (!map.has(day.date)) map.set(day.date, { date: day.date, required: 0, assigned: 0 });
        map.get(day.date).required += day.required || 0;
        map.get(day.date).assigned += day.assigned || 0;
      }
    }
    return [...map.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((day) => ({ ...day, pct: day.required ? Math.round((day.assigned / day.required) * 1000) / 10 : 100 }));
  }, [data, isManager]);

  const conflicts = data?.conflicts || [];
  const conflictTypes = useMemo(() => [...new Set(conflicts.map((item) => item.type))].sort(), [conflicts]);
  const filteredConflicts = useMemo(
    () =>
      conflicts
        .filter((item) => (severity === 'all' || item.severity === severity) && (!typeFilter || item.type === typeFilter))
        .sort((a, b) => ({ critical: 0, warning: 1, info: 2 }[a.severity] ?? 9) - ({ critical: 0, warning: 1, info: 2 }[b.severity] ?? 9) || String(a.date || '').localeCompare(String(b.date || '')) || String(a.conflictId || '').localeCompare(String(b.conflictId || ''))),
    [conflicts, severity, typeFilter]
  );

  const acknowledge = async (conflict) => {
    setAcking(conflict._id);
    try {
      await api.patch(`/conflicts/${conflict._id}`, { status: 'acknowledged' });
      toast.success('Conflict acknowledged. It stays in the audit history and is hidden from the open list.');
      coverageFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setAcking('');
    }
  };

  if (coverageFetch.loading && !data) {
    return (
      <div className="stack">
        <div className="page-head"><div><h1 className="page-title">Coverage intelligence</h1></div></div>
        <div className="card"><Loading label="Analysing coverage…" /></div>
      </div>
    );
  }
  if (coverageFetch.error && !data) {
    return <div className="card"><ErrorState message={coverageFetch.error} onRetry={coverageFetch.reload} /></div>;
  }
  if (!data?.roster || !data?.coverage) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1 className="page-title">Coverage intelligence</h1>
            <p className="page-desc">Process-level coverage, daily gaps and explainable conflicts for the selected month.</p>
          </div>
        </div>
        <Panel title={`No roster for ${monthLabel(month)}`} icon={Radar}>
          <EmptyState
            icon={Radar}
            title="Coverage needs a roster"
            message="There is no roster for the selected month yet. Generate one in the Roster planner, then return here to inspect required vs covered shifts, the process heatmap and conflicts."
            action={<Link to="/roster" className="btn btn-primary btn-sm">Open roster planner</Link>}
          />
        </Panel>
      </>
    );
  }

  const { roster, coverage, conflictSummary } = data;
  const summary = coverage.summary;
  const dates = monthDatesList(roster.month);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            Coverage intelligence
            <Badge tone={ROSTER_STATUS_TONES[roster.status] || 'neutral'} dot>{titleCase(roster.status)}</Badge>
            <Badge tone="neutral">v{roster.version}</Badge>
          </h1>
          <p className="page-desc">
            {monthLabel(roster.month)} · {isManager ? 'Organisation-wide' : `${user?.podName || 'Pod'} pod`} view. A shift only counts as covered when the assigned employee is active, allocated on the date, available, not on leave and (when enforced) skill-matched.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/roster" className="btn btn-secondary">Open roster planner</Link>
        </div>
      </div>

      <div className="grid grid-5">
        <StatCard
          label="Coverage"
          value={pct(summary.pct)}
          icon={Radar}
          tone={summary.pct >= 99 ? 'success' : summary.pct >= 90 ? 'warning' : 'danger'}
          sub={`${summary.filledShifts} of ${summary.requiredShifts} required shifts covered`}
          foot={<span><b>{summary.gaps}</b> uncovered shift{summary.gaps === 1 ? '' : 's'}</span>}
        />
        <StatCard
          label="Processes tracked"
          value={summary.processes ?? coverage.processes.length}
          icon={BarChart3}
          tone="info"
          sub={`${coverage.brands.length} brands in scope`}
          foot={<span>Across {dates.length} calendar days</span>}
        />
        <StatCard
          label="Understaffed days"
          value={summary.understaffedDays ?? 0}
          icon={TrendingUp}
          tone="warning"
          sub="Some required shifts uncovered"
        />
        <StatCard
          label="Days with no coverage"
          value={summary.noCoverageDays ?? 0}
          icon={AlertTriangle}
          tone={summary.noCoverageDays ? 'danger' : 'success'}
          sub="Required shifts with zero eligible cover"
        />
        <StatCard
          label="Open conflicts"
          value={conflicts.length}
          icon={ShieldAlert}
          tone={conflictSummary?.critical ? 'danger' : conflictSummary?.warnings ? 'warning' : 'success'}
          sub={`${conflictSummary?.critical ?? 0} critical · ${conflictSummary?.warnings ?? 0} warning · ${conflictSummary?.info ?? 0} info`}
        />
      </div>

      <div className="two-col">
        <Panel
          title="Daily coverage"
          icon={TrendingUp}
          subtitle="Coloured bar = covered portion of required staffing; red cap = uncovered gap."
        >
          <CoverageChart days={chartDays} height={236} />
          <Legend
            items={[
              { label: 'Fully covered', color: '#3ddc97' },
              { label: 'Partially covered', color: '#f6b756' },
              { label: 'Uncovered gap', color: '#ff6b81' },
              { label: 'Required staffing track', color: 'rgba(148,163,255,0.25)' },
            ]}
          />
        </Panel>

        <Panel title="Coverage by brand" icon={BarChart3} subtitle="Ranked by lowest coverage first">
          {!brandCoverage.length ? (
            <div className="chart-empty">No brand coverage in this scope.</div>
          ) : (
            <div className="stack-sm" style={{ maxHeight: 300, overflowY: 'auto', paddingRight: 4 }}>
              {[...brandCoverage]
                .sort((a, b) => a.pct - b.pct || a.brandName.localeCompare(b.brandName))
                .map((brand) => (
                  <div key={brand.brandId} className="stack-xs">
                    <div className="row row-between" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="code-chip">{brand.brandCode}</span>
                        <span className="small strong">{brand.brandName}</span>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="small muted">{brand.filled}/{brand.required}</span>
                        <Badge tone={brand.gaps ? (brand.pct >= 90 ? 'warning' : 'danger') : 'success'}>{brand.gaps ? `${brand.gaps} gap${brand.gaps === 1 ? '' : 's'}` : 'Full'}</Badge>
                      </div>
                    </div>
                    <div className="progress-row">
                      <ProgressBar value={brand.pct} tone={brand.pct >= 99 ? 'success' : brand.pct >= 90 ? 'warning' : 'danger'} />
                      <span className="mono">{pct(brand.pct)}</span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="Process × day coverage heatmap"
        icon={Radar}
        subtitle="Click any cell to inspect the process-day, counted assignments and linked conflicts."
        actions={
          <div className="heat-legend">
            {HEAT_PERIODS.map((status) => (
              <span key={status}>
                <span className={cx('heat-swatch', `hm-${status}`)} style={heatSwatchStyle(status)} />
                {status === 'adequate' ? 'Covered' : status === 'understaffed' ? 'Understaffed' : status === 'none' ? 'No coverage' : 'Closed'}
              </span>
            ))}
          </div>
        }
      >
        {!coverage.processes.length ? (
          <EmptyState icon={Radar} title="No processes to show" message="No process coverage data exists for this roster scope." />
        ) : (
          <div className="heatmap-wrap">
            <table className="hm-table">
              <thead>
                <tr>
                  <th className="hm-sticky">Process</th>
                  {dates.map((date) => (
                    <th key={date} title={longDate(date)}>
                      <div>{dayNumber(date)}</div>
                      <div style={{ fontSize: 8.5, fontWeight: 600, opacity: 0.75 }}>{dayLabel(date).slice(0, 1)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coverage.processes.map((process) => (
                  <tr key={process.processId}>
                    <td className="hm-sticky">
                      <div className="hm-proc">
                        <span className="code-chip">{process.processCode}</span>
                        <span title={`${process.processName} · ${process.brandName}`}>{process.processName}</span>
                        <span className="small muted" style={{ marginLeft: 'auto' }}>{process.pct}%</span>
                      </div>
                    </td>
                    {dates.map((date) => {
                      const day = process.days.find((item) => item.date === date);
                      if (!day) return <td key={date}><div className="hm-cell closed" title={`${date} · no data`} /></td>;
                      return (
                        <td key={date}>
                          <div
                            className={cx('hm-cell', day.status)}
                            title={`${process.processCode} · ${date} · ${day.status === 'closed' ? 'Closed' : `${day.assigned}/${day.required} covered (${titleCase(day.status)})`} — click to inspect`}
                            role="button"
                            tabIndex={0}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedCell({ process, day })}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                setSelectedCell({ process, day });
                              }
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Open conflicts"
        icon={ShieldAlert}
        subtitle="Each conflict explains what broke, why, and a concrete suggested fix."
        actions={
          <div className="row">
            <Field label="Severity" className="narrow">
              <Select value={severity} onChange={(event) => setSeverity(event.target.value)} aria-label="Filter conflict severity">
                <option value="all">All severities</option>
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </Select>
            </Field>
            <Field label="Type" className="narrow">
              <Select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter conflict type">
                <option value="">All types</option>
                {conflictTypes.map((type) => (
                  <option key={type} value={type}>{CONFLICT_TYPE_LABELS[type] || titleCase(type)}</option>
                ))}
              </Select>
            </Field>
          </div>
        }
      >
        {!conflicts.length ? (
          <div className="info-banner success">
            <CheckCircle2 />
            <span>No open conflicts on this roster. Every assignment satisfies the hard constraints and required staffing is covered.</span>
          </div>
        ) : !filteredConflicts.length ? (
          <EmptyState
            icon={Filter}
            title="No conflicts match these filters"
            message="Adjust or clear the severity/type filter to review the remaining open conflicts."
            action={<Button variant="secondary" size="sm" onClick={() => { setSeverity('all'); setTypeFilter(''); }}>Clear filters</Button>}
          />
        ) : (
          <div className="stack-sm">
            {filteredConflicts.map((conflict) => (
              <div key={conflict._id} className={cx('conflict-item', conflict.severity)}>
                <div className="conflict-head">
                  <Badge tone={SEVERITY_TONES[conflict.severity] || 'neutral'} dot>{titleCase(conflict.severity)}</Badge>
                  <Badge tone="neutral">{CONFLICT_TYPE_LABELS[conflict.type] || titleCase(conflict.type)}</Badge>
                  {conflict.date && <Badge tone="neutral">{shortDate(conflict.date)}</Badge>}
                  {conflict.employee?.name && <Badge tone="info">{conflict.employee.name}{conflict.employee.empId ? ` · ${conflict.employee.empId}` : ''}</Badge>}
                  {conflict.process?.code && <span className="code-chip">{conflict.process.code}</span>}
                  {conflict.brand?.code && <span className="meta-chip">{conflict.brand.code}</span>}
                </div>
                <div className="conflict-msg">{conflict.message}</div>
                {conflict.explanation && <div className="conflict-detail">{conflict.explanation}</div>}
                {conflict.suggestion && (
                  <div className="conflict-detail">
                    <span className="text-accent strong">Suggested fix: </span>
                    {conflict.suggestion}
                  </div>
                )}
                {isManager && (
                  <div className="conflict-actions">
                    <Button variant="secondary" size="sm" icon={CheckCircle2} loading={acking === conflict._id} onClick={() => acknowledge(conflict)}>
                      Acknowledge conflict
                    </Button>
                    <span className="xsmall muted">Acknowledging hides it from the open list without changing any roster entry.</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      {selectedCell && (
        <CellDetailModal
          rosterId={String(roster.id)}
          process={selectedCell.process}
          day={selectedCell.day}
          conflicts={conflicts}
          onClose={() => setSelectedCell(null)}
        />
      )}
    </>
  );
}

function heatSwatchStyle(status) {
  const map = {
    adequate: { background: 'rgba(61,220,151,0.5)' },
    understaffed: { background: 'rgba(246,183,86,0.75)' },
    none: { background: 'rgba(255,107,129,0.8)' },
    closed: { background: 'rgba(147,160,200,0.07)', border: '1px solid rgba(148,163,255,0.16)' },
  };
  return map[status];
}
