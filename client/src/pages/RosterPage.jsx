import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Filter,
  Info,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  Play,
  RefreshCw,
  Rocket,
  Search,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { api, downloadExport } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  CONFLICT_TYPE_LABELS,
  ENTRY_STATUS_LABELS,
  ENTRY_STATUS_TONES,
  ROSTER_STATUS_TONES,
  SEVERITY_TONES,
  SUGGESTION_TYPES,
  cx,
  dayLabel,
  dayNumber,
  longDate,
  monthDatesList,
  monthLabel,
  pct,
  timestamp,
  titleCase,
} from '../utils/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  Panel,
  ProgressBar,
  SegTabs,
  Select,
  Tabs,
  Textarea,
} from '../components/ui';

const EDITABLE_NON_WORKING = [
  { value: 'weekly_off', label: 'Weekly off' },
  { value: 'unassigned', label: 'Unassigned' },
];

function sortByEmpId(a, b) {
  return String(a.empId || '').localeCompare(String(b.empId || ''), undefined, { numeric: true });
}

function describeEntry(entry) {
  if (entry.status === 'working') return `${entry.process?.code || 'Service line'} Â· ${entry.process?.name || ''}`;
  return ENTRY_STATUS_LABELS[entry.status] || titleCase(entry.status);
}

function StaffRosterPage() {
  const { isManager, user } = useAuth();
  const { month, toast } = useUi();

  const rostersFetch = useFetch(() => api.get('/rosters', { month }), [month]);
  const employeesFetch = useFetch(() => api.get('/employees'), []);
  const processesFetch = useFetch(() => api.get('/processes'), []);

  const rosters = useMemo(
    () => [...(rostersFetch.data?.rosters || [])].sort((a, b) => b.version - a.version),
    [rostersFetch.data]
  );

  const [selectedId, setSelectedId] = useState('');
  const [view, setView] = useState('calendar');
  const [issueTab, setIssueTab] = useState('conflicts');
  const [filters, setFilters] = useState({ pod: '', brand: '', process: '', status: 'all', q: '' });
  const [busy, setBusy] = useState('');
  const [target, setTarget] = useState(null); // { employeeId, date, entryId? }
  const [suggestionOpen, setSuggestionOpen] = useState(false);

  // Pick a sensible default roster whenever the month's roster list changes.
  useEffect(() => {
    if (!rosters.length) {
      setSelectedId('');
      return;
    }
    setSelectedId((current) => {
      if (current && rosters.some((roster) => roster._id === current)) return current;
      return (rosters.find((roster) => roster.status === 'published') || rosters[0])._id;
    });
  }, [rosters]);

  const detailFetch = useFetch(
    () => (selectedId ? api.get(`/rosters/${selectedId}`) : Promise.resolve(null)),
    [selectedId]
  );
  const detail = detailFetch.data;
  const roster = detail?.roster;
  const entries = useMemo(() => detail?.entries || [], [detail]);
  const conflicts = useMemo(() => detail?.conflicts || [], [detail]);
  const suggestions = useMemo(() => detail?.suggestions || [], [detail]);
  const canEdit = Boolean(isManager && roster && !['published', 'archived'].includes(roster.status) && !['archived'].includes(roster.status));
  const readOnly = !canEdit;
  const isPublished = roster?.status === 'published';

  const coverageFetch = useFetch(
    () => (view === 'process' && roster ? api.get('/coverage', { rosterId: roster._id }) : Promise.resolve(null)),
    [view, roster?._id]
  );

  const employees = useMemo(() => employeesFetch.data?.employees || [], [employeesFetch.data]);
  const processes = useMemo(() => processesFetch.data?.processes || [], [processesFetch.data]);
  const dates = useMemo(() => (month ? monthDatesList(month) : []), [month]);

  const employeeDirectory = useMemo(() => {
    const map = new Map();
    for (const employee of employees) map.set(String(employee._id), employee);
    for (const entry of entries) {
      if (entry.employee && !map.has(String(entry.employee._id))) map.set(String(entry.employee._id), entry.employee);
    }
    return map;
  }, [employees, entries]);

  const rosterEmployees = useMemo(() => {
    const map = new Map();
    for (const entry of entries) {
      const employee = entry.employee;
      if (!employee || typeof employee !== 'object') continue;
      const id = String(employee._id);
      const master = employees.find((item) => String(item._id) === id);
      if (!map.has(id)) {
        map.set(id, {
          ...employee,
          podId: String(master?.pod?._id || employee.pod || ''),
          podName: master?.pod?.name || '',
          podCode: master?.pod?.code || '',
        });
      }
    }
    return [...map.values()].sort(sortByEmpId);
  }, [entries, employees]);

  const podOptions = useMemo(() => {
    const map = new Map();
    for (const employee of rosterEmployees) {
      if (employee.podId) map.set(employee.podId, { id: employee.podId, name: employee.podName || 'Pod', code: employee.podCode });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rosterEmployees]);

  const brandOptions = useMemo(() => {
    const map = new Map();
    for (const entry of entries) {
      if (entry.brand?._id) map.set(String(entry.brand._id), entry.brand);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [entries]);

  const processOptions = useMemo(() => {
    const map = new Map();
    for (const entry of entries) {
      if (entry.process?._id) map.set(String(entry.process._id), entry.process);
    }
    return [...map.values()].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  }, [entries]);

  const selectedProcess = filters.process;
  const selectedBrand = filters.brand;
  const activeEntryFilter = Boolean(filters.brand || filters.process || filters.status !== 'all');

  const filteredEntries = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return entries.filter((entry) => {
      const emp = entry.employee;
      if (!emp || typeof emp !== 'object') return false;
      const master = employeeDirectory.get(String(emp._id));
      const podId = String(master?.pod?._id || master?.pod || emp.pod || '');
      if (filters.pod && podId !== filters.pod) return false;
      if (selectedBrand && String(entry.brand?._id || '') !== selectedBrand) return false;
      if (selectedProcess && String(entry.process?._id || '') !== selectedProcess) return false;
      if (filters.status !== 'all' && entry.status !== filters.status) return false;
      if (needle) {
        const haystack = `${emp.name || ''} ${emp.empId || ''} ${emp.designation || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [entries, employeeDirectory, filters, selectedBrand, selectedProcess]);

  const filteredEmployeeIds = useMemo(() => {
    const ids = new Set();
    for (const entry of filteredEntries) if (entry.employee?._id) ids.add(String(entry.employee._id));
    return ids;
  }, [filteredEntries]);

  const visibleEmployees = useMemo(() => {
    return rosterEmployees.filter((employee) => {
      if (filters.pod && employee.podId !== filters.pod) return false;
      const needle = filters.q.trim().toLowerCase();
      if (needle) {
        const haystack = `${employee.name || ''} ${employee.empId || ''} ${employee.designation || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (activeEntryFilter && !filteredEmployeeIds.has(String(employee._id))) return false;
      return true;
    });
  }, [rosterEmployees, filters.pod, filters.q, activeEntryFilter, filteredEmployeeIds]);

  const entriesByEmployee = useMemo(() => {
    const map = new Map();
    for (const entry of filteredEntries) {
      const empId = String(entry.employee?._id || '');
      if (!map.has(empId)) map.set(empId, new Map());
      const dayMap = map.get(empId);
      if (!dayMap.has(entry.date)) dayMap.set(entry.date, { working: [], other: [] });
      const cell = dayMap.get(entry.date);
      if (entry.status === 'working') cell.working.push(entry);
      else cell.other.push(entry);
    }
    return map;
  }, [filteredEntries]);

  const openConflictKeys = useMemo(() => {
    const set = new Set();
    for (const conflict of conflicts) {
      if (conflict.status === 'acknowledged') continue;
      const empId = String(conflict.employee?._id || conflict.employee || '');
      if (conflict.date && empId) set.add(`${empId}|${conflict.date}`);
    }
    return set;
  }, [conflicts]);

  const groupedByPod = useMemo(() => {
    const groups = new Map();
    for (const employee of visibleEmployees) {
      const key = employee.podId || 'none';
      if (!groups.has(key)) groups.set(key, { key, name: employee.podName || 'No pod', code: employee.podCode || '', employees: [] });
      groups.get(key).employees.push(employee);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [visibleEmployees]);

  const employeeDayMap = (employeeId, date) => entriesByEmployee.get(String(employeeId))?.get(date) || { working: [], other: [] };

  const conflictCount = useMemo(
    () => ({
      critical: conflicts.filter((item) => item.severity === 'critical' && item.status !== 'acknowledged').length,
      warning: conflicts.filter((item) => item.severity === 'warning' && item.status !== 'acknowledged').length,
      info: conflicts.filter((item) => item.severity === 'info').length,
      acknowledged: conflicts.filter((item) => item.status === 'acknowledged').length,
    }),
    [conflicts]
  );

  const refreshAll = useCallback(() => {
    rostersFetch.reload();
    detailFetch.reload();
  }, [rostersFetch, detailFetch]);

  // ---------------------------------------------------------------- Actions

  const runGenerate = async () => {
    setBusy('generate');
    try {
      const result = await api.post('/rosters/generate', { month });
      toast.success(
        `Generated ${monthLabel(month)} v${result.roster.version} Â· ${result.roster.summary.coveragePct}% coverage${result.roster.summary.unsatisfied ? `, ${result.roster.summary.unsatisfied} unsatisfied slot(s)` : ''}.`
      );
      await rostersFetch.reload();
      setSelectedId(result.roster._id);
      setView('calendar');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy('');
    }
  };

  const runValidate = async () => {
    if (!roster) return;
    setBusy('validate');
    try {
      const result = await api.post(`/rosters/${roster._id}/validate`);
      toast.success(`Validated: ${result.roster.summary.critical} critical, ${result.roster.summary.warnings} warning(s), ${result.coverage.pct}% coverage.`);
      refreshAll();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy('');
    }
  };

  const runPublish = async () => {
    if (!roster) return;
    setBusy('publish');
    try {
      const result = await api.post(`/rosters/${roster._id}/publish`);
      toast.success(result.alreadyPublished ? 'Roster was already published.' : `Published ${monthLabel(roster.month)} v${result.roster.version}. It is now an immutable snapshot.`);
      refreshAll();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy('');
    }
  };

  const runExport = async () => {
    setBusy('export');
    try {
      await downloadExport('roster', { month }, `rostify-roster-${month}.csv`);
      toast.success(`Exported the ${monthLabel(month)} roster to CSV.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy('');
    }
  };

  const acknowledgeConflict = async (conflict, status) => {
    try {
      await api.patch(`/conflicts/${conflict._id}`, { status });
      toast.success(status === 'acknowledged' ? 'Conflict acknowledged.' : 'Conflict reopened.');
      detailFetch.reload();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const reviewSuggestion = async (suggestion, status) => {
    try {
      await api.patch(`/suggestions/${suggestion._id}`, { status, reviewNote: status === 'accepted' ? 'Accepted by manager' : 'Rejected by manager' });
      toast.success(`Suggestion ${status}.`);
      detailFetch.reload();
    } catch (error) {
      toast.error(error.message);
    }
  };

  // ---------------------------------------------------------------- Render guards

  if (rostersFetch.loading && !rostersFetch.data) {
    return (
      <div className="card">
        <Loading label="Loading rostersâ€¦" />
      </div>
    );
  }
  if (rostersFetch.error && !rostersFetch.data) {
    return (
      <div className="card">
        <ErrorState message={rostersFetch.error} onRetry={rostersFetch.reload} />
      </div>
    );
  }

  const noRoster = !rosters.length;
  const summary = roster?.summary || null;
  const engineNotes = roster?.engineNotes || [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            Roster board
            {roster && <Badge tone={ROSTER_STATUS_TONES[roster.status] || 'neutral'} dot>{titleCase(roster.status)}</Badge>}
            {roster && <Badge tone="neutral">v{roster.version}</Badge>}
          </h1>
          <p className="page-desc">
            {monthLabel(month)} roster built from brand calendars, process staffing rules, allocations, approved leave and availability.
            {isPublished && ' This version is published and immutable â€” regenerate to start a new draft.'}
          </p>
        </div>
        <div className="page-actions">
          {isManager && (
            <Button variant="primary" icon={noRoster ? Play : RefreshCw} loading={busy === 'generate'} disabled={Boolean(busy)} onClick={runGenerate}>
              {noRoster ? 'Generate roster' : isPublished ? 'Generate new draft' : 'Regenerate draft'}
            </Button>
          )}
          {roster && (
            <Button variant="secondary" icon={Download} loading={busy === 'export'} disabled={Boolean(busy)} onClick={runExport}>
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {roster && (
        <div className="card panel">
          <div className="roster-toolbar">
            <Field label="Roster version" className="narrow" style={{ minWidth: 190 }}>
              <Select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} aria-label="Roster version">
                {rosters.map((item) => (
                  <option key={item._id} value={item._id}>
                    v{item.version} Â· {titleCase(item.status)} Â· {item.summary?.coveragePct ?? 0}% coverage
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grow" />
            {isManager && !isPublished && (
              <>
                <Button variant="secondary" size="sm" icon={ClipboardCheck} loading={busy === 'validate'} disabled={Boolean(busy)} onClick={runValidate}>
                  Validate
                </Button>
                <Button variant="success" size="sm" icon={Rocket} loading={busy === 'publish'} disabled={Boolean(busy)} onClick={runPublish}>
                  Publish roster
                </Button>
              </>
            )}
            {!isManager && (
              <Badge tone="info" className="badge-lg">
                Read-only for pod leads Â· raise suggestions from the Issues tab
              </Badge>
            )}
          </div>
          <div className="summary-banner">
            <div className="mini-stat">
              <b>{summary?.coveragePct ?? 0}%</b>
              <span>Coverage</span>
            </div>
            <div className="mini-stat">
              <b>{summary?.filledShifts ?? 0}/{summary?.requiredShifts ?? 0}</b>
              <span>Shifts covered</span>
            </div>
            <div className="mini-stat">
              <b className={summary?.critical ? 'text-danger' : ''}>{summary?.critical ?? 0}</b>
              <span>Critical conflicts</span>
            </div>
            <div className="mini-stat">
              <b className={summary?.warnings ? 'text-warning' : ''}>{summary?.warnings ?? 0}</b>
              <span>Warnings</span>
            </div>
            <div className="mini-stat">
              <b>{summary?.assignments ?? 0}</b>
              <span>Working assignments</span>
            </div>
            <div className="mini-stat">
              <b>{summary?.unsatisfied ?? 0}</b>
              <span>Unsatisfied slots</span>
            </div>
          </div>
          <div className="row small muted" style={{ gap: '6px 18px' }}>
            <span>Generated {timestamp(roster.generatedAt)}</span>
            {roster.publishedAt && <span>Published {timestamp(roster.publishedAt)}</span>}
            <span>{summary?.employees ?? 0} employees in scope</span>
          </div>
        </div>
      )}

      {noRoster && (
        <Panel title={`No roster for ${monthLabel(month)}`} icon={CalendarDays}>
          <EmptyState
            icon={CalendarDays}
            title="Nothing has been scheduled for this month yet"
            message={
              isManager
                ? 'Generate a roster from the current employees, allocations, calendars and leave. The engine will solve every required shift deterministically.'
                : 'A manager has not generated a roster for this month yet. You can still review employees and raise leave requests.'
            }
            action={
              isManager ? (
                <Button icon={Play} loading={busy === 'generate'} onClick={runGenerate}>
                  Generate {monthLabel(month)} roster
                </Button>
              ) : null
            }
          />
        </Panel>
      )}

      {roster && (
        <>
          <div className="card panel" style={{ gap: 12 }}>
            <div className="row row-between">
              <SegTabs
                active={view}
                onChange={setView}
                tabs={[
                  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
                  { id: 'employee', label: 'By employee', icon: Users },
                  { id: 'process', label: 'By process', icon: ListChecks },
                  { id: 'day', label: 'By day', icon: FileText },
                  { id: 'issues', label: 'Issues & suggestions', icon: AlertTriangle, count: conflictCount.critical + conflictCount.warning + suggestions.filter((item) => item.status === 'pending').length },
                ]}
              />
              <div className="row small muted">
                <Filter size={13} />
                {visibleEmployees.length} of {rosterEmployees.length} employees
              </div>
            </div>

            {view !== 'issues' && (
              <div className="filter-bar">
                <Field label="Search people" className="grow">
                  <div className="search-input">
                    <Search />
                    <Input placeholder="Name, EMP ID or designation" value={filters.q} onChange={(event) => setFilters((f) => ({ ...f, q: event.target.value }))} />
                  </div>
                </Field>
                <Field label="Pod">
                  <Select value={filters.pod} onChange={(event) => setFilters((f) => ({ ...f, pod: event.target.value }))}>
                    <option value="">All pods</option>
                    {podOptions.map((pod) => (
                      <option key={pod.id} value={pod.id}>
                        {pod.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Brand">
                  <Select value={filters.brand} onChange={(event) => setFilters((f) => ({ ...f, brand: event.target.value, process: '' }))}>
                    <option value="">All brands</option>
                    {brandOptions.map((brand) => (
                      <option key={brand._id} value={String(brand._id)}>
                        {brand.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Service line">
                  <Select value={filters.process} onChange={(event) => setFilters((f) => ({ ...f, process: event.target.value }))}>
                    <option value="">All service lines</option>
                    {processOptions
                      .filter((process) => !selectedBrand || String(process.brand) === selectedBrand)
                      .map((process) => (
                        <option key={process._id} value={String(process._id)}>
                          {process.code} Â· {process.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="Status">
                  <Select value={filters.status} onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value }))}>
                    <option value="all">All statuses</option>
                    {Object.entries(ENTRY_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                {(filters.pod || filters.brand || filters.process || filters.status !== 'all' || filters.q) && (
                  <Button variant="ghost" size="sm" onClick={() => setFilters({ pod: '', brand: '', process: '', status: 'all', q: '' })}>
                    Clear
                  </Button>
                )}
              </div>
            )}
          </div>

          {detailFetch.loading && !detail && (
            <div className="card">
              <Loading label="Loading roster detailâ€¦" />
            </div>
          )}
          {detailFetch.error && !detail && <div className="card"><ErrorState message={detailFetch.error} onRetry={detailFetch.reload} /></div>}

          {detail && view === 'calendar' && (
            <Panel
              title="Monthly calendar"
              icon={CalendarDays}
              subtitle={
                canEdit
                  ? 'Click any employee-day cell to edit assignments or statuses. Changes revalidate the roster immediately.'
                  : 'Read-only view. Click any cell to inspect that employee-day.'
              }
              flush
              actions={
                <div className="roster-grid-legend">
                  <span className="legend-box"><span className="legend-swatch" style={{ background: 'rgba(124,140,255,.22)', color: '#d6dbff' }}>CS</span> Working assignment</span>
                  <span className="legend-box"><span className="legend-swatch" style={{ background: 'rgba(147,160,200,.12)', color: '#93a0c8' }}>WO</span> Weekly off</span>
                  <span className="legend-box"><span className="legend-swatch" style={{ background: 'rgba(255,107,129,.2)', color: '#ff9fad' }}>LV</span> Leave</span>
                  <span className="legend-box"><span className="legend-swatch" style={{ background: 'rgba(185,140,255,.2)', color: '#d1b5ff' }}>HL</span> Holiday</span>
                  <span className="legend-box"><span className="legend-swatch" style={{ background: 'rgba(246,183,86,.18)', color: '#f8cd7d' }}>UN</span> Unassigned</span>
                </div>
              }
            >
              {!visibleEmployees.length ? (
                <EmptyState icon={Users} title="No employees match these filters" message="Adjust the pod, brand, process, status or search filter to see roster cells." />
              ) : (
                <div className="roster-grid-wrap">
                  <table className="roster-grid">
                    <thead>
                      <tr>
                        <th className="emp-col">Employee</th>
                        {dates.map((date) => (
                          <th key={date} className={cx(['0', '6'].includes(String(new Date(`${date}T00:00:00Z`).getUTCDay())) && 'weekend')}>
                            <span className="dow">{dayLabel(date)}</span>
                            {dayNumber(date)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groupedByPod.map((group) => (
                        <FragmentGroup key={group.key} group={group} dates={dates} entriesByEmployee={entriesByEmployee} openConflictKeys={openConflictKeys} canEdit={canEdit} onOpen={setTarget} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {detail && view === 'employee' && (
            <Panel title="Roster by employee" icon={Users} subtitle="Monthly totals with a clickable day strip for each person" flush>
              {!visibleEmployees.length ? (
                <EmptyState icon={Users} title="No employees match these filters" message="Try clearing one of the filters." />
              ) : (
                <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="table emp-summary-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Pod</th>
                        <th className="num">Working days</th>
                        <th className="num">Assignments</th>
                        <th className="num">Weekly offs</th>
                        <th className="num">Leave</th>
                        <th className="num">Holiday</th>
                        <th>Day strip</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleEmployees.map((employee) => {
                        const dayMap = entriesByEmployee.get(String(employee._id)) || new Map();
                        const stats = { working: 0, assignments: 0, weekly_off: 0, leave: 0, holiday: 0, unassigned: 0 };
                        for (const date of dates) {
                          const cell = dayMap.get(date);
                          if (!cell) continue;
                          if (cell.working.length) {
                            stats.working += 1;
                            stats.assignments += cell.working.length;
                          }
                          for (const item of cell.other) stats[item.status] = (stats[item.status] || 0) + 1;
                        }
                        return (
                          <tr key={employee._id}>
                            <td>
                              <div className="cell-main">{employee.name}</div>
                              <div className="cell-sub">
                                {employee.empId} Â· {employee.designation || 'â€”'}
                              </div>
                            </td>
                            <td className="small muted nowrap">{employee.podName || 'â€”'}</td>
                            <td className="num">{stats.working}</td>
                            <td className="num">{stats.assignments}</td>
                            <td className="num">{stats.weekly_off}</td>
                            <td className="num">{stats.leave}</td>
                            <td className="num">{stats.holiday}</td>
                            <td>
                              <div className="day-strip">
                                {dates.map((date) => {
                                  const cell = dayMap.get(date);
                                  let cls = '';
                                  let label = dayNumber(date);
                                  if (cell?.working.length) {
                                    cls = cell.working.length > 1 ? 'working multi' : 'working';
                                    label = cell.working.length > 1 ? `${dayNumber(date)}Â·${cell.working.length}` : dayNumber(date);
                                  } else if (cell?.other.length) {
                                    cls = cell.other[0].status;
                                  }
                                  const conflict = openConflictKeys.has(`${employee._id}|${date}`);
                                  return (
                                    <button
                                      key={date}
                                      type="button"
                                      className={cx('day-pill', cls, conflict && 'has-conflict', readOnly && 'ro')}
                                      title={`${date}${cell?.working.length ? ` Â· ${cell.working.map((item) => item.process?.code || 'Working').join(', ')}` : cell?.other.length ? ` Â· ${ENTRY_STATUS_LABELS[cell.other[0].status]}` : ' Â· Not scheduled'}`}
                                      onClick={() => setTarget({ employeeId: String(employee._id), date })}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {detail && view === 'process' && (
            <ProcessView
              coverageFetch={coverageFetch}
              entries={filteredEntries}
              dates={dates}
              readOnly={readOnly}
              onOpenDay={(employeeId, date) => setTarget({ employeeId, date })}
            />
          )}

          {detail && view === 'day' && <DayView detail={detail} dates={dates} filteredEntries={filteredEntries} visibleEmployees={visibleEmployees} readOnly={readOnly} onOpenDay={(employeeId, date) => setTarget({ employeeId, date })} />}

          {detail && view === 'issues' && (
            <IssuesView
              roster={roster}
              conflicts={conflicts}
              conflictCount={conflictCount}
              suggestions={suggestions}
              engineNotes={engineNotes}
              issueTab={issueTab}
              setIssueTab={setIssueTab}
              isManager={isManager}
              onAcknowledge={acknowledgeConflict}
              onReview={reviewSuggestion}
              onNewSuggestion={() => setSuggestionOpen(true)}
              employees={visibleEmployees.length ? visibleEmployees : rosterEmployees}
              dates={dates}
            />
          )}
        </>
      )}

      {target && roster && (
        <DayEditorModal
          roster={roster}
          target={target}
          detail={detail}
          canEdit={canEdit}
          conflicts={conflicts}
          onClose={() => setTarget(null)}
          onChanged={(message) => {
            toast.success(message);
            detailFetch.reload();
            rostersFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {roster && (
        <SuggestionModal
          open={suggestionOpen}
          roster={roster}
          employees={rosterEmployees}
          dates={dates}
          onClose={() => setSuggestionOpen(false)}
          onCreated={() => {
            setSuggestionOpen(false);
            setIssueTab('suggestions');
            toast.success('Suggestion raised for manager review.');
            detailFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}
    </>
  );
}

function FragmentGroup({ group, dates, entriesByEmployee, openConflictKeys, canEdit, onOpen }) {
  return (
    <>
      <tr className="pod-row">
        <td colSpan={dates.length + 1}>
          {group.name} {group.code ? `Â· ${group.code}` : ''} Â· {group.employees.length} employee{group.employees.length === 1 ? '' : 's'}
        </td>
      </tr>
      {group.employees.map((employee) => {
        const dayMap = entriesByEmployee.get(String(employee._id)) || new Map();
        return (
          <tr key={employee._id}>
            <td className="emp-col">
              <div className="emp-cell">
                <div className="emp-meta">
                  <strong>{employee.name}</strong>
                  <small>
                    {employee.empId} Â· {employee.designation || 'Team member'}
                  </small>
                </div>
              </div>
            </td>
            {dates.map((date) => {
              const cell = dayMap.get(date);
              const conflict = openConflictKeys.has(`${employee._id}|${date}`);
              const other = cell?.other?.[0];
              const working = cell?.working || [];
              let cls = 'cell';
              let content = null;
              let title = `${employee.name} Â· ${date} Â· Not scheduled`;
              if (working.length) {
                content = working.map((entry) => (
                  <span key={entry._id} className="mini" title={entry.process?.name || ''}>
                    {entry.process?.code || 'WK'}
                  </span>
                ));
                title = `${employee.name} Â· ${date} Â· ${working.map((entry) => `${entry.process?.code || 'Working'} (${entry.process?.name || ''})`).join(', ')}`;
              } else if (other) {
                cls += ` status ${other.status}`;
                const short = { weekly_off: 'WO', leave: 'LV', holiday: 'HL', unassigned: 'UN' }[other.status] || 'â€”';
                content = short;
                title = `${employee.name} Â· ${date} Â· ${ENTRY_STATUS_LABELS[other.status]}`;
              }
              if (conflict) cls += ' has-conflict';
              if (!canEdit) cls += ' ro';
              return (
                <td key={date} className={cls} title={title} onClick={() => onOpen({ employeeId: String(employee._id), date })}>
                  {content}
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}

function ProcessView({ coverageFetch, entries, dates, readOnly, onOpenDay }) {
  const [processId, setProcessId] = useState('');
  const [selectedDate, setSelectedDate] = useState(dates[0] || '');
  const data = coverageFetch.data;
  useEffect(() => {
    if (!data?.coverage) return;
    setProcessId((current) => (current && data.coverage.processes.some((item) => item.processId === current) ? current : data.coverage.processes[0]?.processId || ''));
  }, [data]);

  useEffect(() => {
    if (!dates.includes(selectedDate)) setSelectedDate(dates[0] || '');
  }, [dates, selectedDate]);

  if (coverageFetch.loading && !data) {
    return (
      <div className="card">
        <Loading label="Loading service line coverageâ€¦" />
      </div>
    );
  }
  if (coverageFetch.error && !data) {
    return (
      <div className="card">
        <ErrorState message={coverageFetch.error} onRetry={coverageFetch.reload} />
      </div>
    );
  }
  const processes = data?.coverage?.processes || [];
  if (!processes.length) {
    return (
      <Panel title="Roster by process" icon={ListChecks}>
        <EmptyState icon={ListChecks} title="No service line coverage data" message="There are no operating service lines for this roster scope." />
      </Panel>
    );
  }
  const selected = processes.find((item) => item.processId === processId) || processes[0];
  const dayCell = selected.days.find((day) => day.date === selectedDate);
  const assignedEntries = entries
    .filter((entry) => entry.status === 'working' && entry.date === selectedDate && String(entry.process?._id || '') === selected.processId)
    .sort((a, b) => sortByEmpId(a.employee || {}, b.employee || {}));

  return (
    <div className="stack">
      <Panel title="Service line coverage snapshot" icon={ListChecks} subtitle="Required vs genuinely covered shifts for every process in this roster">
        <div className="table-wrap">
          <table className="table table-compact">
            <thead>
              <tr>
                <th>Service line</th>
                <th>Brand</th>
                <th className="num">Required</th>
                <th className="num">Filled</th>
                <th className="num">Gaps</th>
                <th style={{ minWidth: 150 }}>Coverage</th>
              </tr>
            </thead>
            <tbody>
              {processes.map((process) => (
                <tr key={process.processId} className="clickable" onClick={() => setProcessId(process.processId)} style={process.processId === selected.processId ? { background: 'rgba(124,140,255,.08)' } : undefined}>
                  <td>
                    <div className="cell-main">{process.processName}</div>
                    <div className="cell-sub mono">{process.processCode}</div>
                  </td>
                  <td className="small muted">{process.brandName}</td>
                  <td className="num">{process.required}</td>
                  <td className="num">{process.filled}</td>
                  <td className="num">{process.gaps ? <span className="text-danger strong">{process.gaps}</span> : '0'}</td>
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
      </Panel>

      <Panel
        title={`${selected.processName} Â· day-by-day`}
        icon={CalendarDays}
        subtitle={`${selected.brandName} Â· ${selected.brandCode} Â· ${selected.filled}/${selected.required} shifts covered this month`}
        actions={
          <Select value={processId} onChange={(event) => setProcessId(event.target.value)} aria-label="Choose process" style={{ width: 240 }}>
            {processes.map((process) => (
              <option key={process.processId} value={process.processId}>
                {process.processCode} Â· {process.processName}
              </option>
            ))}
          </Select>
        }
      >
        <div className="day-tabs">
          {selected.days.map((day) => (
            <button key={day.date} type="button" className={cx('day-tab', selectedDate === day.date && 'active')} onClick={() => setSelectedDate(day.date)} title={`${day.date} Â· ${day.assigned}/${day.required} (${titleCase(day.status)})`}>
              <span>{dayLabel(day.date)} {dayNumber(day.date)}</span>
              <strong>{day.status === 'closed' ? 'â€”' : `${day.assigned}/${day.required}`}</strong>
              <span className={cx('gap-dot', day.status !== 'understaffed' && day.status !== 'none' && 'off')} />
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Badge tone={dayCell?.status === 'adequate' ? 'success' : dayCell?.status === 'understaffed' ? 'warning' : dayCell?.status === 'none' ? 'danger' : 'neutral'}>
            {longDate(selectedDate)} Â· {dayCell?.status === 'closed' ? 'Process closed' : `${dayCell?.assigned ?? 0} of ${dayCell?.required ?? 0} covered`}
          </Badge>
          {dayCell && dayCell.status !== 'closed' && dayCell.assigned < dayCell.required && (
            <span className="small text-danger">Short by {dayCell.required - dayCell.assigned} shift{dayCell.required - dayCell.assigned === 1 ? '' : 's'}</span>
          )}
        </div>
        {dayCell?.status === 'closed' ? (
          <div className="info-banner">
            <Info />
            <span>This process does not operate on {longDate(selectedDate)} per its process and brand calendar.</span>
          </div>
        ) : assignedEntries.length ? (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th>Assigned employee</th>
                  <th>Pod</th>
                  <th className="num">Workload units</th>
                  <th>Source</th>
                  <th>Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {assignedEntries.map((entry) => (
                  <tr key={entry._id}>
                    <td>
                      <div className="cell-main">{entry.employee?.name}</div>
                      <div className="cell-sub">{entry.employee?.empId} Â· {entry.employee?.designation}</div>
                    </td>
                    <td className="small muted">â€”</td>
                    <td className="num">{entry.workloadUnits}</td>
                    <td><Badge tone={entry.source === 'manual' ? 'purple' : entry.source === 'simulation' ? 'info' : 'neutral'}>{titleCase(entry.source || 'engine')}</Badge></td>
                    <td className="small muted">{entry.note || 'â€”'}</td>
                    <td>
                      <Button variant="ghost" size="sm" onClick={() => onOpenDay(String(entry.employee?._id), entry.date)}>
                        {readOnly ? 'Inspect' : 'Edit'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Users} title="Nobody is assigned on this day" message="Either the process is closed or the shift is an uncovered gap. Check the Coverage Intelligence module for the reason." />
        )}
      </Panel>
    </div>
  );
}

function DayView({ detail, dates, filteredEntries, visibleEmployees, readOnly, onOpenDay }) {
  const [selectedDate, setSelectedDate] = useState(dates[0] || '');
  useEffect(() => {
    if (!dates.includes(selectedDate)) setSelectedDate(dates[0] || '');
  }, [dates, selectedDate]);

  const coverageFetch = useFetch(
    () => (detail?.roster ? api.get('/coverage', { rosterId: detail.roster._id }) : Promise.resolve(null)),
    [detail?.roster?._id]
  );
  const coverageProcesses = coverageFetch.data?.coverage?.processes || [];
  const dayEntries = filteredEntries.filter((entry) => entry.date === selectedDate);
  const processRows = coverageProcesses
    .map((process) => ({ ...process, day: process.days.find((day) => day.date === selectedDate) }))
    .filter((process) => process.day && process.day.status !== 'closed');
  const visibleIds = new Set(visibleEmployees.map((employee) => String(employee._id)));
  const dayByEmployee = new Map();
  for (const entry of dayEntries) {
    const empId = String(entry.employee?._id || '');
    if (!visibleIds.has(empId)) continue;
    if (!dayByEmployee.has(empId)) dayByEmployee.set(empId, { employee: entry.employee, working: [], other: [] });
    if (entry.status === 'working') dayByEmployee.get(empId).working.push(entry);
    else dayByEmployee.get(empId).other.push(entry);
  }

  return (
    <div className="stack">
      <Panel title="Pick a day" icon={CalendarDays} subtitle="Daily working, weekly off, leave and holiday breakdown">
        <div className="day-tabs">
          {dates.map((date) => {
            return (
              <button key={date} type="button" className={cx('day-tab', selectedDate === date && 'active')} onClick={() => setSelectedDate(date)}>
                <span>{dayLabel(date)}</span>
                <strong>{dayNumber(date)}</strong>
              </button>
            );
          })}
        </div>
        <DaySummary date={selectedDate} entries={detail.entries || []} />
      </Panel>

      {dayEntries.length === 0 && (
        <div className="info-banner warning">
          <AlertTriangle />
          <span>The current filters hide all entries for {longDate(selectedDate)}. Clear filters to see the full day.</span>
        </div>
      )}

      <div className="two-col">
        <Panel title={`People on ${longDate(selectedDate)}`} icon={Users} subtitle="Click a row to inspect or edit that employee-day" flush>
          {dayByEmployee.size === 0 ? (
            <EmptyState icon={Users} title="No matching entries" message="Adjust the filters or pick another date." />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Assignment / status</th>
                    <th className="num">Units</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {[...dayByEmployee.values()]
                    .sort((a, b) => sortByEmpId(a.employee, b.employee))
                    .map(({ employee, working, other }) => (
                      <tr key={employee._id}>
                        <td>
                          <div className="cell-main">{employee.name}</div>
                          <div className="cell-sub">{employee.empId} Â· {employee.designation || 'â€”'}</div>
                        </td>
                        <td>
                          {working.length ? (
                            <div className="chip-list">
                              {working.map((entry) => (
                                <Badge key={entry._id} tone="accent">
                                  {entry.process?.code} Â· {entry.process?.name}
                                </Badge>
                              ))}
                            </div>
                          ) : other.length ? (
                            <Badge tone={ENTRY_STATUS_TONES[other[0].status] || 'neutral'}>{ENTRY_STATUS_LABELS[other[0].status]}</Badge>
                          ) : (
                            <span className="muted small">Not scheduled</span>
                          )}
                        </td>
                        <td className="num">{working.reduce((sum, entry) => sum + (entry.workloadUnits || 0), 0) || 'â€”'}</td>
                        <td>
                          <Button variant="ghost" size="sm" onClick={() => onOpenDay(String(employee._id), selectedDate)}>
                            {readOnly ? 'Inspect' : 'Edit'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Required coverage that day" icon={ListChecks} subtitle="Only operating processes are listed">
          {coverageFetch.loading && !coverageFetch.data ? (
            <Loading label="Loading coverageâ€¦" />
          ) : processRows.length ? (
            <div className="stack-sm">
              {processRows.map((process) => {
                const { day } = process;
                return (
                  <div key={process.processId} className="stack-xs">
                    <div className="row row-between" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="code-chip">{process.processCode}</span>
                        <span className="small strong">{process.processName}</span>
                      </div>
                      <Badge tone={day.status === 'adequate' ? 'success' : day.status === 'understaffed' ? 'warning' : 'danger'}>
                        {day.assigned}/{day.required}
                      </Badge>
                    </div>
                    <ProgressBar value={day.required ? (day.assigned / day.required) * 100 : 100} tone={day.status === 'adequate' ? 'success' : day.status === 'understaffed' ? 'warning' : 'danger'} />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="chart-empty">No service line coverage recorded for {longDate(selectedDate)}.</div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function DaySummary({ date, entries }) {
  const dayEntries = entries.filter((entry) => entry.date === date);
  const employees = new Set();
  const working = new Set();
  const statusMap = { weekly_off: new Set(), leave: new Set(), holiday: new Set(), unassigned: new Set() };
  let assignments = 0;
  for (const entry of dayEntries) {
    const empId = String(entry.employee?._id || entry.employee);
    employees.add(empId);
    if (entry.status === 'working') {
      assignments += 1;
      working.add(empId);
    } else if (statusMap[entry.status]) {
      statusMap[entry.status].add(empId);
    }
  }
  // Employees with a working entry are not double counted in non-working statuses.
  const count = (set) => [...set].filter((id) => !working.has(id)).length;
  const notScheduled = Math.max(employees.size - working.size - count(statusMap.weekly_off) - count(statusMap.leave) - count(statusMap.holiday) - count(statusMap.unassigned), 0);
  return (
    <div className="summary-banner">
      <div className="mini-stat"><b>{working.size}</b><span>Working</span></div>
      <div className="mini-stat"><b>{assignments}</b><span>Assignments</span></div>
      <div className="mini-stat"><b>{count(statusMap.weekly_off)}</b><span>Weekly off</span></div>
      <div className="mini-stat"><b>{count(statusMap.leave)}</b><span>On leave</span></div>
      <div className="mini-stat"><b>{count(statusMap.holiday)}</b><span>Holiday</span></div>
      <div className="mini-stat"><b>{count(statusMap.unassigned) + notScheduled}</b><span>Unassigned / idle</span></div>
    </div>
  );
}

function IssuesView({ roster, conflicts, conflictCount, suggestions, engineNotes, issueTab, setIssueTab, isManager, onAcknowledge, onReview, onNewSuggestion, employees, dates }) {
  const [severity, setSeverity] = useState('all');
  const [conflictStatus, setConflictStatus] = useState('all');
  const filteredConflicts = conflicts.filter((item) => {
    if (severity !== 'all' && item.severity !== severity) return false;
    if (conflictStatus === 'open' && item.status === 'acknowledged') return false;
    if (conflictStatus === 'acknowledged' && item.status !== 'acknowledged') return false;
    return true;
  });
  const conflictOrder = { critical: 0, warning: 1, info: 2 };
  const sorted = [...filteredConflicts].sort((a, b) => (conflictOrder[a.severity] ?? 9) - (conflictOrder[b.severity] ?? 9) || String(a.date || '').localeCompare(String(b.date || '')) || String(a.key || '').localeCompare(String(b.key || '')));

  return (
    <div className="stack">
      <div className="card panel">
        <Tabs
          active={issueTab}
          onChange={setIssueTab}
          tabs={[
            { id: 'conflicts', label: 'Conflicts', icon: AlertTriangle, count: conflicts.length },
            { id: 'suggestions', label: 'Suggestions', icon: MessageSquarePlus, count: suggestions.length },
            { id: 'notes', label: 'Engine notes', icon: Info, count: engineNotes.length },
          ]}
        />
        {issueTab === 'conflicts' && (
          <>
            <div className="summary-banner">
              <div className="mini-stat"><b className={conflictCount.critical ? 'text-danger' : ''}>{conflictCount.critical}</b><span>Open critical</span></div>
              <div className="mini-stat"><b className={conflictCount.warning ? 'text-warning' : ''}>{conflictCount.warning}</b><span>Open warnings</span></div>
              <div className="mini-stat"><b>{conflictCount.info}</b><span>Informational</span></div>
              <div className="mini-stat"><b>{conflictCount.acknowledged}</b><span>Acknowledged</span></div>
            </div>
            <div className="filter-bar">
              <Field label="Severity" className="narrow">
                <Select value={severity} onChange={(event) => setSeverity(event.target.value)}>
                  <option value="all">All severities</option>
                  <option value="critical">Critical</option>
                  <option value="warning">Warning</option>
                  <option value="info">Info</option>
                </Select>
              </Field>
              <Field label="Status" className="narrow">
                <Select value={conflictStatus} onChange={(event) => setConflictStatus(event.target.value)}>
                  <option value="all">All</option>
                  <option value="open">Open</option>
                  <option value="acknowledged">Acknowledged</option>
                </Select>
              </Field>
            </div>
            {!sorted.length ? (
              <EmptyState
                icon={CheckCircle2}
                title={conflicts.length ? 'No conflicts match these filters' : 'No conflicts detected'}
                message={
                  conflicts.length
                    ? 'Adjust the severity or status filter.'
                    : 'Every assignment satisfies the hard constraints, allocation rules and coverage requirements for this roster.'
                }
              />
            ) : (
              <div className="stack-sm">
                {sorted.map((conflict) => (
                  <div key={conflict._id || conflict.key} className={cx('conflict-item', conflict.severity, conflict.status === 'acknowledged' && 'acknowledged')}>
                    <div className="conflict-head">
                      <Badge tone={SEVERITY_TONES[conflict.severity] || 'neutral'} dot>
                        {titleCase(conflict.severity)}
                      </Badge>
                      <Badge tone="neutral">{CONFLICT_TYPE_LABELS[conflict.type] || titleCase(conflict.type)}</Badge>
                      {conflict.date && <Badge tone="neutral">{conflict.date}</Badge>}
                      {conflict.employee?.name && <Badge tone="info">{conflict.employee.name}{conflict.employee.empId ? ` Â· ${conflict.employee.empId}` : ''}</Badge>}
                      {conflict.process?.code && <span className="code-chip">{conflict.process.code}</span>}
                      {conflict.status === 'acknowledged' && <Badge tone="neutral">Acknowledged</Badge>}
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
                        {conflict.status === 'acknowledged' ? (
                          <Button variant="secondary" size="sm" onClick={() => onAcknowledge(conflict, 'open')}>
                            Reopen
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => onAcknowledge(conflict, 'acknowledged')}>
                            Acknowledge
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {issueTab === 'suggestions' && (
          <>
            <div className="row row-between">
              <p className="small muted">
                Pod leads and managers can raise roster suggestions. Managers can accept or reject them; review decisions are audited.
              </p>
              <Button size="sm" icon={MessageSquarePlus} onClick={onNewSuggestion}>
                Raise suggestion
              </Button>
            </div>
            {!suggestions.length ? (
              <EmptyState icon={MessageSquarePlus} title="No suggestions yet" message="Use â€œRaise suggestionâ€ to flag a swap, weekly-off request or coverage concern for manager review." />
            ) : (
              <div className="stack-sm">
                {suggestions.map((suggestion) => (
                  <div key={suggestion._id} className="suggestion-card">
                    <div className="conflict-head">
                      <Badge tone={suggestion.status === 'pending' ? 'warning' : suggestion.status === 'accepted' ? 'success' : 'danger'} dot>
                        {titleCase(suggestion.status)}
                      </Badge>
                      <Badge tone="neutral">{titleCase(suggestion.type)}</Badge>
                      {suggestion.date && <Badge tone="neutral">{suggestion.date}</Badge>}
                      {suggestion.employee?.name && <Badge tone="info">{suggestion.employee.name}</Badge>}
                      <span className="small muted" style={{ marginLeft: 'auto' }}>
                        {suggestion.createdByName || 'Team member'} Â· {timestamp(suggestion.createdAt)}
                      </span>
                    </div>
                    <div className="msg">{suggestion.message}</div>
                    {suggestion.reviewNote && (
                      <div className="conflict-detail">
                        <span className="strong">Manager note: </span>
                        {suggestion.reviewNote}
                      </div>
                    )}
                    {isManager && suggestion.status === 'pending' && (
                      <div className="conflict-actions">
                        <Button variant="success" size="sm" icon={CheckCircle2} onClick={() => onReview(suggestion, 'accepted')}>
                          Accept
                        </Button>
                        <Button variant="danger" size="sm" icon={XCircle} onClick={() => onReview(suggestion, 'rejected')}>
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {issueTab === 'notes' && (
          <>
            <div className="info-banner">
              <Info />
              <span>
                Engine notes explain how the scheduler resolved weekly offs, preferred days and fallback choices while building this roster. They are carried forward
                from generation.
              </span>
            </div>
            {!engineNotes.length ? (
              <EmptyState icon={Info} title="No engine notes" message="The scheduler recorded no weekly-off fallback notes for this roster." />
            ) : (
              <div className="card panel" style={{ boxShadow: 'none' }}>
                {engineNotes.map((note, index) => (
                  <div key={index} className="note-item">
                    <AlertTriangle />
                    <span>{typeof note === 'string' ? note : JSON.stringify(note)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function DayEditorModal({ roster, target, detail, canEdit, conflicts, onClose, onChanged, onError }) {
  const master = useMemo(() => {
    const found = (detail.entries || []).find((entry) => String(entry.employee?._id) === String(target.employeeId));
    return found?.employee || null;
  }, [detail.entries, target.employeeId]);

  const dayEntries = useMemo(
    () => (detail.entries || []).filter((entry) => String(entry.employee?._id) === String(target.employeeId) && entry.date === target.date),
    [detail.entries, target]
  );

  const [allocations, setAllocations] = useState([]);
  const [allocLoading, setAllocLoading] = useState(false);
  const [mode, setMode] = useState('working');
  const [processId, setProcessId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setAllocLoading(true);
    api
      .get('/allocations', { employee: target.employeeId, status: 'active' })
      .then((data) => {
        if (cancelled) return;
        const list = data.allocations || [];
        setAllocations(list);
        const existingWorking = dayEntries.find((entry) => entry.status === 'working');
        const statusEntry = dayEntries.find((entry) => entry.status !== 'working');
        if (statusEntry && !existingWorking) {
          setMode(statusEntry.status === 'leave' || statusEntry.status === 'holiday' ? statusEntry.status : ['weekly_off', 'unassigned'].includes(statusEntry.status) ? statusEntry.status : 'weekly_off');
          setProcessId('');
        } else {
          setMode('working');
          const preferred = existingWorking?.process?._id || existingWorking?.process || list[0]?.process?._id || list[0]?.process || '';
          setProcessId(preferred ? String(preferred) : '');
        }
        setNote(existingWorking?.note || statusEntry?.note || '');
      })
      .catch((error) => {
        if (!cancelled) onError(error.message);
      })
      .finally(() => {
        if (!cancelled) setAllocLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.employeeId, target.date, roster._id]);

  const presentStatuses = new Set(dayEntries.map((entry) => entry.status));
  const statusChoices = [
    { value: 'working', label: 'Working assignment' },
    ...EDITABLE_NON_WORKING,
    ...(presentStatuses.has('leave') ? [{ value: 'leave', label: 'On leave (approved)' }] : []),
    ...(presentStatuses.has('holiday') ? [{ value: 'holiday', label: 'Public holiday' }] : []),
  ];

  const dayConflicts = conflicts.filter(
    (conflict) => conflict.date === target.date && String(conflict.employee?._id || conflict.employee || '') === String(target.employeeId) && conflict.status !== 'acknowledged'
  );

  const save = async (event) => {
    event.preventDefault();
    if (mode === 'working' && !processId) {
      onError('Choose a process for the working assignment.');
      return;
    }
    setBusy(true);
    try {
      const body = { date: target.date, employee: target.employeeId, status: mode, note };
      if (mode === 'working') body.process = processId;
      const result = await api.post(`/rosters/${roster._id}/entries`, body);
      onChanged(
        result.critical
          ? `Saved. Roster now has ${result.critical} critical conflict(s) â€” review them before publishing.`
          : `Saved ${target.date} for ${master?.name || 'employee'}. Coverage ${result.coverage.pct}%.`
      );
      onClose();
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const removeEntry = async (entry) => {
    setBusy(true);
    try {
      const result = await api.del(`/rosters/${roster._id}/entries/${entry._id}`);
      onChanged(`Removed entry. Coverage is now ${result.coverage.pct}% with ${result.critical} critical conflict(s).`);
      onClose();
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const uniqueProcesses = useMemo(() => {
    const map = new Map();
    for (const allocation of allocations) {
      if (allocation.process?._id) map.set(String(allocation.process._id), allocation.process);
    }
    return [...map.values()].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  }, [allocations]);

  return (
    <Modal
      open
      onClose={onClose}
      icon={CalendarDays}
      title={`${master?.name || 'Employee'} Â· ${longDate(target.date)}`}
      subtitle={`${master?.empId || ''} Â· ${master?.designation || ''}${canEdit ? '' : ' Â· Read-only roster'}`}
      size="md"
      footer={
        <>
          {dayEntries.length > 0 && canEdit && (
            <Button variant="danger" size="sm" icon={Trash2} loading={busy} onClick={() => removeEntry(dayEntries[0])} style={{ marginRight: 'auto' }}>
              Remove first entry
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canEdit && (
            <Button type="submit" form="day-editor-form" loading={busy}>
              Save changes
            </Button>
          )}
        </>
      }
    >
      <div className="stack-sm">
        <div className="section-label">Current entries on this day</div>
        {dayEntries.length === 0 ? (
          <div className="info-banner">
            <Info />
            <span>No entry exists for this employee-day yet{canEdit ? '. Use the form below to create one.' : '.'}</span>
          </div>
        ) : (
          <div className="stack-xs">
            {dayEntries.map((entry) => (
              <div key={entry._id} className="entry-card">
                <div className="entry-main">
                  <div className="entry-title">
                    {entry.status === 'working' ? (
                      <>
                        <Badge tone="accent">Working</Badge>
                        <span>{entry.process?.code}</span>
                        <span className="muted small">{entry.process?.name}</span>
                      </>
                    ) : (
                      <Badge tone={ENTRY_STATUS_TONES[entry.status] || 'neutral'}>{ENTRY_STATUS_LABELS[entry.status]}</Badge>
                    )}
                  </div>
                  <div className="cell-sub">
                    {entry.brand?.name ? `${entry.brand.name} Â· ` : ''}
                    {entry.status === 'working' ? `${entry.workloadUnits} workload unit(s) Â· ` : ''}
                    source {titleCase(entry.source || 'engine')}
                    {entry.note ? ` Â· ${entry.note}` : ''}
                  </div>
                </div>
                {canEdit && (
                  <Button variant="ghost" size="sm" icon={Trash2} loading={busy} onClick={() => removeEntry(entry)}>
                    Delete
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {dayConflicts.length > 0 && (
          <div className="stack-xs">
            <div className="section-label">Open conflicts on this day</div>
            {dayConflicts.map((conflict) => (
              <div key={conflict._id} className={cx('conflict-item', conflict.severity)}>
                <div className="conflict-head">
                  <Badge tone={SEVERITY_TONES[conflict.severity]} dot>{titleCase(conflict.severity)}</Badge>
                  <Badge tone="neutral">{CONFLICT_TYPE_LABELS[conflict.type] || titleCase(conflict.type)}</Badge>
                </div>
                <div className="conflict-msg">{conflict.message}</div>
                {conflict.suggestion && <div className="conflict-detail">{conflict.suggestion}</div>}
              </div>
            ))}
          </div>
        )}

        {canEdit && (
          <form id="day-editor-form" className="stack-sm" onSubmit={save}>
            <div className="section-label">Edit this employee-day</div>
            <Field label="Status" hint="Setting a working assignment replaces any non-working status row for this day.">
              <Select value={mode} onChange={(event) => setMode(event.target.value)}>
                {statusChoices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </Select>
            </Field>
            {mode === 'working' && (
              <Field
                label="Service line"
                hint={
                  allocLoading
                    ? 'Loading allocationsâ€¦'
                    : uniqueProcesses.length
                      ? 'Only service lines with an active allocation on this date can be assigned.'
                      : 'This employee has no active process allocations â€” create one in Resource Allocation first.'
                }
              >
                <Select value={processId} onChange={(event) => setProcessId(event.target.value)} disabled={allocLoading || !uniqueProcesses.length} required>
                  <option value="">{allocLoading ? 'Loadingâ€¦' : 'Choose process'}</option>
                  {uniqueProcesses.map((process) => (
                    <option key={process._id} value={String(process._id)}>
                      {process.code} Â· {process.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {mode === 'leave' && (
              <div className="info-banner">
                <Info />
                <span>Leave entries mirror approved leave. Manage leave from the Leave Management module.</span>
              </div>
            )}
            <Field label="Note">
              <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note for the audit trail" maxLength={240} />
            </Field>
            <div className="field-hint">
              Saving revalidates the whole roster immediately and writes an audit log entry.
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

function SuggestionModal({ open, roster, employees, dates, onClose, onCreated, onError }) {
  const [form, setForm] = useState({ type: 'swap', employee: '', date: '', message: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setForm({ type: 'swap', employee: '', date: '', message: '' });
  }, [open]);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.message.trim()) {
      onError('Describe the suggestion so a manager can review it.');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/rosters/${roster._id}/suggestions`, {
        type: form.type,
        employee: form.employee || undefined,
        date: form.date || undefined,
        message: form.message.trim(),
      });
      onCreated();
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const sortedEmployees = [...employees].sort(sortByEmpId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={MessageSquarePlus}
      title="Raise a roster suggestion"
      subtitle={`${monthLabel(roster.month)} v${roster.version} Â· visible to managers for review`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="suggestion-form" loading={busy}>Submit suggestion</Button>
        </>
      }
    >
      <form id="suggestion-form" className="form-grid" onSubmit={submit}>
        <Field label="Suggestion type" required>
          <Select value={form.type} onChange={(event) => setForm((f) => ({ ...f, type: event.target.value }))}>
            {SUGGESTION_TYPES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Employee (optional)">
          <Select value={form.employee} onChange={(event) => setForm((f) => ({ ...f, employee: event.target.value }))}>
            <option value="">Not employee-specific</option>
            {sortedEmployees.map((employee) => (
              <option key={employee._id} value={String(employee._id)}>
                {employee.empId} Â· {employee.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date (optional)" className="full">
          <Select value={form.date} onChange={(event) => setForm((f) => ({ ...f, date: event.target.value }))}>
            <option value="">Any date in the month</option>
            {dates.map((date) => (
              <option key={date} value={date}>{longDate(date)} ({date})</option>
            ))}
          </Select>
        </Field>
        <Field label="Message" required className="full" hint="Explain the requested change and why it matters â€” e.g. a swap, preferred weekly off, or coverage worry." error={form.message.length > 500 ? 'Keep it under 500 characters.' : ''}>
          <Textarea value={form.message} onChange={(event) => setForm((f) => ({ ...f, message: event.target.value }))} placeholder="Example: Swap Riya's Tuesday CS shift with Wednesday so she can attend a family event." maxLength={500} />
        </Field>
      </form>
    </Modal>
  );
}


function MyRosterView() {
  const { month } = useUi();
  const { data, loading, error, refetch } = useFetch(() => api.get('/my/roster', { month }), [month]);
  const days = useMemo(() => monthDatesList(month), [month]);
  const byDate = useMemo(() => {
    const map = new Map();
    for (const entry of data?.entries || []) map.set(entry.date, entry);
    return map;
  }, [data]);

  const summary = useMemo(() => {
    const entries = data?.entries || [];
    const working = entries.filter((e) => e.status === 'working').length;
    const off = entries.filter((e) => e.status === 'weekly_off').length;
    const leave = entries.filter((e) => e.status === 'leave').length;
    const holiday = entries.filter((e) => e.status === 'holiday').length;
    return { working, off, leave, holiday, total: entries.length };
  }, [data]);

  const statusTone = (status) => ({ working: 'success', weekly_off: 'neutral', leave: 'warning', holiday: 'info', unassigned: 'danger' }[status] || 'neutral');
  const statusLabel = (status) => ({ working: 'Working', weekly_off: 'Weekly off', leave: 'Leave', holiday: 'Holiday', unassigned: 'Unassigned' }[status] || status);

  if (loading && !data) return <Loading label="Loading your roster..." />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  const employee = data?.employee;
  const roster = data?.roster;
  const state = data?.state;

  return (
    <div className="page-stack">
      <div className="page-hero">
        <div>
          <p className="eyebrow">My schedule</p>
          <h2 className="hero-title">{employee?.name || 'My roster'}</h2>
          <p className="hero-sub">{[employee?.empId, employee?.designation, employee?.podName].filter(Boolean).join(' Â· ')}</p>
        </div>
        <div className="hero-meta">
          <Badge tone={roster?.status ? (ROSTER_STATUS_TONES[roster.status] || 'neutral') : 'neutral'} dot>
            {roster ? roster.status + ' v' + roster.version : 'No roster'}
          </Badge>
          <span className="muted">{monthLabel(month)}</span>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card"><div className="stat-label">Working days</div><div className="stat-value">{summary.working}</div><div className="stat-sub">Scheduled this month</div></div>
        <div className="stat-card"><div className="stat-label">Weekly offs</div><div className="stat-value">{summary.off}</div><div className="stat-sub">Rest days</div></div>
        <div className="stat-card"><div className="stat-label">Leave</div><div className="stat-value">{summary.leave}</div><div className="stat-sub">Approved time away</div></div>
        <div className="stat-card"><div className="stat-label">Holidays</div><div className="stat-value">{summary.holiday}</div><div className="stat-sub">Calendar holidays</div></div>
      </div>

      <Panel title="Monthly roster" subtitle={roster ? monthLabel(month) + ' Â· ' + roster.status + ' version ' + roster.version : monthLabel(month)} icon={CalendarDays}
        actions={<Button variant="secondary" size="sm" icon={RefreshCw} onClick={refetch}>Refresh</Button>}>
        {state === 'not_generated' && (
          <EmptyState icon={CalendarDays} title="Roster not generated yet" message={'There is no roster for ' + monthLabel(month) + ' yet. Please check back after your manager publishes it.'} />
        )}
        {state === 'not_assigned' && (
          <EmptyState icon={CalendarDays} title="No assignments yet" message={'A roster exists for ' + monthLabel(month) + ', but you do not have any assignments in it yet.'} />
        )}
        {state === 'ready' && (
          <div className="roster-calendar-grid">
            {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d) => <div key={d} className="cal-weekday">{d}</div>)}
            {(() => {
              const first = new Date(month + '-01T00:00:00Z').getUTCDay();
              const cells = [];
              for (let i = 0; i < first; i++) cells.push(<div key={'pad-' + i} className="cal-cell empty" />);
              for (const date of days) {
                const entry = byDate.get(date);
                const status = entry?.status || 'unassigned';
                const isToday = date === new Date().toISOString().slice(0,10);
                cells.push(
                  <div key={date} className={'cal-cell ' + status + (isToday ? ' today' : '')}>
                    <div className="cal-cell-top">
                      <span className="cal-day">{dayNumber(date)}</span>
                      {isToday && <span className="cal-today-dot" />}
                    </div>
                    <div className="cal-status">{statusLabel(status)}</div>
                    {entry?.process && <div className="cal-process">{entry.process.code || entry.process.name}</div>}
                    {entry?.brand && <div className="cal-brand">{entry.brand.name || entry.brand.code}</div>}
                  </div>
                );
              }
              return cells;
            })()}
          </div>
        )}
      </Panel>

      {state === 'ready' && (
        <Panel title="Day-by-day details" subtitle="Everything scheduled for you this month">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Day</th><th>Status</th><th>Service line</th><th>Brand</th><th>Notes</th></tr></thead>
              <tbody>
                {days.map((date) => {
                  const entry = byDate.get(date);
                  const status = entry?.status || 'unassigned';
                  return (
                    <tr key={date}>
                      <td className="mono">{date}</td>
                      <td>{dayLabel(date)}</td>
                      <td><Badge tone={statusTone(status)} dot>{statusLabel(status)}</Badge></td>
                      <td>{entry?.process?.name || entry?.process?.code || 'â€”'}</td>
                      <td>{entry?.brand?.name || entry?.brand?.code || 'â€”'}</td>
                      <td className="muted">{entry?.note || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

export default function RosterPage() {
  const { user } = useAuth();
  if (user?.role === 'employee') return <MyRosterView />;
  return <StaffRosterPage />;
}
