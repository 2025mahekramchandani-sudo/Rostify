import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  GitCompareArrows,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  ENTRY_STATUS_LABELS,
  LEAVE_TYPES,
  SEVERITY_TONES,
  SIM_CHANGE_TYPES,
  WEEKDAYS,
  cx,
  monthLabel,
  pct,
  shortDate,
  timestamp,
  titleCase,
} from '../utils/format';
import {
  Badge,
  Button,
  CheckGroup,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Panel,
  SegTabs,
  Select,
  Textarea,
} from '../components/ui';

const SCENARIO_TONES = { simulated: 'info', applied: 'success', discarded: 'neutral' };
const CHANGE_LABELS = Object.fromEntries(SIM_CHANGE_TYPES.map((type) => [type.value, type.label]));

function initialParams(type, month) {
  const base = { startDate: `${month}-01`, endDate: `${month}-10` };
  switch (type) {
    case 'leave_request':
      return { ...base, employeeId: '', leaveType: 'Casual Leave' };
    case 'employee_unavailable':
      return { ...base, employeeId: '', reason: 'Scenario: unavailable' };
    case 'weekly_off_change':
      return { employeeId: '', weeklyOffDays: [0] };
    case 'transfer':
      return { employeeId: '', podId: '' };
    case 'allocation_change':
      return { employeeId: '', action: 'add', processId: '', workloadUnits: 4, allocationId: '' };
    case 'brand_calendar_change':
      return { brandId: '', operatingDays: [1, 2, 3, 4, 5], closedOnPublicHolidays: true };
    case 'min_coverage_change':
      return { processId: '', minStaffing: 1 };
    case 'capacity_change':
      return { employeeId: '', maxDailyWorkload: 8 };
    default:
      return base;
  }
}

function ChangeParams({ type, params, setParams, employees, pods, brands, processes, allocations }) {
  const set = (key, value) => setParams((current) => ({ ...current, [key]: value }));
  const employeeSelect = (
    <Field label="Employee" required className="full">
      <Select value={params.employeeId || ''} onChange={(event) => set('employeeId', event.target.value)}>
        <option value="">Choose employee</option>
        {employees.map((employee) => (
          <option key={employee._id} value={String(employee._id)}>
            {employee.empId} Â· {employee.name}{employee.pod?.name ? ` (${employee.pod.name})` : ''}
          </option>
        ))}
      </Select>
    </Field>
  );
  const dateRange = (
    <>
      <Field label="From" required>
        <Input type="date" value={params.startDate || ''} onChange={(event) => set('startDate', event.target.value)} />
      </Field>
      <Field label="To" required>
        <Input type="date" value={params.endDate || ''} min={params.startDate || undefined} onChange={(event) => set('endDate', event.target.value)} />
      </Field>
    </>
  );

  if (type === 'leave_request') {
    return (
      <>
        {employeeSelect}
        <Field label="Leave type">
          <Select value={params.leaveType || 'Casual Leave'} onChange={(event) => set('leaveType', event.target.value)}>
            {LEAVE_TYPES.map((leaveType) => <option key={leaveType} value={leaveType}>{leaveType}</option>)}
          </Select>
        </Field>
        <div className="field" />
        {dateRange}
      </>
    );
  }

  if (type === 'employee_unavailable') {
    return (
      <>
        {employeeSelect}
        <Field label="Reason" className="full">
          <Input value={params.reason || ''} onChange={(event) => set('reason', event.target.value)} placeholder="Client visit, training, travelâ€¦" />
        </Field>
        {dateRange}
      </>
    );
  }

  if (type === 'weekly_off_change') {
    return (
      <>
        {employeeSelect}
        <Field label="New preferred weekly off days" required className="full" hint="The scheduler plans weekly offs on these weekdays where demand allows.">
          <CheckGroup
            options={WEEKDAYS.map((day) => ({ value: day.value, label: day.label }))}
            value={params.weeklyOffDays || []}
            onChange={(value) => set('weeklyOffDays', value)}
          />
        </Field>
      </>
    );
  }

  if (type === 'transfer') {
    return (
      <>
        {employeeSelect}
        <Field label="Target pod" required className="full">
          <Select value={params.podId || ''} onChange={(event) => set('podId', event.target.value)}>
            <option value="">Choose pod</option>
            {pods.map((pod) => <option key={pod._id} value={String(pod._id)}>{pod.name} Â· {pod.code}</option>)}
          </Select>
        </Field>
      </>
    );
  }

  if (type === 'allocation_change') {
    const employeeAllocations = allocations.filter(
      (allocation) => String(allocation.employee?._id || allocation.employee) === params.employeeId
    );
    return (
      <>
        {employeeSelect}
        <Field label="Action">
          <Select
            value={params.action || 'add'}
            onChange={(event) => setParams((current) => ({ ...current, action: event.target.value }))}
          >
            <option value="add">Add an allocation</option>
            <option value="remove">Remove an allocation</option>
          </Select>
        </Field>
        {params.action === 'remove' ? (
          <Field label="Allocation to remove" required className="full">
            <Select value={params.allocationId || ''} onChange={(event) => set('allocationId', event.target.value)}>
              <option value="">{params.employeeId ? 'Choose allocation' : 'Choose an employee first'}</option>
              {employeeAllocations.map((allocation) => (
                <option key={allocation._id} value={String(allocation._id)}>
                  {allocation.process?.code} Â· {allocation.process?.name} ({allocation.workloadUnits} units)
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="Service line to add" required className="full">
              <Select value={params.processId || ''} onChange={(event) => set('processId', event.target.value)}>
                <option value="">Choose process</option>
                {processes.map((process) => (
                  <option key={process._id} value={String(process._id)}>
                    {process.brand?.code ? `${process.brand.code} Â· ` : ''}{process.code} Â· {process.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Workload units">
              <Input
                type="number"
                min={1}
                max={24}
                value={params.workloadUnits ?? 4}
                onChange={(event) => set('workloadUnits', event.target.value)}
              />
            </Field>
          </>
        )}
      </>
    );
  }

  if (type === 'brand_calendar_change') {
    return (
      <>
        <Field label="Brand" required className="full">
          <Select value={params.brandId || ''} onChange={(event) => set('brandId', event.target.value)}>
            <option value="">Choose brand</option>
            {brands.map((brand) => <option key={brand._id} value={String(brand._id)}>{brand.name} Â· {brand.code}</option>)}
          </Select>
        </Field>
        <Field label="Proposed operating days" required className="full">
          <CheckGroup
            options={WEEKDAYS.map((day) => ({ value: day.value, label: day.label }))}
            value={params.operatingDays || []}
            onChange={(value) => set('operatingDays', value)}
          />
        </Field>
        <label className="checkbox-row full">
          <input
            type="checkbox"
            className="check"
            checked={Boolean(params.closedOnPublicHolidays)}
            onChange={(event) => set('closedOnPublicHolidays', event.target.checked)}
          />
          <span>Closed on public holidays</span>
        </label>
      </>
    );
  }

  if (type === 'min_coverage_change') {
    return (
      <>
        <Field label="Service line" required className="full">
          <Select value={params.processId || ''} onChange={(event) => set('processId', event.target.value)}>
            <option value="">Choose process</option>
            {processes.map((process) => (
              <option key={process._id} value={String(process._id)}>
                {process.brand?.code ? `${process.brand.code} Â· ` : ''}{process.code} Â· {process.name} (currently {process.minStaffing})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Proposed minimum staffing" required hint="Between 0 and 20 people per operating day.">
          <Input
            type="number"
            min={0}
            max={20}
            value={params.minStaffing ?? 1}
            onChange={(event) => set('minStaffing', event.target.value)}
          />
        </Field>
      </>
    );
  }

  if (type === 'capacity_change') {
    return (
      <>
        {employeeSelect}
        <Field label="Proposed daily capacity (units)" required hint="How many workload units this employee can carry per day.">
          <Input
            type="number"
            min={1}
            max={24}
            value={params.maxDailyWorkload ?? 8}
            onChange={(event) => set('maxDailyWorkload', event.target.value)}
          />
        </Field>
      </>
    );
  }

  return null;
}

function diffCount(result) {
  if (!result?.diff) return 0;
  const { added, removed, statusChanges, coverageChanges, newConflicts, resolvedConflicts, unsatisfied } = result.diff;
  return (added?.length || 0) + (removed?.length || 0) + (statusChanges?.length || 0) +
    (coverageChanges?.length || 0) + (newConflicts?.length || 0) + (resolvedConflicts?.length || 0) + (unsatisfied?.length || 0);
}

function ResultView({ payload, employees, brands, processes, applying, discarding, onApply, onDiscard }) {
  const [tab, setTab] = useState('assignments');
  const result = payload?.result;
  const scenario = payload?.scenario;
  if (!result) return null;
  const employeeName = (id) => {
    const employee = employees.find((item) => String(item._id) === String(id));
    return employee ? `${employee.name} (${employee.empId})` : 'Employee';
  };
  const processLabel = (id) => {
    const process = processes.find((item) => String(item._id) === String(id));
    return process ? `${process.code} Â· ${process.name}` : 'Service line';
  };
  const brandCode = (id) => brands.find((item) => String(item._id) === String(id))?.code || '';

  const impact = result.impact || {};
  const diff = result.diff || {};
  const assignmentRows = [
    ...(diff.added || []).map((row) => ({ ...row, direction: 'added' })),
    ...(diff.removed || []).map((row) => ({ ...row, direction: 'removed' })),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.employee).localeCompare(String(b.employee)));
  const counts = {
    assignments: assignmentRows.length,
    statusChanges: diff.statusChanges?.length || 0,
    coverageChanges: diff.coverageChangeCount ?? diff.coverageChanges?.length ?? 0,
    newConflicts: diff.newConflicts?.length || 0,
    resolved: diff.resolvedConflicts?.length || 0,
    unsatisfied: diff.unsatisfied?.length || 0,
  };
  const actionable = scenario?.status === 'simulated';
  const coverageDelta = (Number(impact.coveragePctAfter) || 0) - (Number(impact.coveragePctBefore) || 0);

  return (
    <div className="stack">
      <div className="card panel">
        <div className="row row-between" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div className="section-label">Simulation result</div>
            <h3 style={{ fontSize: 17, fontWeight: 720, letterSpacing: '-0.02em', marginTop: 2 }}>{scenario?.name}</h3>
            <p className="small muted" style={{ lineHeight: 1.6, marginTop: 4 }}>{result.change?.summary}</p>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <Badge tone={SCENARIO_TONES[scenario?.status] || 'neutral'} dot>{titleCase(scenario?.status || 'simulated')}</Badge>
            <Badge tone="neutral">Base v{result.base?.version}</Badge>
          </div>
        </div>
        <p className="small" style={{ lineHeight: 1.65, marginTop: 10 }}>{result.summary}</p>
        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {actionable ? (
            <>
              <Button icon={CheckCircle2} loading={applying} onClick={onApply}>Apply as new draft</Button>
              <Button variant="secondary" icon={Trash2} loading={discarding} onClick={onDiscard}>Discard scenario</Button>
              <span className="xsmall muted" style={{ alignSelf: 'center' }}>
                Applying creates a new validated draft version. The published snapshot is never mutated.
              </span>
            </>
          ) : scenario?.status === 'applied' ? (
            <div className="info-banner success">
              <CheckCircle2 />
              <span>This scenario was applied. A new draft roster version was created; publish it from the Roster planner when you are ready.</span>
            </div>
          ) : (
            <div className="info-banner">
              <AlertTriangle />
              <span>This scenario was discarded and cannot be applied. Run a new simulation to explore another change.</span>
            </div>
          )}
        </div>
      </div>

      <div className="impact-grid">
        <div className="impact-card">
          <span className="impact-label">Coverage</span>
          <span className="impact-value">
            {pct(impact.coveragePctBefore)} <ArrowRight size={14} style={{ verticalAlign: 'middle' }} /> {pct(impact.coveragePctAfter)}
          </span>
          <span className={cx('small', coverageDelta < 0 ? 'minus' : coverageDelta > 0 ? 'plus' : 'muted')}>
            {coverageDelta === 0 ? 'No coverage change' : `${coverageDelta > 0 ? '+' : ''}${coverageDelta.toFixed(1)} pts`}
          </span>
        </div>
        <div className="impact-card">
          <span className="impact-label">Unmet shifts</span>
          <span className="impact-value">{impact.gapsBefore} <ArrowRight size={14} style={{ verticalAlign: 'middle' }} /> {impact.gapsAfter}</span>
          <span className="small muted">Required shifts without eligible cover</span>
        </div>
        <div className="impact-card">
          <span className="impact-label">Assignments</span>
          <span className="impact-value">{impact.assignmentsRemoved} <small>removed</small> Â· {impact.assignmentsAdded} <small>added</small></span>
          <span className="small muted">Across the rebuilt dates</span>
        </div>
        <div className="impact-card">
          <span className="impact-label">New critical</span>
          <span className={cx('impact-value', impact.newCritical ? 'minus' : 'plus')}>{impact.newCritical}</span>
          <span className="small muted">{impact.newWarnings} new warning(s)</span>
        </div>
        <div className="impact-card">
          <span className="impact-label">Resolved</span>
          <span className="impact-value plus">{impact.resolved}</span>
          <span className="small muted">Conflicts cleared by the change</span>
        </div>
        <div className="impact-card">
          <span className="impact-label">Affected</span>
          <span className="impact-value">{impact.affectedEmployees} <small>people</small></span>
          <span className="small muted">{impact.affectedBrands} clients · {impact.affectedProcesses} service lines</span>
        </div>
      </div>

      <Panel
        title="What changed"
        icon={GitCompareArrows}
        subtitle={`${result.change?.affectedDates?.length || 0} date(s) rebuilt for this scenario`}
        actions={
          <SegTabs
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'assignments', label: 'Assignments', count: counts.assignments },
              { id: 'status', label: 'Status', count: counts.statusChanges },
              { id: 'coverage', label: 'Coverage', count: counts.coverageChanges },
              { id: 'conflicts', label: 'Conflicts', count: counts.newConflicts + counts.resolved },
              { id: 'unsatisfied', label: 'Unmet', count: counts.unsatisfied },
            ]}
          />
        }
      >
        {tab === 'assignments' && (
          !assignmentRows.length ? (
            <p className="small muted">No working assignment was added or removed. The change is absorbed by status or coverage changes.</p>
          ) : (
            <div className="stack-sm">
              {assignmentRows.map((row, index) => (
                <div key={`${row.direction}-${row.employee}-${row.date}-${row.process}-${index}`} className="diff-line">
                  <span className="diff-date">{shortDate(row.date)}</span>
                  <span className="diff-body">
                    <span className={row.direction === 'added' ? 'plus' : 'minus'}>{row.direction === 'added' ? '+' : 'âˆ’'}</span>{' '}
                    <b>{employeeName(row.employee)}</b> â†’ {processLabel(row.process)}
                    {brandCode(row.brand) ? ` Â· ${brandCode(row.brand)}` : ''} Â· {row.workloadUnits} units
                  </span>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'status' && (
          !diff.statusChanges?.length ? (
            <p className="small muted">No employee-day status changed.</p>
          ) : (
            <div className="stack-sm">
              {diff.statusChanges.map((row, index) => (
                <div key={`${row.employee}-${row.date}-${index}`} className="diff-line">
                  <span className="diff-date">{shortDate(row.date)}</span>
                  <span className="diff-body">
                    <b>{employeeName(row.employee)}</b> Â· {ENTRY_STATUS_LABELS[row.from] || titleCase(row.from)} â†’ {ENTRY_STATUS_LABELS[row.to] || titleCase(row.to)}
                  </span>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'coverage' && (
          !diff.coverageChanges?.length ? (
            <p className="small muted">Service-line coverage is unchanged.</p>
          ) : (
            <div className="stack-sm">
              {diff.coverageChanges.map((row, index) => (
                <div key={`${row.processId}-${row.date}-${index}`} className="diff-line">
                  <span className="diff-date">{shortDate(row.date)}</span>
                  <span className="diff-body">
                    <span className="code-chip">{row.processCode}</span> {row.processName} Â·{' '}
                    {row.previousAssigned}/{row.previousRequired} â†’ <b>{row.assigned}/{row.required}</b>{' '}
                    <Badge tone={row.direction === 'improved' ? 'success' : 'danger'}>{titleCase(row.direction)}</Badge>
                  </span>
                </div>
              ))}
              {diff.coverageChangeCount > diff.coverageChanges.length && (
                <p className="field-hint">Showing the first {diff.coverageChanges.length} of {diff.coverageChangeCount} coverage changes.</p>
              )}
            </div>
          )
        )}

        {tab === 'conflicts' && (
          <>
            {!diff.newConflicts?.length && !diff.resolvedConflicts?.length ? (
              <p className="small muted">No conflict was added or resolved.</p>
            ) : (
              <div className="stack-sm">
                {(diff.newConflicts || []).map((conflict, index) => (
                  <div key={`new-${conflict.key || index}`} className={cx('conflict-item', conflict.severity)}>
                    <div className="conflict-head">
                      <Badge tone="danger">New</Badge>
                      <Badge tone={SEVERITY_TONES[conflict.severity] || 'neutral'} dot>{titleCase(conflict.severity)}</Badge>
                      {conflict.date && <Badge tone="neutral">{shortDate(conflict.date)}</Badge>}
                    </div>
                    <div className="conflict-msg">{conflict.message}</div>
                    {conflict.suggestion && <div className="conflict-detail">Suggested fix: {conflict.suggestion}</div>}
                  </div>
                ))}
                {(diff.resolvedConflicts || []).map((conflict, index) => (
                  <div key={`resolved-${conflict.key || index}`} className="conflict-item info">
                    <div className="conflict-head">
                      <Badge tone="success">Resolved</Badge>
                      {conflict.date && <Badge tone="neutral">{shortDate(conflict.date)}</Badge>}
                    </div>
                    <div className="conflict-msg">{conflict.message}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'unsatisfied' && (
          !diff.unsatisfied?.length ? (
            <div className="info-banner success">
              <CheckCircle2 />
              <span>Every required shift in the rebuilt dates is satisfied by an eligible employee.</span>
            </div>
          ) : (
            <div className="stack-sm">
              {diff.unsatisfied.map((row, index) => (
                <div key={`${row.processId}-${row.date}-${index}`} className="diff-line">
                  <span className="diff-date">{shortDate(row.date)}</span>
                  <span className="diff-body">
                    <span className="code-chip">{row.processCode}</span> {row.processName} Â· {row.assigned}/{row.required} filled Â·{' '}
                    <b className="minus">{row.missing} missing</b>
                    {row.blockers?.length ? ` Â· ${row.blockers.slice(0, 3).map((blocker) => `${blocker.name} (${blocker.reason})`).join('; ')}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )
        )}
      </Panel>

      <Panel title="Recommendations" icon={Sparkles} subtitle="Deterministic suggestions derived from the simulated conflicts and available capacity">
        <div className="stack-sm">
          {result.recommendations?.map((recommendation, index) => (
            <div key={`${recommendation.type}-${index}`} className="reco-card">
              <div className="reco-title">
                {recommendation.type === 'none' ? <CheckCircle2 /> : recommendation.type === 'allocate' ? <Users /> : recommendation.type === 'reassign' ? <RotateCcw /> : <TrendingDown />}
                {recommendation.title}
                {recommendation.date && <Badge tone="neutral">{shortDate(recommendation.date)}</Badge>}
              </div>
              <div className="reco-msg">{recommendation.message}</div>
              {recommendation.candidates?.length > 0 && (
                <div className="chip-list">
                  {recommendation.candidates.map((candidate) => (
                    <span key={candidate.empId || candidate.name} className="meta-chip">
                      {candidate.name}{candidate.empId ? ` Â· ${candidate.empId}` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Panel>

      <div className="two-col">
        <Panel title="Affected people" icon={Users}>
          {!result.affected?.employees?.length ? (
            <p className="small muted">No employee is affected.</p>
          ) : (
            <div className="chip-list">
              {result.affected.employees.map((employee) => (
                <span key={employee.id} className="meta-chip" title={employee.pod}>{employee.name} Â· {employee.empId}</span>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Affected clients & service lines" icon={Layers}>
          <div className="stack-sm">
            <div className="chip-list">
              {(result.affected?.brands || []).map((brand) => (
                <span key={brand.id} className="code-chip" title={brand.name}>{brand.code}</span>
              ))}
              {!result.affected?.brands?.length && <span className="small muted">No brand affected.</span>}
            </div>
            <div className="chip-list">
              {(result.affected?.processes || []).map((process) => (
                <span key={process.id} className="meta-chip">{process.label}</span>
              ))}
              {!result.affected?.processes?.length && <span className="small muted">No service line affected.</span>}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export default function SimulatorPage() {
  const { month, toast } = useUi();
  const [rosterId, setRosterId] = useState('');
  const [changeType, setChangeType] = useState('leave_request');
  const [params, setParams] = useState(() => initialParams('leave_request', month));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [running, setRunning] = useState(false);
  const [payload, setPayload] = useState(null);
  const [loadingScenario, setLoadingScenario] = useState('');
  const [applying, setApplying] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const rostersFetch = useFetch(() => api.get('/rosters', { month }), [month]);
  const scenariosFetch = useFetch(() => api.get('/simulations'), []);
  const employeesFetch = useFetch(() => api.get('/employees'), []);
  const podsFetch = useFetch(() => api.get('/pods'), []);
  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const processesFetch = useFetch(() => api.get('/processes'), []);
  const allocationsFetch = useFetch(() => api.get('/allocations', { status: 'all' }), []);

  const rosters = useMemo(() => (rostersFetch.data?.rosters || []).filter((roster) => roster.status !== 'archived'), [rostersFetch.data]);
  const employees = useMemo(() => (employeesFetch.data?.employees || []).filter((employee) => employee.status === 'active'), [employeesFetch.data]);
  const pods = podsFetch.data?.pods || [];
  const brands = (brandsFetch.data?.brands || []).filter((brand) => brand.status === 'active');
  const processes = (processesFetch.data?.processes || []).filter((process) => process.status === 'active');
  const allocations = allocationsFetch.data?.allocations || [];
  const rosterIds = useMemo(() => new Set(rosters.map((roster) => String(roster._id))), [rosters]);
  const scenarios = useMemo(
    () => (scenariosFetch.data?.scenarios || []).filter((scenario) => rosterIds.has(String(scenario.baseRoster))),
    [scenariosFetch.data, rosterIds]
  );

  useEffect(() => {
    if (rosters.length && !rosters.some((roster) => String(roster._id) === rosterId)) {
      const preferred = rosters.find((roster) => roster.status === 'published') || rosters[0];
      setRosterId(String(preferred._id));
    }
  }, [rosters, rosterId]);

  useEffect(() => {
    setParams(initialParams(changeType, month));
  }, [changeType, month]);

  const selectedRoster = rosters.find((roster) => String(roster._id) === rosterId);

  const runSimulation = async () => {
    if (!rosterId) {
      toast.error('Choose a base roster to simulate against.');
      return;
    }
    const cleanParams = { ...params };
    if (changeType === 'leave_request' || changeType === 'employee_unavailable') {
      if (!cleanParams.employeeId || !cleanParams.startDate || !cleanParams.endDate) {
        toast.error('Choose an employee and both dates.');
        return;
      }
    }
    if (changeType === 'weekly_off_change' && (!cleanParams.employeeId || !cleanParams.weeklyOffDays?.length)) {
      toast.error('Choose an employee and at least one weekly off day.');
      return;
    }
    if (changeType === 'transfer' && (!cleanParams.employeeId || !cleanParams.podId)) {
      toast.error('Choose an employee and a target pod.');
      return;
    }
    if (changeType === 'allocation_change') {
      if (!cleanParams.employeeId) return toast.error('Choose an employee.');
      if (cleanParams.action === 'remove' && !cleanParams.allocationId) return toast.error('Choose the allocation to remove.');
      if (cleanParams.action === 'add' && !cleanParams.processId) return toast.error('Choose the process to allocate.');
    }
    if (changeType === 'brand_calendar_change' && (!cleanParams.brandId || !cleanParams.operatingDays?.length)) {
      toast.error('Choose a brand and at least one operating day.');
      return;
    }
    if (changeType === 'min_coverage_change' && !cleanParams.processId) {
      toast.error('Choose a process.');
      return;
    }
    if (changeType === 'capacity_change' && !cleanParams.employeeId) {
      toast.error('Choose an employee.');
      return;
    }
    for (const key of ['workloadUnits', 'minStaffing', 'maxDailyWorkload']) {
      if (cleanParams[key] !== undefined) cleanParams[key] = Number(cleanParams[key]);
    }
    setRunning(true);
    try {
      const response = await api.post('/simulations', {
        rosterId,
        change: { type: changeType, params: cleanParams },
        name: name.trim() || undefined,
        description: description.trim(),
      });
      setPayload({
        scenario: { ...response.scenario, _id: response.scenario._id || response.scenario.id },
        result: response.result,
      });
      setName('');
      setDescription('');
      scenariosFetch.reload();
      toast.success('Simulation complete. Review the impact before applying.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setRunning(false);
    }
  };

  const loadScenario = async (scenario) => {
    setLoadingScenario(String(scenario._id));
    try {
      const data = await api.get(`/simulations/${scenario._id}`);
      setPayload({ scenario: data.scenario, result: data.scenario.result });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingScenario('');
    }
  };

  const applyScenario = async () => {
    if (!payload?.scenario) return;
    setApplying(true);
    try {
      const response = await api.post(`/simulations/${payload.scenario._id}/apply`);
      toast.success(
        `Simulation applied. Roster ${monthLabel(response.roster.month)} is now ${response.roster.status} v${response.roster.version} with ${pct(response.coverage?.pct)} coverage.`
      );
      setPayload((current) => (current ? { ...current, scenario: { ...current.scenario, status: 'applied' } } : current));
      scenariosFetch.reload();
      rostersFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setApplying(false);
    }
  };

  const discardScenario = async () => {
    if (!payload?.scenario) return;
    setDiscarding(true);
    try {
      await api.post(`/simulations/${payload.scenario._id}/discard`);
      toast.success('Scenario discarded. No roster was changed.');
      setPayload(null);
      scenariosFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setDiscarding(false);
    }
  };

  const loading = (rostersFetch.loading && !rostersFetch.data) || (employeesFetch.loading && !employeesFetch.data);
  const error = rostersFetch.error || employeesFetch.error || brandsFetch.error || processesFetch.error || podsFetch.error || allocationsFetch.error;

  if (loading) {
    return (
      <div className="stack">
        <div className="page-head"><div><h1 className="page-title">What-if lab</h1></div></div>
        <div className="card"><Loading label="Loading simulation workspaceâ€¦" /></div>
      </div>
    );
  }
  if (error && !rostersFetch.data) {
    return <div className="card"><ErrorState message={error} onRetry={() => { rostersFetch.reload(); employeesFetch.reload(); }} /></div>;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">What-if lab</h1>
          <p className="page-desc">
            Ask â€œwhat ifâ€¦â€ without touching a real roster. Each simulation rebuilds only the affected dates, pins still-valid assignments and reports coverage, conflicts and explainable recommendations. Applying a scenario creates a new validated draft.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="purple" dot>Manager only</Badge>
          <Badge tone="neutral">{monthLabel(month)}</Badge>
        </div>
      </div>

      {!rosters.length ? (
        <Panel title={`No roster for ${monthLabel(month)}`} icon={FlaskConical}>
          <EmptyState
            icon={FlaskConical}
            title="Generate a roster first"
            message="The simulator needs a base roster to compare against. Generate one in the Roster planner for this month, then return here."
          />
        </Panel>
      ) : (
        <div className="sim-layout">
          <div className="stack">
            <Panel title="Scenario setup" icon={FlaskConical} subtitle="Choose a base roster and one proposed change.">
              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                <Field label="Base roster" required hint={selectedRoster ? `${titleCase(selectedRoster.status)} v${selectedRoster.version} Â· ${pct(selectedRoster.summary?.coveragePct)} coverage` : undefined}>
                  <Select value={rosterId} onChange={(event) => setRosterId(event.target.value)}>
                    {rosters.map((roster) => (
                      <option key={roster._id} value={String(roster._id)}>
                        {titleCase(roster.status)} v{roster.version} Â· {pct(roster.summary?.coveragePct)} Â· {roster.summary?.assignments ?? 0} assignments
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Change type" required hint={SIM_CHANGE_TYPES.find((type) => type.value === changeType)?.hint}>
                  <Select value={changeType} onChange={(event) => setChangeType(event.target.value)}>
                    {SIM_CHANGE_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </Select>
                </Field>
                <ChangeParams
                  type={changeType}
                  params={params}
                  setParams={setParams}
                  employees={employees}
                  pods={pods}
                  brands={brands}
                  processes={processes}
                  allocations={allocations}
                />
                <Field label="Scenario name" hint="Optional. Defaults to the change type and month.">
                  <Input value={name} onChange={(event) => setName(event.target.value)} placeholder={`e.g. ${CHANGE_LABELS[changeType]} Â· ${monthLabel(month)}`} maxLength={120} />
                </Field>
                <Field label="Description">
                  <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Why are you testing this change?" rows={2} />
                </Field>
                <Button icon={Play} loading={running} onClick={runSimulation} style={{ width: '100%' }}>Run simulation</Button>
              </div>
            </Panel>

            <Panel title="Saved scenarios" icon={Layers} subtitle="For the selected month">
              {scenariosFetch.loading && !scenariosFetch.data ? (
                <Loading label="Loading scenariosâ€¦" />
              ) : !scenarios.length ? (
                <p className="small muted">No saved scenarios for this month yet. Run one to compare a proposed change.</p>
              ) : (
                <div className="scenario-list">
                  {scenarios.map((scenario) => (
                    <button
                      key={scenario._id}
                      type="button"
                      className={cx('scenario-item', String(payload?.scenario?._id) === String(scenario._id) && 'active')}
                      onClick={() => loadScenario(scenario)}
                      disabled={loadingScenario === String(scenario._id)}
                    >
                      <span className="scenario-item-title">{scenario.name}</span>
                      <span className="scenario-item-meta">
                        <Badge tone={SCENARIO_TONES[scenario.status] || 'neutral'} dot>{titleCase(scenario.status)}</Badge>
                        <span>{timestamp(scenario.createdAt)}</span>
                      </span>
                      {scenario.result?.impact && (
                        <span className="scenario-item-meta">
                          <span>{scenario.result.impact.assignmentsRemoved} removed Â· {scenario.result.impact.assignmentsAdded} added</span>
                          {scenario.result.impact.newCritical > 0 && <Badge tone="danger">{scenario.result.impact.newCritical} new critical</Badge>}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div>
            {loadingScenario ? (
              <div className="card"><Loading label="Loading scenario resultâ€¦" /></div>
            ) : payload?.result ? (
              <ResultView
                payload={payload}
                employees={employeesFetch.data?.employees || []}
                brands={brandsFetch.data?.brands || []}
                processes={processesFetch.data?.processes || []}
                applying={applying}
                discarding={discarding}
                onApply={applyScenario}
                onDiscard={discardScenario}
              />
            ) : (
              <Panel title="No scenario selected" icon={GitCompareArrows}>
                <EmptyState
                  icon={FlaskConical}
                  title="Build a what-if scenario"
                  message="Pick a base roster and a change on the left, then run the simulation. Results show assignment diffs, coverage movement, new and resolved conflicts, and concrete recommendations."
                />
              </Panel>
            )}
          </div>
        </div>
      )}
    </>
  );
}
