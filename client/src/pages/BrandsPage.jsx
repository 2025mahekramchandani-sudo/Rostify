import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Edit3,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import { WEEKDAYS, cx, shortDate, titleCase, weekdayNames } from '../utils/format';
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
  SegTabs,
  Select,
  Textarea,
} from '../components/ui';

const EMPTY_FORM = {
  code: '',
  name: '',
  description: '',
  resourceModel: 'single',
  priority: 'standard',
  status: 'active',
  operatingDays: [0, 1, 2, 3, 4, 5, 6],
  closedOnPublicHolidays: true,
  coverageNotes: '',
};

const PRIORITY_TONES = { standard: 'neutral', priority: 'info', critical: 'danger' };

function ClientFormModal({ open, brand, onClose, onSaved, onError }) {
  const editing = Boolean(brand?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (brand?._id) {
      setForm({
        code: brand.code || '',
        name: brand.name || '',
        description: brand.description || '',
        resourceModel: brand.resourceModel || 'single',
        priority: brand.priority || 'standard',
        status: brand.status || 'active',
        operatingDays: [...(brand.operatingDays || [0, 1, 2, 3, 4, 5, 6])],
        closedOnPublicHolidays: brand.closedOnPublicHolidays ?? true,
        coverageNotes: brand.coverageNotes || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, brand]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.code.trim() || !form.name.trim()) {
      onError('Client code and name are required.');
      return;
    }
    if (!form.operatingDays.length) {
      onError('Select at least one operating day.');
      return;
    }
    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      resourceModel: form.resourceModel,
      priority: form.priority,
      status: form.status,
      operatingDays: [...form.operatingDays].sort((a, b) => a - b),
      closedOnPublicHolidays: Boolean(form.closedOnPublicHolidays),
      coverageNotes: form.coverageNotes.trim(),
    };
    setBusy(true);
    try {
      const result = editing ? await api.patch(`/brands/${brand._id}`, payload) : await api.post('/brands', payload);
      const revalidation = result.revalidation || [];
      const flagged = revalidation.filter((item) => item.critical > 0).length;
      onSaved(
        `${editing ? 'Updated' : 'Created'} brand ${payload.name}.${flagged ? ` ${flagged} open roster(s) were revalidated with new conflicts.` : ''}`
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
      icon={editing ? Edit3 : ShoppingBag}
      title={editing ? `Edit ${brand?.name || 'brand'}` : 'Add brand'}
      subtitle="Client accounts define the calendar, resource model and coverage rules the planner respects."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="brand-form" loading={busy}>{editing ? 'Save changes' : 'Create client'}</Button>
        </>
      }
    >
      <form id="brand-form" className="form-grid" onSubmit={submit}>
        <div className="form-section-title">Account</div>
        <Field label="Client code" required hint="Short unique code, e.g. B-NEW">
          <Input value={form.code} onChange={(event) => set('code', event.target.value)} placeholder="B-NEW" disabled={busy} />
        </Field>
        <Field label="Client name" required>
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="New Client" disabled={busy} />
        </Field>
        <Field label="Resource model" hint="Single-resource brands rely on one dedicated person; multi-resource brands rotate across a trained pool.">
          <Select value={form.resourceModel} onChange={(event) => set('resourceModel', event.target.value)} disabled={busy}>
            <option value="single">Single resource</option>
            <option value="multi">Multi resource</option>
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={form.priority} onChange={(event) => set('priority', event.target.value)} disabled={busy}>
            <option value="standard">Standard</option>
            <option value="priority">Priority</option>
            <option value="critical">Critical</option>
          </Select>
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(event) => set('status', event.target.value)} disabled={busy}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </Field>
        <Field label="Description" className="full">
          <Textarea value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="What the client does and what work is deliveredâ€¦" disabled={busy} />
        </Field>

        <div className="form-section-title">Operating calendar</div>
        <Field label="Operating days" className="full" hint="The brand is closed on unselected weekdays. Required for single and multi-resource planning.">
          <CheckGroup
            options={WEEKDAYS.map((day) => ({ value: day.value, label: day.label }))}
            value={form.operatingDays}
            onChange={(value) => set('operatingDays', value)}
            disabled={busy}
          />
        </Field>
        <label className="checkbox-row" style={{ alignSelf: 'end', paddingBottom: 9 }}>
          <input type="checkbox" className="check" checked={form.closedOnPublicHolidays} onChange={(event) => set('closedOnPublicHolidays', event.target.checked)} disabled={busy} />
          <span>Closed on public holidays</span>
        </label>
        <Field label="Coverage notes" className="full" hint="Anything a scheduler or pod lead should know about coverage risk.">
          <Textarea value={form.coverageNotes} onChange={(event) => set('coverageNotes', event.target.value)} placeholder="e.g. Two trained backups, no weekend deliveryâ€¦" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

function ClientDetailDrawer({ brandId, isManager, onClose, onEdit, onDeactivate }) {
  const { data, loading, error, reload } = useFetch(() => (brandId ? api.get(`/brands/${brandId}`) : Promise.resolve(null)), [brandId]);
  if (!brandId) return null;
  const brand = data?.brand;
  const allocations = data?.allocations || [];
  return (
    <Drawer
      open
      onClose={onClose}
      icon={ShoppingBag}
      title={
        <>
          {brand?.name || 'Client'}
          {brand && <Badge tone={brand.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(brand.status)}</Badge>}
          {brand && <Badge tone={PRIORITY_TONES[brand.priority] || 'neutral'}>{titleCase(brand.priority)} priority</Badge>}
        </>
      }
      subtitle={brand ? `${brand.code} Â· ${titleCase(brand.resourceModel)} resource model` : 'Loading clientâ€¦'}
      wide
      footer={
        isManager && brand ? (
          <>
            <Button variant="danger" size="sm" icon={Trash2} onClick={() => onDeactivate(brand)} style={{ marginRight: 'auto' }}>
              Deactivate brand
            </Button>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button icon={Edit3} onClick={() => onEdit(brand)}>Edit client</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        )
      }
    >
      {loading && !data ? (
        <Loading label="Loading clientâ€¦" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : brand ? (
        <>
          <div className="summary-banner">
            <div className="mini-stat"><b>{brand.processCount}</b><span>Processes</span></div>
            <div className="mini-stat"><b>{brand.resourceCount}</b><span>Allocated people</span></div>
            <div className="mini-stat"><b>{brand.allocationCount}</b><span>Active allocations</span></div>
            <div className="mini-stat"><b>{titleCase(brand.effectiveModel)}</b><span>Effective model</span></div>
          </div>
          {brand.description && <p className="small muted" style={{ lineHeight: 1.65 }}>{brand.description}</p>}

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Operating calendar</div>
            <div className="kv-list">
              <div className="kv"><span>Calendar summary</span><span>{brand.calendarLabel}</span></div>
              <div className="kv"><span>Operating days</span><span>{weekdayNames(brand.operatingDays).join(', ') || 'â€”'}</span></div>
              <div className="kv"><span>Public holidays</span><span>{brand.closedOnPublicHolidays ? 'Closed on public holidays' : 'Open on public holidays'}</span></div>
              <div className="kv"><span>Configured model</span><span>{titleCase(brand.resourceModel)}</span></div>
              <div className="kv"><span>Effective model</span><span>{titleCase(brand.effectiveModel)} (derived from active allocations)</span></div>
            </div>
            {brand.coverageNotes && <div className="rule-note">{brand.coverageNotes}</div>}
          </div>

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Service lines under this client ({brand.processes?.length || 0})</div>
            {brand.processes?.length ? (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Process</th>
                      <th className="num">Min staffing</th>
                      <th className="num">Units</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {brand.processes.map((process) => (
                      <tr key={process._id}>
                        <td>
                          <div className="cell-main">{process.name}</div>
                          <div className="cell-sub mono">{process.code}</div>
                        </td>
                        <td className="num">{process.minStaffing}</td>
                        <td className="num">{process.workloadUnits}</td>
                        <td><Badge tone={process.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(process.status)}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={Workflow} title="No service lines configured" message="Service lines for this client will appear here once they are configured." />
            )}
          </div>

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Active allocations</div>
            {allocations.length ? (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Process</th>
                      <th className="num">Units</th>
                      <th>Window</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((allocation) => (
                      <tr key={allocation._id}>
                        <td>
                          <div className="cell-main">{allocation.employee?.name || 'â€”'}</div>
                          <div className="cell-sub">{allocation.employee?.empId} Â· {allocation.employee?.designation}</div>
                        </td>
                        <td>
                          <div className="cell-main">{allocation.process?.name}</div>
                          <div className="cell-sub mono">{allocation.process?.code}</div>
                        </td>
                        <td className="num">{allocation.workloadUnits}</td>
                        <td className="small muted nowrap">{allocation.effectiveFrom || 'â€”'} â†’ {allocation.effectiveTo || 'open'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={Users} title="No active allocations" message="Allocate trained employees to the brand's processes from Resource Allocation." />
            )}
          </div>
        </>
      ) : null}
    </Drawer>
  );
}

export default function ClientsPage() {
  const { isManager } = useAuth();
  const { toast } = useUi();
  const [view, setView] = useState('cards');
  const [filters, setFilters] = useState({ q: '', status: '', resourceModel: '', priority: '' });
  const [selectedId, setSelectedId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [busy, setBusy] = useState(false);

  const brandsFetch = useFetch(() => api.get('/brands'), []);
  const brands = brandsFetch.data?.brands || [];

  const filtered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return brands.filter((brand) => {
      if (filters.status && brand.status !== filters.status) return false;
      if (filters.resourceModel && brand.resourceModel !== filters.resourceModel) return false;
      if (filters.priority && brand.priority !== filters.priority) return false;
      if (needle) {
        const haystack = `${brand.name} ${brand.code} ${brand.description || ''} ${(brand.processes || []).map((p) => `${p.code} ${p.name}`).join(' ')}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [brands, filters]);

  const stats = useMemo(() => {
    const active = brands.filter((brand) => brand.status === 'active');
    return {
      total: brands.length,
      active: active.length,
      single: active.filter((brand) => brand.resourceModel === 'single').length,
      multi: active.filter((brand) => brand.resourceModel === 'multi').length,
      processes: active.reduce((sum, brand) => sum + (brand.processCount || 0), 0),
    };
  }, [brands]);

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      const result = await api.del(`/brands/${deactivating._id}`);
      toast.success(result.note || `Deactivated ${deactivating.name}.`);
      setDeactivating(null);
      setSelectedId('');
      brandsFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (brandsFetch.loading && !brandsFetch.data) {
    return (
      <div className="stack">
        <div className="page-head"><div><h1 className="page-title">Clients</h1></div></div>
        <div className="card"><Loading label="Loading clientsâ€¦" /></div>
      </div>
    );
  }
  if (brandsFetch.error && !brandsFetch.data) {
    return <div className="card"><ErrorState message={brandsFetch.error} onRetry={brandsFetch.reload} /></div>;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Clients</h1>
          <p className="page-desc">
            Client accounts with their resource model, priority, operating week and public-holiday policy. Assignments hang off each client.
          </p>
        </div>
        <div className="page-actions">
          {isManager && <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>Add client</Button>}
        </div>
      </div>

      <div className="grid grid-5">
        <div className="card stat-card tone-accent">
          <div className="stat-top"><span className="stat-label">Clients</span><span className="stat-icon"><ShoppingBag /></span></div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-sub">{stats.active} active</div>
        </div>
        <div className="card stat-card tone-info">
          <div className="stat-top"><span className="stat-label">Single resource</span><span className="stat-icon"><Users /></span></div>
          <div className="stat-value">{stats.single}</div>
          <div className="stat-sub">Active clients</div>
        </div>
        <div className="card stat-card tone-teal">
          <div className="stat-top"><span className="stat-label">Multi resource</span><span className="stat-icon"><Users /></span></div>
          <div className="stat-value">{stats.multi}</div>
          <div className="stat-sub">Active clients</div>
        </div>
        <div className="card stat-card tone-purple">
          <div className="stat-top"><span className="stat-label">Service lines</span><span className="stat-icon"><Workflow /></span></div>
          <div className="stat-value">{stats.processes}</div>
          <div className="stat-sub">Across active brands</div>
        </div>
        <div className="card stat-card tone-warning">
          <div className="stat-top"><span className="stat-label">Matching filters</span><span className="stat-icon"><Search /></span></div>
          <div className="stat-value">{filtered.length}</div>
          <div className="stat-sub">of {brands.length} brands</div>
        </div>
      </div>

      <div className="card panel">
        <div className="filter-bar">
          <Field label="Search" className="grow">
            <div className="search-input">
              <Search />
              <Input placeholder="Client, code, processâ€¦" value={filters.q} onChange={(event) => setFilters((f) => ({ ...f, q: event.target.value }))} />
            </div>
          </Field>
          <Field label="Status">
            <Select value={filters.status} onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value }))}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </Field>
          <Field label="Resource model">
            <Select value={filters.resourceModel} onChange={(event) => setFilters((f) => ({ ...f, resourceModel: event.target.value }))}>
              <option value="">All models</option>
              <option value="single">Single resource</option>
              <option value="multi">Multi resource</option>
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={filters.priority} onChange={(event) => setFilters((f) => ({ ...f, priority: event.target.value }))}>
              <option value="">All priorities</option>
              <option value="standard">Standard</option>
              <option value="priority">Priority</option>
              <option value="critical">Critical</option>
            </Select>
          </Field>
          <div className="grow" />
          <SegTabs
            active={view}
            onChange={setView}
            tabs={[
              { id: 'cards', label: 'Cards', icon: LayoutGrid },
              { id: 'table', label: 'Table', icon: List },
            ]}
          />
        </div>
      </div>

      {!filtered.length ? (
        <Panel title="Clients" icon={ShoppingBag}>
          <EmptyState
            icon={ShoppingBag}
            title={brands.length ? 'No brands match these filters' : 'No brands yet'}
            message={brands.length ? 'Try a broader search or clear the filters.' : 'Create a client to start configuring coverage.'}
            action={isManager ? <Button icon={Plus} size="sm" onClick={() => { setEditing(null); setFormOpen(true); }}>Add client</Button> : null}
          />
        </Panel>
      ) : view === 'cards' ? (
        <div className="grid grid-3">
          {filtered.map((brand) => (
            <button key={brand._id} type="button" className="card brand-card" onClick={() => setSelectedId(String(brand._id))}>
              <div className="brand-card-head">
                <div>
                  <div className="pod-code">{brand.code}</div>
                  <div className="brand-name">{brand.name}</div>
                </div>
                <div className="row" style={{ gap: 5 }}>
                  <Badge tone={PRIORITY_TONES[brand.priority] || 'neutral'}>{titleCase(brand.priority)}</Badge>
                  <Badge tone={brand.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(brand.status)}</Badge>
                </div>
              </div>
              <div className="brand-meta">
                <span className="row" style={{ gap: 5 }}><Users size={13} /> {titleCase(brand.resourceModel)} resource</span>
                <span className="row" style={{ gap: 5 }}><CalendarDays size={13} /> {brand.calendarLabel}</span>
              </div>
              <p className="small muted" style={{ lineHeight: 1.55, minHeight: 36 }}>{brand.description || 'No description provided.'}</p>
              <div className="chip-list">
                {(brand.processes || []).slice(0, 5).map((process) => (
                  <span key={process._id} className="code-chip">{process.code}</span>
                ))}
                {(brand.processes?.length || 0) > 5 && <span className="meta-chip">+{brand.processes.length - 5} more</span>}
                {!(brand.processes || []).length && <span className="meta-chip">No service lines yet</span>}
              </div>
              <div className="brand-foot">
                <span><b>{brand.processCount}</b> process{brand.processCount === 1 ? '' : 'es'}</span>
                <span><b>{brand.resourceCount}</b> people</span>
                <span><b>{brand.allocationCount}</b> allocations</span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <Panel title="All brands" icon={ShoppingBag} subtitle={`${filtered.length} brand${filtered.length === 1 ? '' : 's'}`} flush>
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Resource model</th>
                  <th>Priority</th>
                  <th>Calendar</th>
                  <th className="num">Service lines</th>
                  <th className="num">People</th>
                  <th className="num">Allocations</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((brand) => (
                  <tr key={brand._id} className="clickable" onClick={() => setSelectedId(String(brand._id))}>
                    <td>
                      <div className="cell-main">{brand.name}</div>
                      <div className="cell-sub mono">{brand.code}</div>
                    </td>
                    <td>
                      <div className="small">{titleCase(brand.resourceModel)}</div>
                      <div className="cell-sub">Effective: {titleCase(brand.effectiveModel)}</div>
                    </td>
                    <td><Badge tone={PRIORITY_TONES[brand.priority] || 'neutral'}>{titleCase(brand.priority)}</Badge></td>
                    <td className="small">{brand.calendarLabel}</td>
                    <td className="num">{brand.processCount}</td>
                    <td className="num">{brand.resourceCount}</td>
                    <td className="num">{brand.allocationCount}</td>
                    <td><Badge tone={brand.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(brand.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {selectedId && (
        <ClientDetailDrawer
          brandId={selectedId}
          isManager={isManager}
          onClose={() => setSelectedId('')}
          onEdit={(brand) => {
            setEditing(brand);
            setFormOpen(true);
          }}
          onDeactivate={(brand) => setDeactivating(brand)}
        />
      )}

      {isManager && (
        <ClientFormModal
          open={formOpen}
          brand={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(message) => {
            toast.success(message);
            setFormOpen(false);
            setEditing(null);
            setSelectedId('');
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
          title={deactivating ? `Deactivate ${deactivating.name}?` : 'Deactivate brand'}
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeactivating(null)}>Cancel</Button>
              <Button variant="danger" loading={busy} onClick={confirmDeactivate}>Deactivate client</Button>
            </>
          }
        >
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            The brand and its {deactivating?.processCount ?? 0} process{deactivating?.processCount === 1 ? '' : 'es'} will no longer be scheduled in future rosters.
            Open rosters are revalidated; history is preserved.
          </p>
        </Modal>
      )}
    </>
  );
}
