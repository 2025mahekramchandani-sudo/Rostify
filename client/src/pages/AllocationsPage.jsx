import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CalendarRange,
  Edit3,
  Network,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import { titleCase, todayStr } from '../utils/format';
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
  Select,
  Textarea,
} from '../components/ui';

const EMPTY_FORM = {
  employee: '',
  brand: '',
  process: '',
  workloadUnits: 4,
  effectiveFrom: '',
  effectiveTo: '',
  isPrimary: false,
  note: '',
};

function AllocationFormModal({ open, allocation, employees, brands, processes, onClose, onSaved, onError }) {
  const editing = Boolean(allocation?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (allocation?._id) {
      setForm({
        employee: String(allocation.employee?._id || allocation.employee || ''),
        brand: String(allocation.brand?._id || allocation.brand || ''),
        process: String(allocation.process?._id || allocation.process || ''),
        workloadUnits: allocation.workloadUnits ?? 4,
        effectiveFrom: allocation.effectiveFrom || '',
        effectiveTo: allocation.effectiveTo || '',
        isPrimary: Boolean(allocation.isPrimary),
        note: allocation.note || '',
      });
    } else {
      setForm({ ...EMPTY_FORM, effectiveFrom: todayStr() });
    }
  }, [open, allocation]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const activeProcesses = processes.filter((process) => process.status === 'active' && String(process.brand?._id || process.brand) === form.brand);
  const selectedEmployee = employees.find((employee) => String(employee._id) === form.employee);

  const chooseProcess = (processId) => {
    const process = processes.find((item) => String(item._id) === processId);
    setForm((current) => ({
      ...current,
      process: processId,
      workloadUnits: process?.workloadUnits ?? current.workloadUnits,
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.employee || !form.process || !form.brand) {
      onError('Choose an employee, brand and process for the allocation.');
      return;
    }
    if (Number(form.workloadUnits) < 1) {
      onError('Workload units must be at least 1.');
      return;
    }
    if (form.effectiveTo && form.effectiveFrom && form.effectiveTo < form.effectiveFrom) {
      onError('Effective-to date cannot be before effective-from date.');
      return;
    }
    const payload = {
      employee: form.employee,
      brand: form.brand,
      process: form.process,
      workloadUnits: Number(form.workloadUnits),
      effectiveFrom: form.effectiveFrom || '2000-01-01',
      effectiveTo: form.effectiveTo || null,
      isPrimary: Boolean(form.isPrimary),
      note: form.note.trim(),
    };
    setBusy(true);
    try {
      if (editing) await api.patch(`/allocations/${allocation._id}`, payload);
      else await api.post('/allocations', payload);
      onSaved(editing ? 'Allocation updated. Open rosters were revalidated.' : 'Allocation created. Open rosters were revalidated.');
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const availableEmployees = employees.filter((employee) => employee.status === 'active' || String(employee._id) === form.employee);

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={editing ? Edit3 : Network}
      title={editing ? 'Edit allocation' : 'New allocation'}
      subtitle="Allocations are the eligibility bridge: the scheduler can only assign an employee to a process they are actively allocated to."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="allocation-form" loading={busy}>{editing ? 'Save changes' : 'Create allocation'}</Button>
        </>
      }
    >
      <form id="allocation-form" className="form-grid" onSubmit={submit}>
        <Field label="Employee" required className="full" hint={selectedEmployee ? `${selectedEmployee.designation}${selectedEmployee.pod?.name ? ` Â· ${selectedEmployee.pod.name}` : ''} Â· daily capacity ${selectedEmployee.maxDailyWorkload} units` : 'Choose who receives the process allocation.'}>
          <Select value={form.employee} onChange={(event) => set('employee', event.target.value)} disabled={busy}>
            <option value="">Choose employee</option>
            {availableEmployees.map((employee) => (
              <option key={employee._id} value={String(employee._id)}>
                {employee.empId} Â· {employee.name}{employee.pod?.name ? ` (${employee.pod.name})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Brand" required>
          <Select
            value={form.brand}
            onChange={(event) => setForm((current) => ({ ...current, brand: event.target.value, process: '' }))}
            disabled={busy}
          >
            <option value="">Choose brand</option>
            {brands.filter((brand) => brand.status === 'active' || String(brand._id) === form.brand).map((brand) => (
              <option key={brand._id} value={String(brand._id)}>{brand.name} Â· {brand.code}</option>
            ))}
          </Select>
        </Field>
        <Field label="Service line" required hint={form.brand && !activeProcesses.length ? 'This client has no active service lines.' : 'Only active service lines belonging to the client are listed.'}>
          <Select value={form.process} onChange={(event) => chooseProcess(event.target.value)} disabled={busy || !form.brand} required>
            <option value="">{form.brand ? 'Choose process' : 'Choose a brand first'}</option>
            {activeProcesses.map((process) => (
              <option key={process._id} value={String(process._id)}>{process.code} Â· {process.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Workload units" required hint="Must not exceed the employee's daily capacity.">
          <Input type="number" min={1} max={selectedEmployee?.maxDailyWorkload || 24} value={form.workloadUnits} onChange={(event) => set('workloadUnits', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Effective from" hint="Allocation covers dates from this day onward.">
          <Input type="date" value={form.effectiveFrom} onChange={(event) => set('effectiveFrom', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Effective to" hint="Leave blank for an open-ended allocation.">
          <Input type="date" value={form.effectiveTo} onChange={(event) => set('effectiveTo', event.target.value)} disabled={busy} />
        </Field>
        <label className="checkbox-row" style={{ alignSelf: 'end', paddingBottom: 9 }}>
          <input type="checkbox" className="check" checked={form.isPrimary} onChange={(event) => set('isPrimary', event.target.checked)} disabled={busy} />
          <span>Primary allocation for this employee</span>
        </label>
        <Field label="Note" className="full">
          <Textarea value={form.note} onChange={(event) => set('note', event.target.value)} placeholder="Training status, handover notes, backup arrangementâ€¦" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

export default function AllocationsPage() {
  const { isManager } = useAuth();
  const { toast } = useUi();
  const [filters, setFilters] = useState({ q: '', pod: '', brand: '', process: '', status: 'all' });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const allocationsFetch = useFetch(() => api.get('/allocations', { status: 'all' }), []);
  const employeesFetch = useFetch(() => api.get('/employees'), []);
  const podsFetch = useFetch(() => api.get('/pods'), []);
  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const processesFetch = useFetch(() => api.get('/processes'), []);

  const allocations = allocationsFetch.data?.allocations || [];
  const employees = employeesFetch.data?.employees || [];
  const pods = podsFetch.data?.pods || [];
  const brands = brandsFetch.data?.brands || [];
  const processes = processesFetch.data?.processes || [];

  const podByEmployee = useMemo(() => {
    const map = new Map();
    for (const employee of employees) map.set(String(employee._id), String(employee.pod?._id || employee.pod || ''));
    return map;
  }, [employees]);

  const filtered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return allocations.filter((allocation) => {
      if (filters.status !== 'all' && allocation.status !== filters.status) return false;
      if (filters.brand && String(allocation.brand?._id || allocation.brand || '') !== filters.brand) return false;
      if (filters.process && String(allocation.process?._id || allocation.process || '') !== filters.process) return false;
      if (filters.pod && podByEmployee.get(String(allocation.employee?._id || '')) !== filters.pod) return false;
      if (needle) {
        const haystack = `${allocation.employee?.name || ''} ${allocation.employee?.empId || ''} ${allocation.employee?.designation || ''} ${allocation.brand?.name || ''} ${allocation.process?.code || ''} ${allocation.process?.name || ''} ${allocation.note || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [allocations, filters, podByEmployee]);

  const stats = useMemo(() => {
    const active = allocations.filter((item) => item.status === 'active');
    return {
      total: allocations.length,
      active: active.length,
      people: new Set(active.map((item) => String(item.employee?._id || item.employee))).size,
      brands: new Set(active.map((item) => String(item.brand?._id || item.brand))).size,
      units: active.reduce((sum, item) => sum + (item.workloadUnits || 0), 0),
    };
  }, [allocations]);

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await api.del(`/allocations/${removing._id}`);
      toast.success(`Removed ${removing.employee?.name || 'employee'} from ${removing.process?.code || 'process'}. Open rosters were revalidated.`);
      setRemoving(null);
      allocationsFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const loading = (allocationsFetch.loading && !allocationsFetch.data) || (employeesFetch.loading && !employeesFetch.data) || (brandsFetch.loading && !brandsFetch.data) || (processesFetch.loading && !processesFetch.data);
  const error = allocationsFetch.error || employeesFetch.error || brandsFetch.error || processesFetch.error;

  if (loading) {
    return (
      <div className="stack">
        <div className="page-head"><div><h1 className="page-title">Assignments</h1></div></div>
        <div className="card"><Loading label="Loading allocationsâ€¦" /></div>
      </div>
    );
  }
  if (error && !allocationsFetch.data) {
    return (
      <div className="card">
        <ErrorState message={error} onRetry={() => { allocationsFetch.reload(); employeesFetch.reload(); brandsFetch.reload(); processesFetch.reload(); }} />
      </div>
    );
  }

  const brandProcessOptions = processes.filter((process) => !filters.brand || String(process.brand?._id || process.brand) === filters.brand);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Assignments</h1>
          <p className="page-desc">
            Map trained people to client service lines with workload units and effective dates. The scheduler only assigns people to service lines with an active allocation covering the date.
          </p>
        </div>
        <div className="page-actions">
          {isManager && (
            <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>
              New allocation
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-5">
        <div className="card stat-card tone-accent">
          <div className="stat-top"><span className="stat-label">Active allocations</span><span className="stat-icon"><Network /></span></div>
          <div className="stat-value">{stats.active}</div>
          <div className="stat-sub">{stats.total} records including removed</div>
        </div>
        <div className="card stat-card tone-teal">
          <div className="stat-top"><span className="stat-label">People allocated</span><span className="stat-icon"><UserCheck /></span></div>
          <div className="stat-value">{stats.people}</div>
          <div className="stat-sub">Distinct employees with active allocations</div>
        </div>
        <div className="card stat-card tone-info">
          <div className="stat-top"><span className="stat-label">Brands covered</span><span className="stat-icon"><Briefcase /></span></div>
          <div className="stat-value">{stats.brands}</div>
          <div className="stat-sub">Distinct brands with active allocations</div>
        </div>
        <div className="card stat-card tone-purple">
          <div className="stat-top"><span className="stat-label">Allocated workload units</span><span className="stat-icon"><CalendarRange /></span></div>
          <div className="stat-value">{stats.units}</div>
          <div className="stat-sub">Sum across active allocations</div>
        </div>
        <div className="card stat-card tone-warning">
          <div className="stat-top"><span className="stat-label">Matching filters</span><span className="stat-icon"><Search /></span></div>
          <div className="stat-value">{filtered.length}</div>
          <div className="stat-sub">of {allocations.length} allocations</div>
        </div>
      </div>

      <div className="card panel">
        <div className="filter-bar">
          <Field label="Search" className="grow">
            <div className="search-input">
              <Search />
              <Input placeholder="Employee, brand, process, noteâ€¦" value={filters.q} onChange={(event) => setFilters((f) => ({ ...f, q: event.target.value }))} />
            </div>
          </Field>
          <Field label="Pod">
            <Select value={filters.pod} onChange={(event) => setFilters((f) => ({ ...f, pod: event.target.value }))}>
              <option value="">All pods</option>
              {pods.map((pod) => (
                <option key={pod._id} value={String(pod._id)}>{pod.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Brand">
            <Select value={filters.brand} onChange={(event) => setFilters((f) => ({ ...f, brand: event.target.value, process: '' }))}>
              <option value="">All brands</option>
              {brands.map((brand) => (
                <option key={brand._id} value={String(brand._id)}>{brand.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Service line">
            <Select value={filters.process} onChange={(event) => setFilters((f) => ({ ...f, process: event.target.value }))}>
              <option value="">All service lines</option>
              {brandProcessOptions.map((process) => (
                <option key={process._id} value={String(process._id)}>{process.code} Â· {process.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={filters.status} onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value }))}>
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
          {(filters.q || filters.pod || filters.brand || filters.process || filters.status !== 'all') && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({ q: '', pod: '', brand: '', process: '', status: 'all' })}>Clear filters</Button>
          )}
        </div>
      </div>

      <Panel title="Allocations" icon={Network} subtitle={`${filtered.length} allocation${filtered.length === 1 ? '' : 's'} shown`} flush>
        {!filtered.length ? (
          <EmptyState
            icon={Network}
            title={allocations.length ? 'No allocations match these filters' : 'No allocations yet'}
            message={
              allocations.length
                ? 'Try clearing a filter to see more allocations.'
                : 'Allocate an employee to a process so the scheduling engine can assign them to shifts.'
            }
            action={isManager ? <Button icon={Plus} size="sm" onClick={() => { setEditing(null); setFormOpen(true); }}>New allocation</Button> : null}
          />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Brand</th>
                  <th>Service line</th>
                  <th className="num">Units</th>
                  <th>Effective window</th>
                  <th>Flags</th>
                  <th>Status</th>
                  {isManager && <th className="right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((allocation) => {
                  const master = employees.find((employee) => String(employee._id) === String(allocation.employee?._id));
                  return (
                    <tr key={allocation._id}>
                      <td>
                        <div className="cell-main">{allocation.employee?.name || 'â€”'}</div>
                        <div className="cell-sub">
                          {allocation.employee?.empId} Â· {allocation.employee?.designation || 'â€”'}
                          {master?.pod?.name ? ` Â· ${master.pod.name}` : ''}
                        </div>
                      </td>
                      <td>
                        <div className="small">{allocation.brand?.name || 'â€”'}</div>
                        <div className="cell-sub mono">{allocation.brand?.code}</div>
                      </td>
                      <td>
                        <div className="cell-main">{allocation.process?.name || 'â€”'}</div>
                        <div className="cell-sub mono">{allocation.process?.code}</div>
                      </td>
                      <td className="num">{allocation.workloadUnits}</td>
                      <td className="small nowrap muted">
                        {allocation.effectiveFrom || 'â€”'} â†’ {allocation.effectiveTo || 'open'}
                      </td>
                      <td>
                        <div className="chip-list">
                          {allocation.isPrimary && <Badge tone="accent">Primary</Badge>}
                          {allocation.note && <span className="meta-chip" title={allocation.note}>Note</span>}
                          {!allocation.isPrimary && !allocation.note && <span className="muted small">â€”</span>}
                        </div>
                      </td>
                      <td><Badge tone={allocation.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(allocation.status)}</Badge></td>
                      {isManager && (
                        <td>
                          <div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}>
                            <IconButton icon={Edit3} label="Edit allocation" size="sm" onClick={() => { setEditing(allocation); setFormOpen(true); }} />
                            <IconButton icon={Trash2} label="Remove allocation" size="sm" variant="danger" onClick={() => setRemoving(allocation)} />
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {isManager && (
        <AllocationFormModal
          open={formOpen}
          allocation={editing}
          employees={employees}
          brands={brands}
          processes={processes}
          onClose={() => { setFormOpen(false); setEditing(null); }}
          onSaved={(message) => {
            toast.success(message);
            setFormOpen(false);
            setEditing(null);
            allocationsFetch.reload();
            employeesFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <Modal
          open={Boolean(removing)}
          onClose={() => setRemoving(null)}
          icon={Trash2}
          title="Remove this allocation?"
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button variant="danger" loading={busy} onClick={confirmRemove}>Remove allocation</Button>
            </>
          }
        >
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            {removing ? `${removing.employee?.name || 'This employee'} will lose their allocation to ${removing.brand?.name || 'the brand'} / ${removing.process?.code || 'the process'}. ` : ''}
            The scheduler will stop assigning them there on future runs. Open rosters are revalidated immediately and any existing assignments outside the allocation will be flagged.
          </p>
        </Modal>
      )}
    </>
  );
}
