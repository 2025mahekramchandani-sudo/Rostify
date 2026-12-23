import { Fragment, useMemo, useState } from 'react';
import {
  Archive,
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  History,
  Layers,
  Radar,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { api, downloadExport } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  AUDIT_ENTITY_TYPES,
  LEAVE_STATUS_TONES,
  ROSTER_STATUS_TONES,
  auditActionLabel,
  cx,
  monthLabel,
  pct,
  shortDate,
  timestamp,
  titleCase,
  weekdayNames,
} from '../utils/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Panel,
  ProgressBar,
  Select,
  StatCard,
  Tabs,
} from '../components/ui';

const EXPORTS = [
  { type: 'roster', label: 'Roster CSV', icon: FileSpreadsheet },
  { type: 'coverage', label: 'Coverage CSV', icon: Radar },
  { type: 'leaves', label: 'Leaves CSV', icon: CalendarOff },
  { type: 'employees', label: 'Employees CSV', icon: Users },
];

function JsonBlock({ label, value }) {
  if (value === null || value === undefined || (typeof value === 'object' && Object.keys(value).length === 0)) return null;
  return (
    <div>
      <div className="json-label">{label}</div>
      <pre className="json-block">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

function SummaryTab({ month, isManager, podFilter, setPodFilter, pods }) {
  const { toast } = useUi();
  const [exporting, setExporting] = useState('');
  const summaryFetch = useFetch(
    () => api.get('/reports/summary', { month, pod: isManager ? podFilter || undefined : undefined }),
    [month, podFilter, isManager]
  );
  const report = summaryFetch.data;

  const runExport = async (type, label) => {
    setExporting(type);
    try {
      await downloadExport(type, { month, pod: isManager ? podFilter || undefined : undefined }, `rostify-${type}.csv`);
      toast.success(`${label} downloaded.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setExporting('');
    }
  };

  if (summaryFetch.loading && !report) return <div className="card"><Loading label="Building reportâ€¦" /></div>;
  if (summaryFetch.error && !report) return <div className="card"><ErrorState message={summaryFetch.error} onRetry={summaryFetch.reload} /></div>;
  if (!report) return null;

  const { roster, coverage, utilisation, leaves, versions } = report;
  const summary = roster?.summary || {};

  return (
    <div className="stack">
      <div className="card panel">
        <div className="row row-between" style={{ alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <div className="section-label">Monthly report pack Â· {report.monthName}</div>
            <h2 style={{ fontSize: 18, fontWeight: 720, letterSpacing: '-0.02em', marginTop: 3 }}>
              {report.scope?.label || 'Report'}
            </h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              Live snapshot built from the current roster, allocation and leave records.
            </p>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {isManager && (
              <Field label="Pod scope" className="narrow">
                <Select value={podFilter} onChange={(event) => setPodFilter(event.target.value)}>
                  <option value="">Organisation</option>
                  {pods.map((pod) => <option key={pod._id} value={String(pod._id)}>{pod.name}</option>)}
                </Select>
              </Field>
            )}
            {EXPORTS.map((item) => (
              <Button
                key={item.type}
                variant="secondary"
                size="sm"
                icon={Download}
                loading={exporting === item.type}
                onClick={() => runExport(item.type, item.label)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-5">
        <StatCard
          label="Coverage"
          value={pct(coverage.summary.pct)}
          icon={Radar}
          tone={coverage.summary.pct >= 99 ? 'success' : coverage.summary.pct >= 90 ? 'warning' : 'danger'}
          sub={`${coverage.summary.filledShifts} of ${coverage.summary.requiredShifts} shifts covered`}
        />
        <StatCard
          label="Roster status"
          value={roster ? `v${roster.version}` : 'None'}
          icon={Layers}
          tone={roster ? 'info' : 'warning'}
          sub={roster ? `${titleCase(roster.status)} Â· ${summary.assignments ?? 0} assignments` : 'No roster for this month'}
        />
        <StatCard
          label="Employees in scope"
          value={utilisation.length}
          icon={Users}
          tone="teal"
          sub={`${utilisation.filter((row) => row.status === 'active').length} active`}
        />
        <StatCard
          label="Leave requests overlapping"
          value={leaves.total}
          icon={CalendarOff}
          tone={leaves.pending ? 'warning' : 'purple'}
          sub={`${leaves.approved} approved Â· ${leaves.pending} pending`}
        />
        <StatCard
          label="Recorded conflicts"
          value={(summary.critical ?? 0) + (summary.warnings ?? 0)}
          icon={ShieldCheck}
          tone={summary.critical ? 'danger' : 'success'}
          sub={`${summary.critical ?? 0} critical Â· ${summary.warnings ?? 0} warnings`}
        />
      </div>

      <div className="two-col">
        <Panel title="Roster snapshot" icon={Layers} subtitle="Latest roster for the selected month">
          {!roster ? (
            <EmptyState icon={Layers} title="No roster for this month" message="Generate a roster in the Roster planner to include utilisation and coverage in this report." />
          ) : (
            <div className="stack-sm">
              <div className="row" style={{ gap: 6 }}>
                <Badge tone={ROSTER_STATUS_TONES[roster.status] || 'neutral'} dot>{titleCase(roster.status)}</Badge>
                <Badge tone="neutral">v{roster.version}</Badge>
              </div>
              <div className="kv-list">
                <div className="kv"><span>Generated</span><span>{timestamp(roster.generatedAt)}</span></div>
                <div className="kv"><span>Published</span><span>{roster.publishedAt ? timestamp(roster.publishedAt) : 'Not yet'}</span></div>
                <div className="kv"><span>Required shifts</span><span>{summary.requiredShifts ?? 0}</span></div>
                <div className="kv"><span>Filled shifts</span><span>{summary.filledShifts ?? 0}</span></div>
                <div className="kv"><span>Uncovered shifts</span><span>{summary.unsatisfied ?? 0}</span></div>
                <div className="kv"><span>Entry rows</span><span>{report.entriesCount}</span></div>
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Version history" icon={History} subtitle="Every generated version is kept; published snapshots are immutable">
          {!versions?.length ? (
            <p className="small muted">No versions recorded for this month.</p>
          ) : (
            <div className="table-wrap" style={{ border: 'none' }}>
              <table className="table table-compact table-report">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Status</th>
                    <th className="num">Assignments</th>
                    <th className="num">Coverage</th>
                    <th>Generated</th>
                    <th>Published</th>
                  </tr>
                </thead>
                <tbody>
                  {versions.map((version) => (
                    <tr key={version._id || version.version}>
                      <td className="strong">v{version.version}</td>
                      <td><Badge tone={ROSTER_STATUS_TONES[version.status] || 'neutral'} dot>{titleCase(version.status)}</Badge></td>
                      <td className="num">{version.summary?.assignments ?? 'â€”'}</td>
                      <td className="num">{version.summary ? pct(version.summary.coveragePct) : 'â€”'}</td>
                      <td className="small muted nowrap">{timestamp(version.generatedAt)}</td>
                      <td className="small muted nowrap">{version.publishedAt ? timestamp(version.publishedAt) : 'â€”'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Service line coverage" icon={Radar} subtitle="Required vs counted assignments for the selected month" flush>
        {!coverage.processes.length ? (
          <EmptyState icon={Radar} title="No coverage rows" message="No process operates in this scope for the selected month." />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table table-compact table-report">
              <thead>
                <tr>
                  <th>Service line</th>
                  <th>Brand</th>
                  <th className="num">Required</th>
                  <th className="num">Assigned</th>
                  <th className="num">Gaps</th>
                  <th style={{ minWidth: 150 }}>Coverage</th>
                </tr>
              </thead>
              <tbody>
                {coverage.processes.map((process) => (
                  <tr key={process.processId}>
                    <td>
                      <div className="cell-main">{process.processName}</div>
                      <div className="cell-sub mono">{process.processCode}</div>
                    </td>
                    <td className="small">{process.brandName}</td>
                    <td className="num">{process.required}</td>
                    <td className="num">{process.filled}</td>
                    <td className="num">{process.gaps ? <span className="minus strong">{process.gaps}</span> : '0'}</td>
                    <td>
                      <div className="progress-row">
                        <ProgressBar value={process.pct} tone={process.pct >= 99 ? 'success' : process.pct >= 90 ? 'warning' : 'danger'} />
                        <span className="mono">{pct(process.pct)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Employee utilisation"
        icon={Users}
        subtitle="Assignments, working days, offs and leave from the latest roster plus allocation context"
        flush
      >
        {!utilisation.length ? (
          <EmptyState icon={Users} title="No employees in scope" message="No employees match the selected pod scope." />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table table-compact table-report">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Pod</th>
                  <th>Status</th>
                  <th className="num">Working days</th>
                  <th className="num">Assignments</th>
                  <th className="num">Units</th>
                  <th className="num">Weekly offs</th>
                  <th className="num">Leave</th>
                  <th className="num">Holiday</th>
                  <th className="num">Unassigned</th>
                  <th>Preferred offs</th>
                  <th>Brands</th>
                  <th>Service lines</th>
                </tr>
              </thead>
              <tbody>
                {utilisation.map((row) => (
                  <tr key={row.employeeId}>
                    <td>
                      <div className="cell-main">{row.name}</div>
                      <div className="cell-sub">{row.empId} Â· {row.designation}</div>
                    </td>
                    <td className="small">{row.pod}</td>
                    <td><Badge tone={row.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(row.status)}</Badge></td>
                    <td className="num">{row.workingDays}</td>
                    <td className="num">{row.assignments}</td>
                    <td className="num">{row.workloadUnits}</td>
                    <td className="num">{row.weeklyOffs}</td>
                    <td className="num">{row.leaveDays}</td>
                    <td className="num">{row.holidays}</td>
                    <td className="num">{row.unassigned ? <span className="minus strong">{row.unassigned}</span> : '0'}</td>
                    <td className="small muted">{weekdayNames(row.weeklyOffPreference).join(', ') || 'â€”'}</td>
                    <td>
                      {row.brands.length ? (
                        <div className="chip-list">{row.brands.map((code) => <span key={code} className="code-chip">{code}</span>)}</div>
                      ) : (
                        <span className="muted small">â€”</span>
                      )}
                    </td>
                    <td>
                      {row.processes.length ? (
                        <div className="chip-list">{row.processes.map((code) => <span key={code} className="meta-chip">{code}</span>)}</div>
                      ) : (
                        <span className="muted small">â€”</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Leave summary" icon={CalendarOff} subtitle={`Requests overlapping ${monthLabel(month)} for employees in scope`} flush>
        {!leaves.rows.length ? (
          <EmptyState icon={CalendarOff} title="No leave overlaps this month" message="No leave requests intersect the selected month for employees in scope." />
        ) : (
          <>
            {leaves.byType?.length > 0 && (
              <div className="panel-body" style={{ paddingBottom: 0 }}>
                <div className="chip-list">
                  {leaves.byType.map((row) => (
                    <span key={`${row.status}-${row.type}`} className="meta-chip">
                      <Badge tone={LEAVE_STATUS_TONES[row.status] || 'neutral'}>{titleCase(row.status)}</Badge>
                      {row.type} Â· <b>{row.days}</b> day{row.days === 1 ? '' : 's'}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table table-compact table-report">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th className="num">Days</th>
                    <th>Status</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.rows.map((leave) => (
                    <tr key={leave._id}>
                      <td>
                        <div className="cell-main">{leave.employee?.name || 'Employee'}</div>
                        <div className="cell-sub">{leave.employee?.empId}</div>
                      </td>
                      <td className="small">{leave.leaveType}</td>
                      <td className="small nowrap">{shortDate(leave.startDate)} â†’ {shortDate(leave.endDate)}</td>
                      <td className="num">{leave.days}</td>
                      <td><Badge tone={LEAVE_STATUS_TONES[leave.status] || 'neutral'} dot>{titleCase(leave.status)}</Badge></td>
                      <td className="small muted">{leave.reason || 'â€”'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}

function AuditTab() {
  const [filters, setFilters] = useState({ entityType: '', action: '', from: '', to: '', limit: '150' });
  const [expandedId, setExpandedId] = useState('');
  const auditFetch = useFetch(
    () =>
      api.get('/reports/audit', {
        limit: filters.limit,
        entityType: filters.entityType || undefined,
        action: filters.action || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
      }),
    [filters.entityType, filters.action, filters.from, filters.to, filters.limit]
  );
  const logs = auditFetch.data?.logs || [];
  const hasFilters = filters.entityType || filters.action || filters.from || filters.to;

  return (
    <div className="stack">
      <div className="card panel">
        <div className="filter-bar">
          <Field label="Entity type">
            <Select value={filters.entityType} onChange={(event) => setFilters((f) => ({ ...f, entityType: event.target.value }))}>
              <option value="">All entities</option>
              {AUDIT_ENTITY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </Select>
          </Field>
          <Field label="Action prefix" hint="e.g. leave, roster, simulation">
            <Input value={filters.action} onChange={(event) => setFilters((f) => ({ ...f, action: event.target.value }))} placeholder="leave" />
          </Field>
          <Field label="From">
            <Input type="date" value={filters.from} onChange={(event) => setFilters((f) => ({ ...f, from: event.target.value }))} />
          </Field>
          <Field label="To">
            <Input type="date" value={filters.to} onChange={(event) => setFilters((f) => ({ ...f, to: event.target.value }))} />
          </Field>
          <Field label="Limit">
            <Select value={filters.limit} onChange={(event) => setFilters((f) => ({ ...f, limit: event.target.value }))}>
              <option value="50">50</option>
              <option value="150">150</option>
              <option value="300">300</option>
              <option value="500">500</option>
            </Select>
          </Field>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={() => setFilters((f) => ({ ...f, entityType: '', action: '', from: '', to: '' }))}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <Panel
        title="Audit trail"
        icon={History}
        subtitle="Every mutation of operational data is recorded with actor, before/after values and metadata"
        actions={
          <Button variant="secondary" size="sm" icon={FileBarChart2} onClick={auditFetch.reload} loading={auditFetch.loading}>
            Refresh
          </Button>
        }
        flush
      >
        {auditFetch.loading && !auditFetch.data ? (
          <Loading label="Loading audit trailâ€¦" />
        ) : auditFetch.error && !auditFetch.data ? (
          <ErrorState message={auditFetch.error} onRetry={auditFetch.reload} />
        ) : !logs.length ? (
          <EmptyState
            icon={Search}
            title="No audit entries match"
            message={hasFilters ? 'Try widening the filters or clearing the action prefix.' : 'Audit entries will appear here as soon as data is changed.'}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table table-compact table-report">
              <thead>
                <tr>
                  <th style={{ width: 34 }} />
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const open = expandedId === log._id;
                  const hasDetail = [log.before, log.after, log.meta].some((value) => value && typeof value === 'object' && Object.keys(value).length > 0);
                  return (
                    <Fragment key={log._id}>
                      <tr className={hasDetail ? 'clickable' : ''} onClick={() => hasDetail && setExpandedId(open ? '' : log._id)}>
                        <td>{hasDetail ? (open ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}</td>
                        <td className="small nowrap muted">{timestamp(log.createdAt)}</td>
                        <td>
                          <div className="cell-main">{log.actorName || 'System'}</div>
                          <div className="cell-sub">{titleCase(log.actorRole || 'system')}</div>
                        </td>
                        <td>
                          <div className="small strong">{auditActionLabel(log.action)}</div>
                          <div className="cell-sub mono">{log.action}</div>
                        </td>
                        <td>
                          <div className="small">{log.entityType}</div>
                          {log.entityLabel && <div className="cell-sub">{log.entityLabel}</div>}
                        </td>
                        <td className="small muted">{log.ip || 'â€”'}</td>
                      </tr>
                      {open && hasDetail && (
                        <tr>
                          <td colSpan={6} className="audit-row-detail">
                            <div className="audit-json">
                              <JsonBlock label="Before" value={log.before} />
                              <JsonBlock label="After" value={log.after} />
                              <JsonBlock label="Metadata" value={log.meta} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export default function ReportsPage() {
  const { isManager } = useAuth();
  const { month } = useUi();
  const [tab, setTab] = useState('summary');
  const [podFilter, setPodFilter] = useState('');
  const podsFetch = useFetch(() => (isManager ? api.get('/pods') : Promise.resolve({ pods: [] })), [isManager]);
  const pods = podsFetch.data?.pods || [];

  const tabs = useMemo(() => {
    const items = [{ id: 'summary', label: 'Monthly summary', icon: FileBarChart2 }];
    if (isManager) items.push({ id: 'audit', label: 'Audit trail', icon: History });
    return items;
  }, [isManager]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Insights</h1>
          <p className="page-desc">
            Monthly operational report built from live roster, allocation and leave records, plus CSV exports and â€” for managers â€” the complete audit trail of every mutation.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="neutral">{monthLabel(month)}</Badge>
          {isManager && <Badge tone="accent" dot><ShieldCheck size={11} /> Manager insights</Badge>}
        </div>
      </div>

      <div className="card panel" style={{ gap: 0, paddingBottom: 0 }}>
        <Tabs tabs={tabs} active={tab} onChange={setTab} />
      </div>

      {tab === 'summary' && (
        <SummaryTab month={month} isManager={isManager} podFilter={podFilter} setPodFilter={setPodFilter} pods={pods} />
      )}
      {tab === 'audit' && isManager && <AuditTab />}
    </>
  );
}
