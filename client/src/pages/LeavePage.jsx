import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import {
  LEAVE_STATUS_TONES,
  LEAVE_TYPES,
  SEVERITY_TONES,
  CONFLICT_TYPE_LABELS,
  cx,
  longDate,
  monthLabel,
  pct,
  shortDate,
  timestamp,
  titleCase,
  todayStr,
} from '../utils/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  Panel,
  Select,
  StatCard,
  Tabs,
  Textarea,
} from '../components/ui';

function LeaveFormModal({ open, employees, isManager, onClose, onSaved, onError }) {
  const [form, setForm] = useState({ employee: '', leaveType: 'Casual Leave', startDate: '', endDate: '', reason: '', approveNow: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setForm({ employee: '', leaveType: 'Casual Leave', startDate: '', endDate: '', reason: '', approveNow: false });
  }, [open]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const activeEmployees = employees.filter((employee) => employee.status === 'active');

  const submit = async (event) => {
    event.preventDefault();
    if (!form.employee || !form.startDate || !form.endDate) {
      onError('Choose an employee and both start and end dates.');
      return;
    }
    if (form.endDate < form.startDate) {
      onError('End date must be on or after the start date.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        employee: form.employee,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        reason: form.reason.trim(),
      };
      if (isManager && form.approveNow) payload.status = 'approved';
      const result = await api.post('/leaves', payload);
      const leave = result.leave;
      const approvedNow = leave.status === 'approved';
      onSaved(
        approvedNow
          ? `Leave approved at creation${leave.impact?.summary ? ` â€” ${leave.impact.summary}` : '.'} Rosters were revalidated.`
          : `Leave request raised for ${leave.employee?.name || 'employee'} and is pending manager approval.`
      );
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
      icon={CalendarPlus}
      title="Raise a leave request"
      subtitle={isManager ? 'Managers can approve immediately at creation; approval updates rosters and flags conflicts.' : 'Pod leads raise requests for their own team; a manager approves or rejects them.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="leave-form" loading={busy}>{form.approveNow && isManager ? 'Create & approve' : 'Submit request'}</Button>
        </>
      }
    >
      <form id="leave-form" className="form-grid" onSubmit={submit}>
        <Field label="Employee" required className="full">
          <Select value={form.employee} onChange={(event) => set('employee', event.target.value)} disabled={busy}>
            <option value="">Choose employee</option>
            {activeEmployees.map((employee) => (
              <option key={employee._id} value={String(employee._id)}>
                {employee.empId} Â· {employee.name}{employee.pod?.name ? ` (${employee.pod.name})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Leave type" required>
          <Select value={form.leaveType} onChange={(event) => set('leaveType', event.target.value)} disabled={busy}>
            {LEAVE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </Select>
        </Field>
        <div className="field" />
        <Field label="Start date" required>
          <Input type="date" value={form.startDate} onChange={(event) => set('startDate', event.target.value)} disabled={busy} />
        </Field>
        <Field label="End date" required hint="Requests longer than 60 days must be split.">
          <Input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(event) => set('endDate', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Reason" className="full">
          <Textarea value={form.reason} onChange={(event) => set('reason', event.target.value)} placeholder="Family function, medical rest, personal errandâ€¦" disabled={busy} />
        </Field>
        {isManager && (
          <label className="checkbox-row full">
            <input type="checkbox" className="check" checked={form.approveNow} onChange={(event) => set('approveNow', event.target.checked)} disabled={busy} />
            <span>Approve immediately at creation (no pending step)</span>
          </label>
        )}
        <div className="field-hint full">
          Comp Off leave consumes one available comp-off credit when approved. Approved leave overrides roster assignments immediately and creates explainable conflicts for any uncovered shift.
        </div>
      </form>
    </Modal>
  );
}

function ImpactModal({ leaveId, onClose, onApprove, canApprove, approving }) {
  const { data, loading, error, reload } = useFetch(() => (leaveId ? api.get(`/leaves/${leaveId}/impact`) : Promise.resolve(null)), [leaveId]);
  if (!leaveId) return null;
  const impact = data?.impact;
  const leave = data?.leave;
  return (
    <Modal
      open
      onClose={onClose}
      icon={Eye}
      title="Leave impact preview"
      subtitle={leave ? `${leave.employee?.name || 'Employee'} Â· ${leave.leaveType} Â· ${shortDate(leave.startDate)} â†’ ${shortDate(leave.endDate)}` : 'Calculating impactâ€¦'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          {canApprove && leave?.status === 'pending' && (
            <Button variant="success" icon={CheckCircle2} loading={approving} onClick={() => onApprove(leave)}>Approve leaveâ€¦</Button>
          )}
        </>
      }
    >
      {loading && !data ? (
        <Loading label="Calculating roster impactâ€¦" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : impact ? (
        <>
          <div className="info-banner">
            <AlertTriangle />
            <span>{impact.summary}</span>
          </div>
          <div className="summary-banner">
            <div className="mini-stat"><b>{impact.assignments}</b><span>Assignments removed</span></div>
            <div className="mini-stat"><b className={impact.gapsCreated ? 'text-danger' : ''}>{impact.gapsCreated}</b><span>Gaps created</span></div>
            <div className="mini-stat"><b>{impact.affectedDates?.length || 0}</b><span>Affected dates</span></div>
            <div className="mini-stat"><b>{impact.affectedProcesses?.length || 0}</b><span>Affected service lines</span></div>
          </div>

          {impact.coverageBefore && impact.coverageAfter && (
            <div className="card panel" style={{ boxShadow: 'none' }}>
              <div className="section-label">Coverage preview</div>
              <div className="kv-list">
                <div className="kv"><span>Before leave</span><span>{impact.coverageBefore.filledShifts}/{impact.coverageBefore.requiredShifts} shifts Â· {pct(impact.coverageBefore.pct)}</span></div>
                <div className="kv"><span>After leave (no backfill)</span><span>{impact.coverageAfter.filledShifts}/{impact.coverageAfter.requiredShifts} shifts Â· {pct(impact.coverageAfter.pct)}</span></div>
              </div>
            </div>
          )}

          {impact.rosters?.length > 0 && (
            <div className="card panel" style={{ boxShadow: 'none' }}>
              <div className="section-label">Rosters touched</div>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Roster</th>
                      <th className="num">Assignments</th>
                      <th className="num">Service lines</th>
                      <th className="num">Gaps created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {impact.rosters.map((row) => (
                      <tr key={`${row.rosterId}-${row.month}`}>
                        <td className="nowrap">{monthLabel(row.month)}</td>
                        <td><Badge tone={ROSTER_TONE[row.status] || 'neutral'} dot>{titleCase(row.status)}{row.version ? ` v${row.version}` : ''}</Badge></td>
                        <td className="num">{row.assignments}</td>
                        <td className="num">{row.processes ?? 'â€”'}</td>
                        <td className="num">{row.gapsCreated ?? 'â€”'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {impact.rosters.some((row) => row.status === 'published') && (
                <div className="info-banner warning">
                  <AlertTriangle />
                  <span>A published roster is affected. The published snapshot stays immutable; a new draft version is needed to backfill the gap.</span>
                </div>
              )}
            </div>
          )}

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Backup suggestions for uncovered processes</div>
            {impact.backups?.length ? (
              <div className="stack-sm">
                {impact.backups.map((backup, index) => (
                  <div key={`${backup.process}-${backup.date}-${index}`} className="backup-row">
                    <span className="code-chip">{backup.process}</span>
                    <span className="muted small">on {backup.date}</span>
                    <span>â†’</span>
                    {backup.candidates.map((candidate) => (
                      <Badge key={candidate.empId} tone="teal">{candidate.name} Â· {candidate.empId}</Badge>
                    ))}
                  </div>
                ))}
                <p className="field-hint">These people are not yet allocated to the process. Allocate them in Resource Allocation, then regenerate or simulate to cover the shift.</p>
              </div>
            ) : (
              <p className="small muted">No unallocated backup candidates matched the affected process requirements (or no process is uncovered).</p>
            )}
          </div>
        </>
      ) : null}
    </Modal>
  );
}

const ROSTER_TONE = { draft: 'warning', validated: 'info', published: 'success', archived: 'neutral' };

function ActionNoteModal({ open, mode, leave, busy, onClose, onConfirm, impactSummary, impactLoading }) {
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) setNote('');
  }, [open, mode, leave?._id]);
  if (!open || !leave) return null;
  const config = {
    approve: { title: 'Approve leave request', icon: CheckCircle2, tone: 'success', label: 'Approve leave', iconTone: 'success' },
    reject: { title: 'Reject leave request', icon: XCircle, tone: 'danger', label: 'Reject leave' },
    cancel: { title: 'Cancel leave request', icon: CalendarOff, tone: 'danger', label: 'Cancel leave' },
  }[mode];
  const Icon = config.icon;
  return (
    <Modal
      open
      onClose={onClose}
      icon={Icon}
      title={config.title}
      subtitle={`${leave.employee?.name || 'Employee'} Â· ${leave.leaveType} Â· ${shortDate(leave.startDate)} â†’ ${shortDate(leave.endDate)} (${leave.days} day${leave.days === 1 ? '' : 's'})`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Back</Button>
          <Button variant={config.tone} loading={busy} onClick={() => onConfirm(note.trim())}>{config.label}</Button>
        </>
      }
    >
      <div className="stack-sm">
        {mode === 'approve' && (
          <div className="impact-preview">
            <div className="section-label">Impact preview</div>
            {impactLoading ? (
              <span className="small muted">Calculating impactâ€¦</span>
            ) : (
              <span className="small" style={{ lineHeight: 1.55 }}>{impactSummary || 'No existing roster assignments are affected.'}</span>
            )}
          </div>
        )}
        {mode === 'approve' && (
          <div className="info-banner warning">
            <AlertTriangle />
            <span>Approval overrides roster entries in the leave window and revalidates affected rosters. Published snapshots stay immutable; any uncovered shifts are reported as critical conflicts afterwards.</span>
          </div>
        )}
        {mode === 'reject' && (
          <p className="small muted">Rejecting closes the request without changing any roster. You can add a short note for the requester.</p>
        )}
        {mode === 'cancel' && (
          <p className="small muted">
            Cancelling marks the leave cancelled and revalidates affected rosters so assignments can be planned again.{leave.leaveType === 'Comp Off' ? ' Any comp-off credit consumed by this leave is returned.' : ''}
          </p>
        )}
        <Field label={mode === 'approve' ? 'Approval note' : 'Decision note'}>
          <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={mode === 'approve' ? 'Optional note for the audit trail' : 'Optional reason'} maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}

function ApprovalResultModal({ result, onClose }) {
  if (!result) return null;
  const conflicts = result.conflicts || [];
  const impact = result.impact;
  return (
    <Modal
      open
      onClose={onClose}
      icon={AlertTriangle}
      title={conflicts.length ? `Leave approved â€” ${conflicts.length} critical conflict${conflicts.length === 1 ? '' : 's'} raised` : 'Leave approved'}
      subtitle={`${result.leave.employee?.name || 'Employee'} Â· ${result.leave.leaveType} Â· ${shortDate(result.leave.startDate)} â†’ ${shortDate(result.leave.endDate)}`}
      size="lg"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      {impact?.summary && (
        <div className={cx('info-banner', conflicts.length ? 'danger' : 'success')}>
          {conflicts.length ? <AlertTriangle /> : <CheckCircle2 />}
          <span>{impact.summary}</span>
        </div>
      )}
      {conflicts.length > 0 ? (
        <div className="stack-sm">
          {conflicts.map((conflict) => (
            <div key={conflict._id} className={cx('conflict-item', conflict.severity)}>
              <div className="conflict-head">
                <Badge tone={SEVERITY_TONES[conflict.severity] || 'danger'} dot>{titleCase(conflict.severity)}</Badge>
                <Badge tone="neutral">{CONFLICT_TYPE_LABELS[conflict.type] || titleCase(conflict.type)}</Badge>
                {conflict.date && <Badge tone="neutral">{conflict.date}</Badge>}
                {conflict.process?.code && <span className="code-chip">{conflict.process.code}</span>}
              </div>
              <div className="conflict-msg">{conflict.message}</div>
              {conflict.suggestion && <div className="conflict-detail">Suggested fix: {conflict.suggestion}</div>}
            </div>
          ))}
          <p className="field-hint">These conflicts are open on the affected roster. Resolve them from the Roster planner â€” for a published month, generate a new draft and backfill before republishing.</p>
        </div>
      ) : (
        <p className="small muted" style={{ lineHeight: 1.6 }}>No critical conflicts were raised in the leave window. Affected rosters were revalidated and the decision is recorded in the audit trail.</p>
      )}
    </Modal>
  );
}

function CompOffModal({ open, employees, onClose, onSaved, onError }) {
  const [form, setForm] = useState({ employee: '', earnedOn: todayStr(), days: 1, expiresOn: '', note: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setForm({ employee: '', earnedOn: todayStr(), days: 1, expiresOn: '', note: '' });
  }, [open]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!form.employee || !form.earnedOn) return onError('Choose an employee and the date the comp-off was earned.');
    if (Number(form.days) < 1) return onError('Comp-off days must be at least 1.');
    setBusy(true);
    try {
      await api.post('/leaves/comp-offs', {
        employee: form.employee,
        earnedOn: form.earnedOn,
        days: Number(form.days),
        expiresOn: form.expiresOn || null,
        note: form.note.trim(),
      });
      onSaved('Comp-off credit added.');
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
      icon={CalendarPlus}
      title="Add comp-off credit"
      subtitle="Comp-off credits are consumed when a Comp Off leave request is approved."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="compoff-form" loading={busy}>Add credit</Button>
        </>
      }
    >
      <form id="compoff-form" className="form-grid" onSubmit={submit}>
        <Field label="Employee" required className="full">
          <Select value={form.employee} onChange={(event) => set('employee', event.target.value)} disabled={busy}>
            <option value="">Choose employee</option>
            {employees.filter((employee) => employee.status === 'active').map((employee) => (
              <option key={employee._id} value={String(employee._id)}>{employee.empId} Â· {employee.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Earned on" required hint="Date the extra work was performed.">
          <Input type="date" value={form.earnedOn} onChange={(event) => set('earnedOn', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Days" required>
          <Input type="number" min={1} max={10} value={form.days} onChange={(event) => set('days', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Expires on" hint="Optional expiry date for the credit.">
          <Input type="date" value={form.expiresOn} onChange={(event) => set('expiresOn', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Note" className="full">
          <Input value={form.note} onChange={(event) => set('note', event.target.value)} placeholder="e.g. Weekend release support" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

function HolidayModal({ open, brands, processes, onClose, onSaved, onError }) {
  const [form, setForm] = useState({ date: '', name: '', scope: 'global', brand: '', process: '', note: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setForm({ date: '', name: '', scope: 'global', brand: '', process: '', note: '' });
  }, [open]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!form.date || !form.name.trim()) return onError('Date and holiday name are required.');
    if (form.scope === 'brand' && !form.brand) return onError('Select a brand for a brand-scoped holiday.');
    if (form.scope === 'process' && !form.process) return onError('Select a process for a process-scoped holiday.');
    setBusy(true);
    try {
      const payload = { date: form.date, name: form.name.trim(), scope: form.scope, note: form.note.trim() };
      if (form.scope === 'brand') payload.brand = form.brand;
      if (form.scope === 'process') payload.process = form.process;
      const result = await api.post('/holidays', payload);
      const flagged = (result.revalidation || []).filter((item) => item.critical > 0).length;
      onSaved(`Holiday â€œ${payload.name}â€ added.${flagged ? ` ${flagged} roster(s) were revalidated with conflicts â€” regenerate the month if needed.` : ''}`);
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
      icon={CalendarDays}
      title="Add public holiday"
      subtitle="Global, brand-scoped and process-scoped holidays are respected wherever the brand or process is configured to close on holidays."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="holiday-form" loading={busy}>Add holiday</Button>
        </>
      }
    >
      <form id="holiday-form" className="form-grid" onSubmit={submit}>
        <Field label="Holiday name" required className="full">
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="e.g. Republic Day" disabled={busy} />
        </Field>
        <Field label="Date" required>
          <Input type="date" value={form.date} onChange={(event) => set('date', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Scope" required>
          <Select value={form.scope} onChange={(event) => setForm((current) => ({ ...current, scope: event.target.value, brand: '', process: '' }))} disabled={busy}>
            <option value="global">Global — all clients & service lines</option>
            <option value="brand">Brand â€” one brand</option>
            <option value="process">Process â€” one process</option>
          </Select>
        </Field>
        {form.scope === 'brand' && (
          <Field label="Brand" required className="full">
            <Select value={form.brand} onChange={(event) => set('brand', event.target.value)} disabled={busy}>
              <option value="">Choose brand</option>
              {brands.map((brand) => <option key={brand._id} value={String(brand._id)}>{brand.name} Â· {brand.code}</option>)}
            </Select>
          </Field>
        )}
        {form.scope === 'process' && (
          <Field label="Service line" required className="full">
            <Select value={form.process} onChange={(event) => set('process', event.target.value)} disabled={busy}>
              <option value="">Choose process</option>
              {processes.map((process) => (
                <option key={process._id} value={String(process._id)}>
                  {process.code} Â· {process.name}{process.brand?.name ? ` (${process.brand.name})` : ''}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Note" className="full">
          <Input value={form.note} onChange={(event) => set('note', event.target.value)} placeholder="Optional note" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

export default function LeavePage() {
  const { isManager } = useAuth();
  const { month, toast } = useUi();
  const [tab, setTab] = useState('requests');
  const [filters, setFilters] = useState({ status: '', q: '', inMonth: false });
  const [leaveFormOpen, setLeaveFormOpen] = useState(false);
  const [impactLeaveId, setImpactLeaveId] = useState('');
  const [action, setAction] = useState({ mode: '', leave: null });
  const [actionBusy, setActionBusy] = useState(false);
  const [approvePreview, setApprovePreview] = useState({ leaveId: '', loading: false, summary: '' });
  const [result, setResult] = useState(null);
  const [compOffOpen, setCompOffOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayRemoving, setHolidayRemoving] = useState(null);
  const [holidayBusy, setHolidayBusy] = useState(false);

  const leavesFetch = useFetch(() => api.get('/leaves'), []);
  const employeesFetch = useFetch(() => api.get('/employees'), []);
  const compOffsFetch = useFetch(() => api.get('/leaves/comp-offs'), []);
  const holidaysFetch = useFetch(() => api.get('/holidays', { month }), [month]);
  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const processesFetch = useFetch(() => api.get('/processes'), []);

  const leaves = leavesFetch.data?.leaves || [];
  const employees = employeesFetch.data?.employees || [];
  const compOffs = compOffsFetch.data?.compOffs || [];
  const holidays = holidaysFetch.data?.holidays || [];
  const brands = brandsFetch.data?.brands || [];
  const processes = processesFetch.data?.processes || [];

  // Load a quick impact summary when opening the approval dialog.
  useEffect(() => {
    if (action.mode !== 'approve' || !action.leave?._id) return undefined;
    let cancelled = false;
    setApprovePreview({ leaveId: action.leave._id, loading: true, summary: '' });
    api
      .get(`/leaves/${action.leave._id}/impact`)
      .then((data) => {
        if (!cancelled) setApprovePreview({ leaveId: action.leave._id, loading: false, summary: data.impact?.summary || '' });
      })
      .catch((error) => {
        if (!cancelled) setApprovePreview({ leaveId: action.leave._id, loading: false, summary: `Could not load impact preview: ${error.message}` });
      });
    return () => {
      cancelled = true;
    };
  }, [action.mode, action.leave?._id]);

  const reloadAll = () => {
    leavesFetch.reload();
    compOffsFetch.reload();
    if (tab === 'holidays') holidaysFetch.reload();
  };

  const filteredLeaves = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return leaves.filter((leave) => {
      if (filters.status && leave.status !== filters.status) return false;
      if (filters.inMonth && !(leave.startDate <= `${month}-31` && leave.endDate >= `${month}-01`)) return false;
      if (needle) {
        const haystack = `${leave.employee?.name || ''} ${leave.employee?.empId || ''} ${leave.employee?.pod?.name || ''} ${leave.leaveType} ${leave.reason || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [leaves, filters, month]);

  const stats = useMemo(() => {
    const pending = leaves.filter((leave) => leave.status === 'pending');
    const approved = leaves.filter((leave) => leave.status === 'approved');
    const inMonth = leaves.filter((leave) => leave.status !== 'rejected' && leave.status !== 'cancelled' && leave.startDate <= `${month}-31` && leave.endDate >= `${month}-01`);
    return {
      pending: pending.length,
      approved: approved.length,
      monthOverlap: inMonth.length,
      compAvailable: compOffs.filter((row) => row.status === 'available').reduce((sum, row) => sum + (row.days || 0), 0),
    };
  }, [leaves, compOffs, month]);

  const openAction = (mode, leave) => setAction({ mode, leave });
  const closeAction = () => {
    setAction({ mode: '', leave: null });
    setApprovePreview({ leaveId: '', loading: false, summary: '' });
  };

  const confirmAction = async (note) => {
    const { mode, leave } = action;
    if (!leave) return;
    setActionBusy(true);
    try {
      if (mode === 'approve') {
        const response = await api.post(`/leaves/${leave._id}/approve`, { note });
        closeAction();
        leavesFetch.reload();
        compOffsFetch.reload();
        if (response.conflicts?.length) {
          setResult(response);
        } else {
          toast.success('Leave approved and affected rosters revalidated with no critical conflicts.');
        }
      } else if (mode === 'reject') {
        await api.post(`/leaves/${leave._id}/reject`, { note });
        closeAction();
        reloadAll();
        toast.success('Leave request rejected.');
      } else if (mode === 'cancel') {
        await api.post(`/leaves/${leave._id}/cancel`, { note });
        closeAction();
        reloadAll();
        toast.success('Leave cancelled and affected rosters revalidated.');
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setActionBusy(false);
    }
  };

  const removeHoliday = async () => {
    if (!holidayRemoving) return;
    setHolidayBusy(true);
    try {
      await api.del(`/holidays/${holidayRemoving._id}`);
      toast.success(`Removed holiday â€œ${holidayRemoving.name}â€. Affected rosters were revalidated.`);
      setHolidayRemoving(null);
      holidaysFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setHolidayBusy(false);
    }
  };

  const loadingLeaves = leavesFetch.loading && !leavesFetch.data;
  const errorLeaves = leavesFetch.error && !leavesFetch.data;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Time off</h1>
          <p className="page-desc">
            Raise and decide leave with an impact preview before approval, track comp-off credits and maintain public holidays. Approving leave revalidates rosters and surfaces every critical conflict in the window.
          </p>
        </div>
        <div className="page-actions">
          <Button icon={CalendarPlus} onClick={() => setLeaveFormOpen(true)}>Raise leave request</Button>
        </div>
      </div>

      <div className="grid grid-4">
        <StatCard label="Pending requests" value={stats.pending} icon={Clock} tone="warning" sub="Waiting for a manager decision" />
        <StatCard label="Approved requests" value={stats.approved} icon={CheckCircle2} tone="success" sub={`${stats.monthOverlap} active overlap ${monthLabel(month)}`} />
        <StatCard label="Available comp-off credits" value={stats.compAvailable} icon={CalendarPlus} tone="purple" sub={`${compOffs.filter((row) => row.status === 'available').length} credit record(s)`} />
        <StatCard label="Holidays in selected month" value={holidays.length} icon={CalendarDays} tone="info" sub={monthLabel(month)} />
      </div>

      <div className="card panel" style={{ gap: 0, paddingBottom: 0 }}>
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { id: 'requests', label: 'Leave requests', icon: CalendarOff, count: leaves.length },
            { id: 'compoffs', label: 'Comp-off ledger', icon: CalendarPlus, count: compOffs.length },
            { id: 'holidays', label: 'Public holidays', icon: CalendarDays, count: holidays.length },
          ]}
        />
      </div>

      {tab === 'requests' && (
        <>
          <div className="card panel">
            <div className="filter-bar">
              <Field label="Search" className="grow">
                <div className="search-input">
                  <Search />
                  <Input placeholder="Employee, pod, reasonâ€¦" value={filters.q} onChange={(event) => setFilters((f) => ({ ...f, q: event.target.value }))} />
                </div>
              </Field>
              <Field label="Status">
                <Select value={filters.status} onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value }))}>
                  <option value="">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </Field>
              <label className="checkbox-row" style={{ paddingBottom: 9 }}>
                <input type="checkbox" className="check" checked={filters.inMonth} onChange={(event) => setFilters((f) => ({ ...f, inMonth: event.target.checked }))} />
                <span>Overlaps {monthLabel(month)}</span>
              </label>
              {(filters.q || filters.status || filters.inMonth) && (
                <Button variant="ghost" size="sm" onClick={() => setFilters({ status: '', q: '', inMonth: false })}>Clear filters</Button>
              )}
            </div>
          </div>

          <Panel title="Leave requests" icon={CalendarOff} subtitle={`${filteredLeaves.length} request${filteredLeaves.length === 1 ? '' : 's'} shown`} flush>
            {loadingLeaves ? (
              <Loading label="Loading leave requestsâ€¦" />
            ) : errorLeaves ? (
              <ErrorState message={errorLeaves} onRetry={leavesFetch.reload} />
            ) : !filteredLeaves.length ? (
              <EmptyState
                icon={CalendarOff}
                title={leaves.length ? 'No leave requests match these filters' : 'No leave requests yet'}
                message={leaves.length ? 'Try clearing a filter or switching off the month overlap toggle.' : 'Raise a request for an employee to get started.'}
                action={<Button icon={CalendarPlus} size="sm" onClick={() => setLeaveFormOpen(true)}>Raise leave request</Button>}
              />
            ) : (
              <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Leave</th>
                      <th>Dates</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Recorded impact</th>
                      <th className="right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeaves.map((leave) => {
                      const pending = leave.status === 'pending';
                      const canCancel = ['pending', 'approved'].includes(leave.status);
                      return (
                        <tr key={leave._id}>
                          <td>
                            <div className="cell-main">{leave.employee?.name || 'Employee'}</div>
                            <div className="cell-sub">
                              {leave.employee?.empId} Â· {leave.employee?.designation || 'â€”'}
                              {leave.employee?.pod?.name ? ` Â· ${leave.employee.pod.name}` : ''}
                            </div>
                          </td>
                          <td className="nowrap"><Badge tone={leave.leaveType === 'Comp Off' ? 'purple' : 'accent'}>{leave.leaveType}</Badge></td>
                          <td className="nowrap small">
                            <div className="strong">{shortDate(leave.startDate)} â†’ {shortDate(leave.endDate)}</div>
                            <div className="cell-sub">{leave.days} day{leave.days === 1 ? '' : 's'}</div>
                          </td>
                          <td className="small" style={{ maxWidth: 210 }}>{leave.reason || <span className="muted">â€”</span>}</td>
                          <td>
                            <Badge tone={LEAVE_STATUS_TONES[leave.status] || 'neutral'} dot>{titleCase(leave.status)}</Badge>
                            {leave.decidedAt && (
                              <div className="cell-sub">{timestamp(leave.decidedAt)}</div>
                            )}
                            {leave.decisionNote && <div className="cell-sub">â€œ{leave.decisionNote}â€</div>}
                          </td>
                          <td className="small" style={{ maxWidth: 230 }}>
                            {leave.impact?.summary ? (
                              <span>{leave.impact.summary}</span>
                            ) : (
                              <span className="muted">Not approved</span>
                            )}
                          </td>
                          <td>
                            <div className="row" style={{ justifyContent: 'flex-end', gap: 5, flexWrap: 'nowrap' }}>
                              <Button variant="ghost" size="sm" icon={Eye} onClick={() => setImpactLeaveId(leave._id)}>Impact</Button>
                              {isManager && pending && (
                                <>
                                  <Button variant="success" size="sm" icon={CheckCircle2} onClick={() => openAction('approve', leave)}>Approve</Button>
                                  <Button variant="danger" size="sm" icon={XCircle} onClick={() => openAction('reject', leave)}>Reject</Button>
                                </>
                              )}
                              {canCancel && (
                                <Button variant="ghost" size="sm" onClick={() => openAction('cancel', leave)}>Cancel</Button>
                              )}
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
        </>
      )}

      {tab === 'compoffs' && (
        <Panel
          title="Comp-off ledger"
          icon={CalendarPlus}
          subtitle="Credits earned for extra work. Approving a Comp Off leave consumes the oldest available credit."
          actions={isManager && <Button size="sm" icon={Plus} onClick={() => setCompOffOpen(true)}>Add comp-off credit</Button>}
          flush
        >
          {compOffsFetch.loading && !compOffsFetch.data ? (
            <Loading label="Loading comp-off ledgerâ€¦" />
          ) : compOffsFetch.error && !compOffsFetch.data ? (
            <ErrorState message={compOffsFetch.error} onRetry={compOffsFetch.reload} />
          ) : !compOffs.length ? (
            <EmptyState icon={CalendarPlus} title="No comp-off credits recorded" message="Managers can add comp-off credits when an employee works an extra day or shift." action={isManager ? <Button size="sm" icon={Plus} onClick={() => setCompOffOpen(true)}>Add comp-off credit</Button> : null} />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Earned on</th>
                    <th>Expires on</th>
                    <th className="num">Days</th>
                    <th>Status</th>
                    <th>Used on</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {compOffs.map((row) => (
                    <tr key={row._id}>
                      <td>
                        <div className="cell-main">{row.employee?.name || 'Employee'}</div>
                        <div className="cell-sub">{row.employee?.empId}{row.employee?.pod?.name ? ` Â· ${row.employee.pod.name}` : ''}</div>
                      </td>
                      <td className="nowrap small">{shortDate(row.earnedOn)}</td>
                      <td className="nowrap small">{row.expiresOn ? shortDate(row.expiresOn) : 'â€”'}</td>
                      <td className="num">{row.days}</td>
                      <td><Badge tone={row.status === 'available' ? 'success' : row.status === 'used' ? 'neutral' : 'warning'} dot>{titleCase(row.status)}</Badge></td>
                      <td className="nowrap small">{row.usedOn ? shortDate(row.usedOn) : 'â€”'}</td>
                      <td className="small muted">{row.note || 'â€”'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'holidays' && (
        <Panel
          title={`Public holidays Â· ${monthLabel(month)}`}
          icon={CalendarDays}
          subtitle="Use the month navigator in the top bar to view another month. Global holidays close every covered brand; scoped holidays affect only their brand or process."
          actions={isManager && <Button size="sm" icon={Plus} onClick={() => setHolidayOpen(true)}>Add holiday</Button>}
          flush
        >
          {holidaysFetch.loading && !holidaysFetch.data ? (
            <Loading label="Loading holidaysâ€¦" />
          ) : holidaysFetch.error && !holidaysFetch.data ? (
            <ErrorState message={holidaysFetch.error} onRetry={holidaysFetch.reload} />
          ) : !holidays.length ? (
            <EmptyState
              icon={CalendarDays}
              title={`No holidays configured for ${monthLabel(month)}`}
              message="Add public holidays so clients and service lines that close on holidays are not scheduled on those days."
              action={isManager ? <Button size="sm" icon={Plus} onClick={() => setHolidayOpen(true)}>Add holiday</Button> : null}
            />
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Holiday</th>
                    <th>Scope</th>
                    <th>Applies to</th>
                    <th>Note</th>
                    {isManager && <th className="right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {holidays.map((holiday) => (
                    <tr key={holiday._id}>
                      <td className="nowrap">
                        <div className="cell-main">{longDate(holiday.date)}</div>
                        <div className="cell-sub mono">{holiday.date}</div>
                      </td>
                      <td className="strong">{holiday.name}</td>
                      <td><Badge tone={holiday.scope === 'global' ? 'info' : holiday.scope === 'brand' ? 'accent' : 'teal'}>{titleCase(holiday.scope)}</Badge></td>
                      <td className="small">
                        {holiday.scope === 'global' && 'All clients and service lines'}
                        {holiday.scope === 'brand' && (holiday.brand ? `${holiday.brand.name} Â· ${holiday.brand.code}` : 'Brand')}
                        {holiday.scope === 'process' && (holiday.process ? `${holiday.process.code} Â· ${holiday.process.name}` : 'Service line')}
                      </td>
                      <td className="small muted">{holiday.note || 'â€”'}</td>
                      {isManager && (
                        <td>
                          <div className="row" style={{ justifyContent: 'flex-end' }}>
                            <Button variant="danger" size="sm" icon={Trash2} onClick={() => setHolidayRemoving(holiday)}>Remove</Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      <LeaveFormModal
        open={leaveFormOpen}
        employees={employees}
        isManager={isManager}
        onClose={() => setLeaveFormOpen(false)}
        onSaved={(message) => {
          setLeaveFormOpen(false);
          toast.success(message);
          setTab('requests');
          leavesFetch.reload();
          compOffsFetch.reload();
        }}
        onError={(message) => toast.error(message)}
      />

      {impactLeaveId && <ImpactModal leaveId={impactLeaveId} onClose={() => setImpactLeaveId('')} canApprove={false} />}

      <ActionNoteModal
        open={Boolean(action.leave)}
        mode={action.mode}
        leave={action.leave}
        busy={actionBusy}
        onClose={closeAction}
        onConfirm={confirmAction}
        impactSummary={approvePreview.summary}
        impactLoading={approvePreview.loading}
      />

      <ApprovalResultModal result={result} onClose={() => setResult(null)} />

      {isManager && (
        <>
          <CompOffModal
            open={compOffOpen}
            employees={employees}
            onClose={() => setCompOffOpen(false)}
            onSaved={(message) => {
              setCompOffOpen(false);
              toast.success(message);
              compOffsFetch.reload();
            }}
            onError={(message) => toast.error(message)}
          />
          <HolidayModal
            open={holidayOpen}
            brands={brands}
            processes={processes}
            onClose={() => setHolidayOpen(false)}
            onSaved={(message) => {
              setHolidayOpen(false);
              toast.success(message);
              holidaysFetch.reload();
            }}
            onError={(message) => toast.error(message)}
          />
          <Modal
            open={Boolean(holidayRemoving)}
            onClose={() => setHolidayRemoving(null)}
            icon={Trash2}
            title={holidayRemoving ? `Remove â€œ${holidayRemoving.name}â€?` : 'Remove holiday'}
            size="sm"
            footer={
              <>
                <Button variant="secondary" onClick={() => setHolidayRemoving(null)}>Cancel</Button>
                <Button variant="danger" loading={holidayBusy} onClick={removeHoliday}>Remove holiday</Button>
              </>
            }
          >
            <p className="small muted" style={{ lineHeight: 1.6 }}>
              Removing this holiday lifts the closure on {holidayRemoving ? longDate(holidayRemoving.date) : 'that date'}. The roster for that month will be revalidated and existing entries remain unchanged until you regenerate or edit them.
            </p>
          </Modal>
        </>
      )}
    </>
  );
}
