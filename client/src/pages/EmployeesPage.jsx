import { useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  Mail,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  LEAVE_STATUS_TONES,
  WEEKDAYS,
  cx,
  parseList,
  shortDate,
  timestamp,
  titleCase,
  weekdayNames,
} from '../utils/format';
import {
  Badge,
  Button,
  CheckGroup,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  Panel,
  Select,
  Tabs,
  Textarea,
} from '../components/ui';

const EMPTY_FORM = {
  empId: '',
  name: '',
  email: '',
  phone: '',
  designation: '',
  pod: '',
  status: 'active',
  joinedAt: '',
  availabilityNotes: '',
  skills: '',
  weeklyOffDays: [0],
  maxDailyWorkload: 8,
  isPodLead: false,
  preferredShift: 'General',
  preferenceNotes: '',
};

function formFromEmployee(employee) {
  return {
    empId: employee.empId || '',
    name: employee.name || '',
    email: employee.email || '',
    phone: employee.phone || '',
    designation: employee.designation || '',
    pod: String(employee.pod?._id || employee.pod || ''),
    status: employee.status || 'active',
    joinedAt: employee.joinedAt || '',
    availabilityNotes: employee.availabilityNotes || '',
    skills: (employee.skills || []).join(', '),
    weeklyOffDays: [...(employee.weeklyOffDays || [0])],
    maxDailyWorkload: employee.maxDailyWorkload ?? 8,
    isPodLead: Boolean(employee.isPodLead),
    preferredShift: employee.preferences?.preferredShift || 'General',
    preferenceNotes: employee.preferences?.notes || '',
  };
}

function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'danger', busy, onConfirm, onClose }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      icon={UserMinus}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={tone} loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <p className="small muted" style={{ lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}

function EmployeeFormModal({ open, employee, pods, onClose, onSaved, onError }) {
  const editing = Boolean(employee?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(employee?._id ? formFromEmployee(employee) : EMPTY_FORM);
  }, [open, employee]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.empId.trim() || !form.name.trim() || !form.email.trim() || !form.designation.trim()) {
      onError('Employee ID, name, email and designation are required.');
      return;
    }
    const payload = {
      empId: form.empId.trim(),
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      designation: form.designation.trim(),
      pod: form.pod || null,
      status: form.status,
      joinedAt: form.joinedAt || '',
      availabilityNotes: form.availabilityNotes.trim(),
      skills: parseList(form.skills),
      weeklyOffDays: [...form.weeklyOffDays].sort((a, b) => a - b),
      maxDailyWorkload: Number(form.maxDailyWorkload) || 8,
      isPodLead: Boolean(form.isPodLead),
      preferences: { preferredShift: form.preferredShift.trim() || 'General', notes: form.preferenceNotes.trim(), preferredProcesses: employee?.preferences?.preferredProcesses || [] },
    };
    setBusy(true);
    try {
      const result = editing ? await api.patch(`/employees/${employee._id}`, payload) : await api.post('/employees', payload);
      const name = result.employee?.name || payload.name;
      onSaved(editing ? `Updated ${name}.` : `Added ${name} to the roster directory.`, result.employee);
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={editing ? Edit3 : UserPlus}
      title={editing ? `Edit ${employee?.name || 'employee'}` : 'Add employee'}
      subtitle={editing ? 'Changes to weekly offs, capacity, skills or status revalidate open rosters.' : 'Create a new team member and set their scheduling profile.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="employee-form" loading={busy}>{editing ? 'Save changes' : 'Create employee'}</Button>
        </>
      }
    >
      <form id="employee-form" className="form-grid" onSubmit={submit}>
        <div className="form-section-title">Identity</div>
        <Field label="Employee ID" required>
          <Input value={form.empId} onChange={(event) => set('empId', event.target.value)} placeholder="EMP-034" disabled={busy} />
        </Field>
        <Field label="Full name" required>
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="Ananya Sharma" disabled={busy} />
        </Field>
        <Field label="Work email" required>
          <Input type="email" value={form.email} onChange={(event) => set('email', event.target.value)} placeholder="ananya@pvn.demo" disabled={busy} />
        </Field>
        <Field label="Phone">
          <Input value={form.phone} onChange={(event) => set('phone', event.target.value)} placeholder="+91 98xxx xxxxx" disabled={busy} />
        </Field>
        <Field label="Designation" required>
          <Input value={form.designation} onChange={(event) => set('designation', event.target.value)} placeholder="Research Associate" disabled={busy} />
        </Field>
        <Field label="Joined on">
          <Input type="date" value={form.joinedAt} onChange={(event) => set('joinedAt', event.target.value)} disabled={busy} />
        </Field>

        <div className="form-section-title">Team & scheduling profile</div>
        <Field label="Pod">
          <Select value={form.pod} onChange={(event) => set('pod', event.target.value)} disabled={busy}>
            <option value="">Unassigned</option>
            {pods.map((pod) => (
              <option key={pod._id} value={String(pod._id)}>{pod.name} · {pod.code}</option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(event) => set('status', event.target.value)} disabled={busy}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </Field>
        <Field label="Weekly off preferences" className="full" hint="Used first when the scheduler plans weekly offs. Falls back if coverage would break.">
          <CheckGroup
            options={WEEKDAYS.map((day) => ({ value: day.value, label: day.short }))}
            value={form.weeklyOffDays}
            onChange={(value) => set('weeklyOffDays', value)}
            disabled={busy}
          />
        </Field>
        <Field label="Max daily workload" hint="Workload units this person can cover in one day (default 8)." required>
          <Input type="number" min={1} max={24} value={form.maxDailyWorkload} onChange={(event) => set('maxDailyWorkload', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Skills" hint="Comma separated, e.g. Excel, SQL, Quality Check">
          <Input value={form.skills} onChange={(event) => set('skills', event.target.value)} placeholder="Excel, SQL" disabled={busy} />
        </Field>
        <Field label="Preferred shift">
          <Input value={form.preferredShift} onChange={(event) => set('preferredShift', event.target.value)} placeholder="General" disabled={busy} />
        </Field>
        <label className="checkbox-row" style={{ alignSelf: 'end', paddingBottom: 9 }}>
          <input type="checkbox" className="check" checked={form.isPodLead} onChange={(event) => set('isPodLead', event.target.checked)} disabled={busy} />
          <span>Pod lead for the selected pod</span>
        </label>
        <Field label="Availability notes" className="full">
          <Textarea value={form.availabilityNotes} onChange={(event) => set('availabilityNotes', event.target.value)} placeholder="Any standing constraints, study commitments, etc." disabled={busy} />
        </Field>
        <Field label="Preference notes" className="full">
          <Input value={form.preferenceNotes} onChange={(event) => set('preferenceNotes', event.target.value)} placeholder="Optional scheduling preferences" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

function EmployeeDrawer({ employeeId, processes, pods, isManager, onClose, onEdit, onDeactivate, onChanged, onError }) {
  const { data, loading, error, reload } = useFetch(() => api.get(`/employees/${employeeId}`), [employeeId]);
  const { month, setMonth } = useUi();
  const [tab, setTab] = useState('overview');
  const [availDate, setAvailDate] = useState('');
  const [availReason, setAvailReason] = useState('');
  const [availBusy, setAvailBusy] = useState(false);
  const availabilityFetch = useFetch(
    () => (tab === 'availability' ? api.get(`/employees/${employeeId}/availability`, { month }) : Promise.resolve(null)),
    [tab, employeeId, month]
  );

  useEffect(() => {
    if (!employeeId) {
      setTab('overview');
      setAvailDate('');
      setAvailReason('');
    }
  }, [employeeId]);

  if (!employeeId) return null;
  const employee = data?.employee;
  const processById = new Map(processes.map((process) => [String(process._id), process]));
  const podName = employee?.pod?.name || pods.find((pod) => String(pod._id) === String(employee?.pod))?.name || '—';

  const addAvailability = async (event) => {
    event.preventDefault();
    if (!availDate) {
      onError('Choose a date to mark unavailable.');
      return;
    }
    setAvailBusy(true);
    try {
      await api.put(`/employees/${employeeId}/availability`, { date: availDate, available: false, reason: availReason.trim() });
      setAvailDate('');
      setAvailReason('');
      availabilityFetch.reload();
      onChanged('Availability override saved and open rosters revalidated.');
    } catch (err) {
      onError(err.message);
    } finally {
      setAvailBusy(false);
    }
  };

  const clearAvailability = async (row) => {
    setAvailBusy(true);
    try {
      await api.put(`/employees/${employeeId}/availability`, { date: row.date, available: true });
      availabilityFetch.reload();
      onChanged(`Cleared availability override for ${row.date}.`);
    } catch (err) {
      onError(err.message);
    } finally {
      setAvailBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      icon={Users}
      title={
        <>
          {employee?.name || 'Employee'}
          {employee && <Badge tone={employee.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(employee.status)}</Badge>}
          {employee?.isPodLead && <Badge tone="purple">Pod lead</Badge>}
        </>
      }
      subtitle={employee ? `${employee.empId} · ${employee.designation} · ${podName}` : 'Loading profile…'}
      wide
      footer={
        isManager && employee ? (
          <>
            <Button variant="danger" size="sm" icon={UserMinus} onClick={() => onDeactivate(employee)} disabled={employee.status === 'inactive'} style={{ marginRight: 'auto' }}>
              {employee.status === 'inactive' ? 'Already inactive' : 'Deactivate employee'}
            </Button>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button icon={Edit3} onClick={() => onEdit(employee)}>Edit employee</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        )
      }
    >
      {loading && !data ? (
        <Loading label="Loading employee profile…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : employee ? (
        <>
          <div className="summary-banner">
            <div className="mini-stat"><b>{data.allocations?.length || 0}</b><span>Active allocations</span></div>
            <div className="mini-stat"><b>{employee.weeklyOffDays?.length ? weekdayNames(employee.weeklyOffDays).join(', ') : '—'}</b><span>Weekly off preference</span></div>
            <div className="mini-stat"><b>{employee.maxDailyWorkload}</b><span>Daily capacity</span></div>
            <div className="mini-stat"><b>{employee.skills?.length || 0}</b><span>Skills</span></div>
          </div>

          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'overview', label: 'Overview', icon: Users },
              { id: 'allocations', label: 'Allocations', icon: Layers, count: data.allocations?.length || 0 },
              { id: 'leave', label: 'Leave', icon: CalendarOff, count: data.leaves?.length || 0 },
              { id: 'availability', label: 'Availability', icon: Clock, count: data.availability?.length || 0 },
            ]}
          />

          {tab === 'overview' && (
            <>
              <div className="card panel" style={{ boxShadow: 'none' }}>
                <div className="section-label">Contact & role</div>
                <div className="kv-list">
                  <div className="kv"><span>Employee ID</span><span className="mono">{employee.empId}</span></div>
                  <div className="kv"><span>Designation</span><span>{employee.designation}</span></div>
                  <div className="kv"><span>Pod</span><span>{podName}{employee.pod?.code ? ` · ${employee.pod.code}` : ''}</span></div>
                  <div className="kv"><span>Email</span><span className="row" style={{ gap: 5, justifyContent: 'flex-end' }}><Mail size={12} /> {employee.email}</span></div>
                  <div className="kv"><span>Phone</span><span className="row" style={{ gap: 5, justifyContent: 'flex-end' }}><Phone size={12} /> {employee.phone || '—'}</span></div>
                  <div className="kv"><span>Joined</span><span>{employee.joinedAt || '—'}</span></div>
                  <div className="kv"><span>Preferred shift</span><span>{employee.preferences?.preferredShift || 'General'}</span></div>
                  <div className="kv"><span>Weekly off preference</span><span>{employee.weeklyOffDays?.length ? weekdayNames(employee.weeklyOffDays).join(', ') : '—'}</span></div>
                  <div className="kv"><span>Max daily workload</span><span>{employee.maxDailyWorkload} units</span></div>
                </div>
              </div>

              <div className="card panel" style={{ boxShadow: 'none' }}>
                <div className="section-label">Skills</div>
                {employee.skills?.length ? (
                  <div className="chip-list">
                    {employee.skills.map((skill) => <Badge key={skill} tone="accent">{skill}</Badge>)}
                  </div>
                ) : (
                  <p className="small muted">No skills recorded yet. Edit the employee to add skills used for process matching.</p>
                )}
                {employee.availabilityNotes && (
                  <div className="rule-note">{employee.availabilityNotes}</div>
                )}
                {employee.preferences?.notes && (
                  <div className="rule-note">Preference note: {employee.preferences.notes}</div>
                )}
              </div>

              <div className="card panel" style={{ boxShadow: 'none' }}>
                <div className="section-label">Allocated service lines</div>
                {employee.processes?.length ? (
                  <div className="chip-list">
                    {employee.processes.map((process) => (
                      <span key={process._id} className="meta-chip">
                        <span className="mono">{process.code}</span> {process.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="small muted">No active process allocations. Use Resource Allocation to allocate this employee.</p>
                )}
              </div>
            </>
          )}

          {tab === 'allocations' && (
            <div className="card panel" style={{ boxShadow: 'none' }}>
              <div className="section-label">Active allocations</div>
              {data.allocations?.length ? (
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead>
                      <tr>
                        <th>Client / Service line</th>
                        <th>Window</th>
                        <th className="num">Units</th>
                        <th>Flags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.allocations.map((allocation) => (
                        <tr key={allocation._id}>
                          <td>
                            <div className="cell-main">{allocation.process?.name || 'Service line'}</div>
                            <div className="cell-sub">
                              <span className="mono">{allocation.process?.code || '—'}</span> · {allocation.brand?.name || '—'}
                            </div>
                          </td>
                          <td className="small muted nowrap">
                            {allocation.effectiveFrom || '—'} → {allocation.effectiveTo || 'open'}
                          </td>
                          <td className="num">{allocation.workloadUnits}</td>
                          <td>
                            <div className="chip-list">
                              {allocation.isPrimary && <Badge tone="accent">Primary</Badge>}
                              <Badge tone="success">{titleCase(allocation.status)}</Badge>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState icon={Layers} title="No active allocations" message="Allocate this employee to a process so the scheduler can assign them." />
              )}
            </div>
          )}

          {tab === 'leave' && (
            <div className="card panel" style={{ boxShadow: 'none' }}>
              <div className="section-label">Recent leave requests</div>
              {data.leaves?.length ? (
                <div className="stack-xs">
                  {data.leaves.map((leave) => (
                    <div key={leave._id} className="entry-card">
                      <div className="entry-main">
                        <div className="entry-title">
                          <span>{leave.leaveType}</span>
                          <Badge tone={LEAVE_STATUS_TONES[leave.status] || 'neutral'} dot>{titleCase(leave.status)}</Badge>
                        </div>
                        <div className="cell-sub">
                          {shortDate(leave.startDate)} → {shortDate(leave.endDate)} · {leave.days} day{leave.days === 1 ? '' : 's'}
                          {leave.reason ? ` · ${leave.reason}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState icon={CalendarOff} title="No leave history" message="Approved and pending leave requests for this employee will appear here." />
              )}
            </div>
          )}

          {tab === 'availability' && (
            <>
              {isManager && (
                <div className="card panel" style={{ boxShadow: 'none' }}>
                  <div className="section-label">Mark an unavailable day</div>
                  <form className="inline-form" onSubmit={addAvailability}>
                    <Field label="Date">
                      <Input type="date" value={availDate} onChange={(event) => setAvailDate(event.target.value)} disabled={availBusy} />
                    </Field>
                    <Field label="Reason">
                      <Input value={availReason} onChange={(event) => setAvailReason(event.target.value)} placeholder="Training, exam, travel…" disabled={availBusy} />
                    </Field>
                    <Button type="submit" icon={Plus} loading={availBusy}>Add override</Button>
                  </form>
                  <p className="field-hint">Overrides prevent scheduling on that date without consuming leave. Open rosters are revalidated automatically.</p>
                </div>
              )}
              <div className="card panel" style={{ boxShadow: 'none' }}>
                <div className="row row-between">
                  <div className="section-label">Overrides in {month}</div>
                  <div className="month-nav">
                    <input type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} aria-label="Availability month" />
                  </div>
                </div>
                {availabilityFetch.loading && !availabilityFetch.data ? (
                  <Loading label="Loading availability…" />
                ) : availabilityFetch.data?.availability?.length ? (
                  <div className="stack-xs">
                    {availabilityFetch.data.availability.map((row) => (
                      <div key={row._id || row.date} className="entry-card">
                        <div className="entry-main">
                          <div className="entry-title">
                            <span className="mono">{row.date}</span>
                            <Badge tone={row.available === false ? 'warning' : 'success'}>{row.available === false ? 'Unavailable' : 'Available'}</Badge>
                          </div>
                          <div className="cell-sub">{row.reason || 'No reason supplied'}</div>
                        </div>
                        {isManager && row.available === false && (
                          <Button variant="ghost" size="sm" icon={X} loading={availBusy} onClick={() => clearAvailability(row)}>
                            Clear
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="chart-empty">No availability overrides for {employee.name} in {month}.</div>
                )}
              </div>
            </>
          )}
        </>
      ) : null}
    </Drawer>
  );
}

export default function EmployeesPage() {
  const { isManager } = useAuth();
  const { toast } = useUi();
  const [filters, setFilters] = useState({ q: '', pod: '', status: '', brand: '', process: '' });
  const [selectedId, setSelectedId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [busy, setBusy] = useState(false);

  const listFetch = useFetch(
    () =>
      api.get('/employees', {
        q: filters.q || undefined,
        pod: filters.pod || undefined,
        status: filters.status || undefined,
        brand: filters.brand || undefined,
        process: filters.process || undefined,
      }),
    [filters.q, filters.pod, filters.status, filters.brand, filters.process]
  );
  const podsFetch = useFetch(() => api.get('/pods'), []);
  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const processesFetch = useFetch(() => api.get('/processes'), []);

  const employees = listFetch.data?.employees || [];
  const pods = podsFetch.data?.pods || [];
  const brands = brandsFetch.data?.brands || [];
  const processes = processesFetch.data?.processes || [];

  const stats = useMemo(() => {
    const active = employees.filter((item) => item.status === 'active').length;
    const leads = employees.filter((item) => item.isPodLead).length;
    const allocated = employees.filter((item) => (item.processes || []).length > 0).length;
    return { active, inactive: employees.length - active, leads, allocated };
  }, [employees]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (employee) => {
    setEditing(employee);
    setFormOpen(true);
  };

  const handleSaved = (message) => {
    toast.success(message);
    setFormOpen(false);
    setEditing(null);
    setSelectedId('');
    listFetch.reload();
  };

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      const result = await api.del(`/employees/${deactivating._id}`);
      toast.success(`Deactivated ${deactivating.name}. Historical roster entries are preserved.`);
      if (result.revalidation?.some((item) => item.critical > 0)) {
        toast.warning('Open rosters were revalidated and flagged conflicts from this change — review them in the Roster module.');
      }
      setDeactivating(null);
      listFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const setFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const filteredProcesses = processes.filter((process) => !filters.brand || String(process.brand?._id || process.brand) === filters.brand);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Employees</h1>
          <p className="page-desc">
            People directory with pod placement, weekly-off preferences, daily capacity, skills and process allocations. Managers can add, edit and deactivate team members.
          </p>
        </div>
        <div className="page-actions">
          {isManager && (
            <Button icon={UserPlus} onClick={openCreate}>Add employee</Button>
          )}
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card stat-card tone-accent">
          <div className="stat-top"><span className="stat-label">Active employees</span><span className="stat-icon"><UserCheck /></span></div>
          <div className="stat-value">{stats.active}</div>
          <div className="stat-sub">{stats.inactive} inactive</div>
        </div>
        <div className="card stat-card tone-teal">
          <div className="stat-top"><span className="stat-label">Pod leads</span><span className="stat-icon"><Users /></span></div>
          <div className="stat-value">{stats.leads}</div>
          <div className="stat-sub">Across {pods.filter((pod) => pod.status === 'active').length} active pods</div>
        </div>
        <div className="card stat-card tone-success">
          <div className="stat-top"><span className="stat-label">Allocated to service lines</span><span className="stat-icon"><Layers /></span></div>
          <div className="stat-value">{stats.allocated}</div>
          <div className="stat-sub">of {employees.length} shown</div>
        </div>
        <div className="card stat-card tone-warning">
          <div className="stat-top"><span className="stat-label">Matching filters</span><span className="stat-icon"><Search /></span></div>
          <div className="stat-value">{employees.length}</div>
          <div className="stat-sub">{Object.values(filters).filter(Boolean).length ? 'Filters applied' : 'No filters applied'}</div>
        </div>
      </div>

      <div className="card panel">
        <div className="filter-bar">
          <Field label="Search" className="grow">
            <div className="search-input">
              <Search />
              <Input placeholder="Name, EMP ID, email, skill…" value={filters.q} onChange={(event) => setFilter('q', event.target.value)} />
            </div>
          </Field>
          <Field label="Pod">
            <Select value={filters.pod} onChange={(event) => setFilter('pod', event.target.value)}>
              <option value="">All pods</option>
              {pods.map((pod) => (
                <option key={pod._id} value={String(pod._id)}>{pod.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={filters.status} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
          <Field label="Brand">
            <Select value={filters.brand} onChange={(event) => setFilters((current) => ({ ...current, brand: event.target.value, process: '' }))}>
              <option value="">All brands</option>
              {brands.map((brand) => (
                <option key={brand._id} value={String(brand._id)}>{brand.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Service line">
            <Select value={filters.process} onChange={(event) => setFilter('process', event.target.value)}>
              <option value="">All service lines</option>
              {filteredProcesses.map((process) => (
                <option key={process._id} value={String(process._id)}>{process.code} · {process.name}</option>
              ))}
            </Select>
          </Field>
          {Object.values(filters).some(Boolean) && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({ q: '', pod: '', status: '', brand: '', process: '' })}>Clear filters</Button>
          )}
        </div>
      </div>

      <Panel title="People directory" icon={Users} subtitle={`${employees.length} employee${employees.length === 1 ? '' : 's'} in scope`} flush>
        {listFetch.loading && !listFetch.data ? (
          <Loading label="Loading employees…" />
        ) : listFetch.error && !listFetch.data ? (
          <ErrorState message={listFetch.error} onRetry={listFetch.reload} />
        ) : !employees.length ? (
          <EmptyState
            icon={Users}
            title="No employees found"
            message={Object.values(filters).some(Boolean) ? 'No one matches these filters. Try a broader search or clear the filters.' : 'Add your first employee to get started.'}
            action={isManager ? <Button icon={UserPlus} size="sm" onClick={openCreate}>Add employee</Button> : null}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Pod</th>
                  <th>Allocations</th>
                  <th>Weekly off</th>
                  <th className="num">Capacity</th>
                  <th>Status</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((employee) => {
                  const activeProcesses = (employee.processes || []).filter((process) => process.status !== 'inactive');
                  return (
                    <tr key={employee._id} className="clickable" onClick={() => setSelectedId(String(employee._id))}>
                      <td>
                        <div className="cell-main">
                          {employee.name} {employee.isPodLead && <Badge tone="purple">Lead</Badge>}
                        </div>
                        <div className="cell-sub">{employee.empId} · {employee.designation}</div>
                      </td>
                      <td className="nowrap small">{employee.pod?.name || '—'}</td>
                      <td>
                        {activeProcesses.length ? (
                          <div className="chip-list">
                            {activeProcesses.slice(0, 4).map((process) => (
                              <span key={process._id} className="code-chip">{process.code}</span>
                            ))}
                            {activeProcesses.length > 4 && <span className="meta-chip">+{activeProcesses.length - 4}</span>}
                          </div>
                        ) : (
                          <Badge tone="warning">Unallocated</Badge>
                        )}
                      </td>
                      <td className="small nowrap">{weekdayNames(employee.weeklyOffDays).join(', ') || '—'}</td>
                      <td className="num">{employee.maxDailyWorkload}</td>
                      <td><Badge tone={employee.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(employee.status)}</Badge></td>
                      <td onClick={(event) => event.stopPropagation()}>
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}>
                          {isManager && (
                            <>
                              <IconButton icon={Edit3} label={`Edit ${employee.name}`} size="sm" onClick={() => openEdit(employee)} />
                              <IconButton icon={UserMinus} label={`Deactivate ${employee.name}`} size="sm" variant="danger" disabled={employee.status === 'inactive'} onClick={() => setDeactivating(employee)} />
                            </>
                          )}
                          <Button variant="ghost" size="sm" onClick={() => setSelectedId(String(employee._id))}>View</Button>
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

      {selectedId && (
        <EmployeeDrawer
          employeeId={selectedId}
          processes={processes}
          pods={pods}
          isManager={isManager}
          onClose={() => setSelectedId('')}
          onEdit={(employee) => openEdit(employee)}
          onDeactivate={(employee) => setDeactivating(employee)}
          onChanged={(message) => {
            toast.success(message);
            listFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <EmployeeFormModal
          open={formOpen}
          employee={editing}
          pods={pods.filter((pod) => pod.status === 'active' || String(pod._id) === String(editing?.pod?._id || editing?.pod))}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(message) => {
            handleSaved(message);
            if (selectedId) {
              // Drawer refetches on its own key change only; reloading the list is enough for the modal,
              // and remounting the drawer is avoided by closing it when the edited employee changed.
            }
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <ConfirmDialog
          open={Boolean(deactivating)}
          title={deactivating ? `Deactivate ${deactivating.name}?` : 'Deactivate employee'}
          message="The employee will be excluded from future scheduling and pod leads. Historical roster entries stay intact, and open rosters are revalidated so any future assignments are flagged."
          confirmLabel="Deactivate"
          busy={busy}
          onConfirm={confirmDeactivate}
          onClose={() => setDeactivating(null)}
        />
      )}
    </>
  );
}
