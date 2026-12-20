import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CalendarDays,
  Clock,
  Edit3,
  Plus,
  Search,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import { WEEKDAYS, parseList, titleCase, weekdayNames } from '../utils/format';
import {
  Badge,
  Button,
  CheckGroup,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  Panel,
  Select,
  Textarea,
} from '../components/ui';

const EMPTY_FORM = {
  brand: '',
  code: '',
  name: '',
  description: '',
  status: 'active',
  operatingDays: [0, 1, 2, 3, 4, 5, 6],
  closedOnPublicHolidays: true,
  minStaffing: 1,
  workloadUnits: 4,
  shiftStart: '',
  shiftEnd: '',
  sla: '',
  skillsRequired: '',
  minStaffingByDay: {},
};

function ProcessFormModal({ open, process, brands, onClose, onSaved, onError }) {
  const editing = Boolean(process?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (process?._id) {
      setForm({
        brand: String(process.brand?._id || process.brand || ''),
        code: process.code || '',
        name: process.name || '',
        description: process.description || '',
        status: process.status || 'active',
        operatingDays: [...(process.operatingDays || [0, 1, 2, 3, 4, 5, 6])],
        closedOnPublicHolidays: process.closedOnPublicHolidays ?? true,
        minStaffing: process.minStaffing ?? 1,
        workloadUnits: process.workloadUnits ?? 4,
        shiftStart: process.shiftStart || '',
        shiftEnd: process.shiftEnd || '',
        sla: process.sla || '',
        skillsRequired: (process.skillsRequired || []).join(', '),
        minStaffingByDay: { ...(process.minStaffingByDay || {}) },
      });
    } else {
      setForm({ ...EMPTY_FORM, brand: brands[0] ? String(brands[0]._id) : '' });
    }
  }, [open, process, brands]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setDay = (day, value) => {
    setForm((current) => {
      const next = { ...current.minStaffingByDay };
      if (value === '') delete next[String(day)];
      else next[String(day)] = value;
      return { ...current, minStaffingByDay: next };
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.brand) return onError('Choose a brand for this process.');
    if (!form.code.trim() || !form.name.trim()) return onError('Process code and name are required.');
    if (!form.operatingDays.length) return onError('Select at least one operating day.');
    if ((form.shiftStart && !form.shiftEnd) || (!form.shiftStart && form.shiftEnd)) {
      return onError('Provide both shift start and shift end, or leave both empty.');
    }
    const minStaffingByDay = {};
    for (const [key, value] of Object.entries(form.minStaffingByDay)) {
      if (value !== '' && value !== null && value !== undefined) minStaffingByDay[key] = Number(value);
    }
    const payload = {
      brand: form.brand,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      status: form.status,
      operatingDays: [...form.operatingDays].sort((a, b) => a - b),
      closedOnPublicHolidays: Boolean(form.closedOnPublicHolidays),
      minStaffing: Number(form.minStaffing),
      workloadUnits: Number(form.workloadUnits),
      shiftStart: form.shiftStart,
      shiftEnd: form.shiftEnd,
      sla: form.sla.trim(),
      skillsRequired: parseList(form.skillsRequired),
      minStaffingByDay,
    };
    setBusy(true);
    try {
      const result = editing ? await api.patch(`/processes/${process._id}`, payload) : await api.post('/processes', payload);
      const flagged = (result.revalidation || []).filter((item) => item.critical > 0).length;
      onSaved(`${editing ? 'Updated' : 'Created'} process ${payload.code}.${flagged ? ` ${flagged} open roster(s) now need attention.` : ''}`);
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
      icon={editing ? Edit3 : Workflow}
      title={editing ? `Edit ${process?.code || 'process'} · ${process?.name || ''}` : 'Add process'}
      subtitle="Each required shift is staffed by an allocated, eligible employee unless the process or brand calendar is closed."
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="process-form" loading={busy}>{editing ? 'Save changes' : 'Create process'}</Button>
        </>
      }
    >
      <form id="process-form" className="form-grid" onSubmit={submit}>
        <div className="form-section-title">Classification</div>
        <Field label="Brand" required>
          <Select value={form.brand} onChange={(event) => set('brand', event.target.value)} disabled={busy}>
            <option value="">Choose brand</option>
            {brands.map((brand) => (
              <option key={brand._id} value={String(brand._id)}>{brand.name} · {brand.code}</option>
            ))}
          </Select>
        </Field>
        <Field label="Process code" required hint="Unique within the brand, e.g. CS">
          <Input value={form.code} onChange={(event) => set('code', event.target.value)} placeholder="CS" disabled={busy} />
        </Field>
        <Field label="Process name" required>
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="Customer Support" disabled={busy} />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(event) => set('status', event.target.value)} disabled={busy}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </Field>
        <Field label="Description" className="full">
          <Textarea value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="What this process delivers for the brand…" disabled={busy} />
        </Field>

        <div className="form-section-title">Staffing & workload</div>
        <Field label="Minimum staffing per operating day" required hint="Required headcount on days without a day-specific override (0–20).">
          <Input type="number" min={0} max={20} value={form.minStaffing} onChange={(event) => set('minStaffing', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Workload units per assignment" required hint="Units this process consumes from an employee's daily capacity (1–24).">
          <Input type="number" min={1} max={24} value={form.workloadUnits} onChange={(event) => set('workloadUnits', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Required skills" className="full" hint="Comma separated, e.g. Excel, Quality Check. When skill matching is enabled, at least one must overlap.">
          <Input value={form.skillsRequired} onChange={(event) => set('skillsRequired', event.target.value)} placeholder="Excel, Communication" disabled={busy} />
        </Field>
        <Field label="Shift start" hint="24h HH:mm; leave both empty if not fixed.">
          <Input type="time" value={form.shiftStart} onChange={(event) => set('shiftStart', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Shift end">
          <Input type="time" value={form.shiftEnd} onChange={(event) => set('shiftEnd', event.target.value)} disabled={busy} />
        </Field>
        <Field label="SLA / delivery note" className="full">
          <Input value={form.sla} onChange={(event) => set('sla', event.target.value)} placeholder="e.g. 24-hour turnaround on all customer queries" disabled={busy} />
        </Field>

        <div className="form-section-title">Operating calendar</div>
        <Field label="Operating days" className="full" hint="Days this process runs. Effective days also require the brand to be open.">
          <CheckGroup options={WEEKDAYS.map((day) => ({ value: day.value, label: day.label }))} value={form.operatingDays} onChange={(value) => set('operatingDays', value)} disabled={busy} />
        </Field>
        <label className="checkbox-row" style={{ alignSelf: 'end', paddingBottom: 9 }}>
          <input type="checkbox" className="check" checked={form.closedOnPublicHolidays} onChange={(event) => set('closedOnPublicHolidays', event.target.checked)} disabled={busy} />
          <span>Closed on public holidays</span>
        </label>
        <div className="form-section-title">Optional day-specific minimum staffing (blank = default)</div>
        <div className="check-group full">
          {WEEKDAYS.map((day) => (
            <Field key={day.value} label={day.label} style={{ minWidth: 96 }}>
              <Input
                type="number"
                min={0}
                max={20}
                placeholder="—"
                value={form.minStaffingByDay[String(day.value)] ?? ''}
                onChange={(event) => setDay(day.value, event.target.value)}
                disabled={busy}
              />
            </Field>
          ))}
        </div>
      </form>
    </Modal>
  );
}

function ProcessDetailDrawer({ processId, isManager, onClose, onEdit, onDeactivate }) {
  const { data, loading, error, reload } = useFetch(() => (processId ? api.get(`/processes/${processId}`) : Promise.resolve(null)), [processId]);
  if (!processId) return null;
  const process = data?.process;
  const allocations = data?.allocations || [];
  return (
    <Drawer
      open
      onClose={onClose}
      icon={Workflow}
      title={
        <>
          {process ? `${process.code} · ${process.name}` : 'Process'}
          {process && <Badge tone={process.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(process.status)}</Badge>}
        </>
      }
      subtitle={process ? `${process.brand?.name || 'Brand'} · ${process.brand?.code || ''}` : 'Loading process…'}
      wide
      footer={
        isManager && process ? (
          <>
            <Button variant="danger" size="sm" icon={Trash2} onClick={() => onDeactivate(process)} style={{ marginRight: 'auto' }}>Deactivate process</Button>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button icon={Edit3} onClick={() => onEdit(process)}>Edit process</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        )
      }
    >
      {loading && !data ? (
        <Loading label="Loading process…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : process ? (
        <>
          <div className="summary-banner">
            <div className="mini-stat"><b>{process.minStaffing}</b><span>Min staffing</span></div>
            <div className="mini-stat"><b>{process.workloadUnits}</b><span>Units / shift</span></div>
            <div className="mini-stat"><b>{process.allocatedCount}</b><span>Allocated people</span></div>
            <div className="mini-stat"><b>{process.totalAssignments}</b><span>Total assignments</span></div>
          </div>
          {process.description && <p className="small muted" style={{ lineHeight: 1.65 }}>{process.description}</p>}

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Rules & calendar</div>
            <div className="kv-list">
              <div className="kv"><span>Calendar summary</span><span>{process.calendarLabel}</span></div>
              <div className="kv"><span>Process operating days</span><span>{weekdayNames(process.operatingDays).join(', ') || '—'}</span></div>
              <div className="kv"><span>Effective days (with brand)</span><span>{weekdayNames(process.effectiveDays).join(', ') || 'None — brand closed'}</span></div>
              <div className="kv"><span>Holiday policy</span><span>{process.closedOnPublicHolidays ? 'Closed on public holidays' : 'Open on public holidays'}</span></div>
              <div className="kv"><span>Brand holiday policy</span><span>{process.brandClosedOnHolidays ? 'Brand closed on holidays' : 'Brand open on holidays'}</span></div>
              <div className="kv"><span>Required skills</span><span>{process.skillsRequired?.length ? process.skillsRequired.join(', ') : 'None'}</span></div>
              <div className="kv"><span>Shift</span><span>{process.shiftStart && process.shiftEnd ? `${process.shiftStart} – ${process.shiftEnd}` : 'Not fixed'}</span></div>
              {process.sla && <div className="kv"><span>SLA</span><span>{process.sla}</span></div>}
            </div>
          </div>

          {Object.keys(process.minStaffingByDay || {}).length > 0 && (
            <div className="card panel" style={{ boxShadow: 'none' }}>
              <div className="section-label">Day-specific minimum staffing overrides</div>
              <div className="chip-list">
                {Object.entries(process.minStaffingByDay)
                  .sort((a, b) => Number(a[0]) - Number(b[0]))
                  .map(([day, value]) => (
                    <span key={day} className="meta-chip">{WEEKDAYS[Number(day)]?.label || day}: <b>{value}</b></span>
                  ))}
              </div>
            </div>
          )}

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Allocations ({allocations.length})</div>
            {allocations.length ? (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Designation</th>
                      <th className="num">Units</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((allocation) => (
                      <tr key={allocation._id}>
                        <td>
                          <div className="cell-main">{allocation.employee?.name || '—'}</div>
                          <div className="cell-sub mono">{allocation.employee?.empId}</div>
                        </td>
                        <td className="small">{allocation.employee?.designation || '—'}</td>
                        <td className="num">{allocation.workloadUnits}</td>
                        <td><Badge tone={allocation.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(allocation.status)}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={Users} title="Nobody allocated yet" message="Allocate trained employees to this process so the scheduler can cover its shifts." />
            )}
          </div>
        </>
      ) : null}
    </Drawer>
  );
}

export default function ProcessesPage() {
  const { isManager } = useAuth();
  const { toast } = useUi();
  const [filters, setFilters] = useState({ q: '', brand: '', status: '' });
  const [selectedId, setSelectedId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [busy, setBusy] = useState(false);

  const processesFetch = useFetch(() => api.get('/processes'), []);
  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const processes = processesFetch.data?.processes || [];
  const brands = brandsFetch.data?.brands || [];

  const filtered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return processes.filter((process) => {
      if (filters.brand && String(process.brand?._id || process.brand) !== filters.brand) return false;
      if (filters.status && process.status !== filters.status) return false;
      if (needle) {
        const haystack = `${process.code} ${process.name} ${process.brand?.name || ''} ${(process.skillsRequired || []).join(' ')}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [processes, filters]);

  const stats = useMemo(() => {
    const active = processes.filter((item) => item.status === 'active');
    return {
      total: processes.length,
      active: active.length,
      shifts: active.reduce((sum, item) => sum + (item.minStaffing || 0), 0),
      unallocated: active.filter((item) => !item.allocatedCount).length,
    };
  }, [processes]);

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await api.del(`/processes/${deactivating._id}`);
      toast.success(`Deactivated ${deactivating.code} · ${deactivating.name}. Open rosters were revalidated.`);
      setDeactivating(null);
      setSelectedId('');
      processesFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  if ((processesFetch.loading && !processesFetch.data) || (brandsFetch.loading && !brandsFetch.data)) {
    return (
      <div className="stack">
        <div className="page-head"><div><h1 className="page-title">Processes</h1></div></div>
        <div className="card"><Loading label="Loading processes…" /></div>
      </div>
    );
  }
  if ((processesFetch.error && !processesFetch.data) || (brandsFetch.error && !brandsFetch.data)) {
    return <div className="card"><ErrorState message={processesFetch.error || brandsFetch.error} onRetry={() => { processesFetch.reload(); brandsFetch.reload(); }} /></div>;
  }

  const brandOptions = brands.filter((brand) => brand.status === 'active' || String(brand._id) === String(editing?.brand?._id || editing?.brand));

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Processes</h1>
          <p className="page-desc">
            Delivery processes under each brand with daily minimum staffing, workload units, required skills and their own operating calendar that is intersected with the brand calendar.
          </p>
        </div>
        <div className="page-actions">
          {isManager && <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }} disabled={!brands.length}>Add process</Button>}
        </div>
      </div>

      <div className="grid grid-4">
        <div className="card stat-card tone-accent">
          <div className="stat-top"><span className="stat-label">Processes</span><span className="stat-icon"><Workflow /></span></div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-sub">{stats.active} active</div>
        </div>
        <div className="card stat-card tone-teal">
          <div className="stat-top"><span className="stat-label">Daily required shifts</span><span className="stat-icon"><Briefcase /></span></div>
          <div className="stat-value">{stats.shifts}</div>
          <div className="stat-sub">Minimum staffing summed across active processes</div>
        </div>
        <div className="card stat-card tone-warning">
          <div className="stat-top"><span className="stat-label">Without allocations</span><span className="stat-icon"><Users /></span></div>
          <div className="stat-value">{stats.unallocated}</div>
          <div className="stat-sub">Active processes with no trained person</div>
        </div>
        <div className="card stat-card tone-info">
          <div className="stat-top"><span className="stat-label">Matching filters</span><span className="stat-icon"><Search /></span></div>
          <div className="stat-value">{filtered.length}</div>
          <div className="stat-sub">of {processes.length} processes</div>
        </div>
      </div>

      <div className="card panel">
        <div className="filter-bar">
          <Field label="Search" className="grow">
            <div className="search-input">
              <Search />
              <Input placeholder="Process, code, brand or skill…" value={filters.q} onChange={(event) => setFilters((f) => ({ ...f, q: event.target.value }))} />
            </div>
          </Field>
          <Field label="Brand">
            <Select value={filters.brand} onChange={(event) => setFilters((f) => ({ ...f, brand: event.target.value }))}>
              <option value="">All brands</option>
              {brands.map((brand) => (
                <option key={brand._id} value={String(brand._id)}>{brand.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={filters.status} onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value }))}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
          {(filters.q || filters.brand || filters.status) && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({ q: '', brand: '', status: '' })}>Clear filters</Button>
          )}
        </div>
      </div>

      <Panel title="Process catalogue" icon={Workflow} subtitle={`${filtered.length} process${filtered.length === 1 ? '' : 'es'} shown`} flush>
        {!filtered.length ? (
          <EmptyState
            icon={Workflow}
            title={processes.length ? 'No processes match these filters' : 'No processes configured'}
            message={processes.length ? 'Try clearing a filter.' : 'Create a process under a brand to define its staffing requirement.'}
            action={isManager && brands.length ? <Button icon={Plus} size="sm" onClick={() => { setEditing(null); setFormOpen(true); }}>Add process</Button> : null}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Process</th>
                  <th>Brand</th>
                  <th>Calendar</th>
                  <th className="num">Min staffing</th>
                  <th className="num">Units</th>
                  <th>Skills</th>
                  <th className="num">People</th>
                  <th className="num">Assignments</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((process) => (
                  <tr key={process._id} className="clickable" onClick={() => setSelectedId(String(process._id))}>
                    <td>
                      <div className="cell-main">{process.name}</div>
                      <div className="cell-sub mono">{process.code}</div>
                    </td>
                    <td className="small">
                      <div>{process.brand?.name || '—'}</div>
                      <div className="cell-sub mono">{process.brand?.code}</div>
                    </td>
                    <td className="small" style={{ maxWidth: 220 }}>
                      <div className="row" style={{ gap: 5 }}>
                        <CalendarDays size={12} className="muted" />
                        <span>{process.calendarLabel}</span>
                      </div>
                    </td>
                    <td className="num">{process.minStaffing}</td>
                    <td className="num">{process.workloadUnits}</td>
                    <td>
                      {process.skillsRequired?.length ? (
                        <div className="chip-list">
                          {process.skillsRequired.map((skill) => <span key={skill} className="meta-chip">{skill}</span>)}
                        </div>
                      ) : (
                        <span className="muted small">Any</span>
                      )}
                    </td>
                    <td className="num">
                      {process.allocatedCount ? process.allocatedCount : <Badge tone="warning">0</Badge>}
                    </td>
                    <td className="num">{process.totalAssignments}</td>
                    <td><Badge tone={process.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(process.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {selectedId && (
        <ProcessDetailDrawer
          processId={selectedId}
          isManager={isManager}
          onClose={() => setSelectedId('')}
          onEdit={(process) => { setEditing(process); setFormOpen(true); }}
          onDeactivate={(process) => setDeactivating(process)}
        />
      )}

      {isManager && (
        <ProcessFormModal
          open={formOpen}
          process={editing}
          brands={brandOptions}
          onClose={() => { setFormOpen(false); setEditing(null); }}
          onSaved={(message) => {
            toast.success(message);
            setFormOpen(false);
            setEditing(null);
            setSelectedId('');
            processesFetch.reload();
            brandsFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <Modal
          open={Boolean(deactivating)}
          onClose={() => setDeactivating(null)}
          icon={Trash2}
          title={deactivating ? `Deactivate ${deactivating.code}?` : 'Deactivate process'}
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeactivating(null)}>Cancel</Button>
              <Button variant="danger" loading={busy} onClick={confirmDeactivate}>Deactivate process</Button>
            </>
          }
        >
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            The process will no longer be scheduled in future rosters. Historical entries stay intact, and open rosters are revalidated — existing assignments to this process will be flagged.
          </p>
        </Modal>
      )}
    </>
  );
}
