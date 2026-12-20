import { useEffect, useState } from 'react';
import {
  Building2,
  Edit3,
  Layers,
  Mail,
  Plus,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import { titleCase } from '../utils/format';
import {
  Badge,
  Button,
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

const EMPTY_FORM = { code: '', name: '', description: '', focus: '', status: 'active', lead: '' };

function PodFormModal({ open, pod, employees, onClose, onSaved, onError }) {
  const editing = Boolean(pod?._id);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (pod?._id) {
      setForm({
        code: pod.code || '',
        name: pod.name || '',
        description: pod.description || '',
        focus: pod.focus || '',
        status: pod.status || 'active',
        lead: String(pod.lead?._id || pod.lead || ''),
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, pod]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.code.trim() || !form.name.trim()) {
      onError('Pod code and name are required.');
      return;
    }
    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      focus: form.focus.trim(),
      status: form.status,
      lead: form.lead || null,
    };
    setBusy(true);
    try {
      if (editing) await api.patch(`/pods/${pod._id}`, payload);
      else await api.post('/pods', payload);
      onSaved(editing ? `Updated pod ${payload.name}.` : `Created pod ${payload.name}.`);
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
      icon={editing ? Edit3 : Building2}
      title={editing ? `Edit ${pod?.name || 'pod'}` : 'Create pod'}
      subtitle="Pods group delivery teams under a lead and own client brands through employee allocations."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="pod-form" loading={busy}>{editing ? 'Save changes' : 'Create pod'}</Button>
        </>
      }
    >
      <form id="pod-form" className="form-grid" onSubmit={submit}>
        <Field label="Pod code" required hint="Short unique code, e.g. ECHO">
          <Input value={form.code} onChange={(event) => set('code', event.target.value)} placeholder="POD-05" disabled={busy} />
        </Field>
        <Field label="Pod name" required>
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="Echo Pod" disabled={busy} />
        </Field>
        <Field label="Pod lead" className="full" hint="Choosing a lead makes that employee the pod lead and moves them into this pod.">
          <Select value={form.lead} onChange={(event) => set('lead', event.target.value)} disabled={busy}>
            <option value="">No lead assigned</option>
            {employees.map((employee) => (
              <option key={employee._id} value={String(employee._id)}>
                {employee.empId} · {employee.name}{employee.pod?.name ? ` (${employee.pod.name})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Focus" hint="What kind of work this pod specialises in">
          <Input value={form.focus} onChange={(event) => set('focus', event.target.value)} placeholder="Financial research & reporting" disabled={busy} />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(event) => set('status', event.target.value)} disabled={busy}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </Field>
        <Field label="Description" className="full">
          <Textarea value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="Remit, clients served and working style…" disabled={busy} />
        </Field>
      </form>
    </Modal>
  );
}

function PodDetailDrawer({ podId, isManager, onClose, onEdit, onDeactivate, onError }) {
  const { data, loading, error, reload } = useFetch(() => (podId ? api.get(`/pods/${podId}`) : Promise.resolve(null)), [podId]);
  if (!podId) return null;
  const pod = data?.pod;
  const employees = data?.employees || [];
  return (
    <Drawer
      open
      onClose={onClose}
      icon={Layers}
      title={
        <>
          {pod?.name || 'Pod'}
          {pod && <Badge tone={pod.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(pod.status)}</Badge>}
        </>
      }
      subtitle={pod ? `${pod.code}${pod.focus ? ` · ${pod.focus}` : ''}` : 'Loading pod…'}
      wide
      footer={
        isManager && pod ? (
          <>
            <Button variant="danger" size="sm" icon={Trash2} onClick={() => onDeactivate(pod)} style={{ marginRight: 'auto' }}>
              Deactivate pod
            </Button>
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button icon={Edit3} onClick={() => onEdit(pod)}>Edit pod</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        )
      }
    >
      {loading && !data ? (
        <Loading label="Loading pod…" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : pod ? (
        <>
          <div className="summary-banner">
            <div className="mini-stat"><b>{pod.activeEmployees}</b><span>Active employees</span></div>
            <div className="mini-stat"><b>{pod.employeesCount}</b><span>Total employees</span></div>
            <div className="mini-stat"><b>{pod.brands?.length || 0}</b><span>Brands served</span></div>
            <div className="mini-stat"><b>{employees.filter((item) => item.isPodLead).length || (pod.lead ? 1 : 0)}</b><span>Pod lead</span></div>
          </div>
          {pod.description && <p className="small muted" style={{ lineHeight: 1.65 }}>{pod.description}</p>}

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Pod lead</div>
            {pod.lead ? (
              <div className="kv-list">
                <div className="kv"><span>Lead employee</span><span>{pod.lead.name}{pod.lead.empId ? ` · ${pod.lead.empId}` : ''}</span></div>
                {pod.lead.designation && <div className="kv"><span>Designation</span><span>{pod.lead.designation}</span></div>}
                {pod.lead.email && <div className="kv"><span>Email</span><span>{pod.lead.email}</span></div>}
                {pod.leadUser && (
                  <div className="kv">
                    <span>Workspace login</span>
                    <span className="row" style={{ gap: 5, justifyContent: 'flex-end' }}>
                      <Mail size={12} /> {pod.leadUser.email}
                      <Badge tone={pod.leadUser.active ? 'success' : 'neutral'}>{pod.leadUser.active ? 'Active' : 'Disabled'}</Badge>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="small muted">No pod lead is assigned yet. Edit the pod to assign one from its active employees.</p>
            )}
          </div>

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Brands served by this pod</div>
            {pod.brands?.length ? (
              <div className="chip-list">
                {pod.brands.map((brand) => (
                  <span key={brand._id} className="meta-chip">
                    <span className="mono">{brand.code}</span> {brand.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="small muted">No active allocation links this pod to a brand yet.</p>
            )}
          </div>

          <div className="card panel" style={{ boxShadow: 'none' }}>
            <div className="section-label">Team members ({employees.length})</div>
            {employees.length ? (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Designation</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((employee) => (
                      <tr key={employee._id}>
                        <td>
                          <div className="cell-main">{employee.name} {employee.isPodLead && <Badge tone="purple">Lead</Badge>}</div>
                          <div className="cell-sub mono">{employee.empId}</div>
                        </td>
                        <td className="small">{employee.designation}</td>
                        <td><Badge tone={employee.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(employee.status)}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={Users} title="No employees in this pod" message="Assign employees to this pod from the Employees module." />
            )}
          </div>
        </>
      ) : null}
    </Drawer>
  );
}

export default function PodsPage() {
  const { isManager } = useAuth();
  const { toast } = useUi();
  const [selectedId, setSelectedId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [busy, setBusy] = useState(false);

  const podsFetch = useFetch(() => api.get('/pods'), []);
  const employeesFetch = useFetch(() => api.get('/employees', { status: 'active' }), []);
  const pods = podsFetch.data?.pods || [];
  const employees = employeesFetch.data?.employees || [];

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    setBusy(true);
    try {
      await api.del(`/pods/${deactivating._id}`);
      toast.success(`Deactivated pod ${deactivating.name}.`);
      setDeactivating(null);
      setSelectedId('');
      podsFetch.reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (podsFetch.loading && !podsFetch.data) {
    return (
      <div className="page-head">
        <div><h1 className="page-title">Pods</h1></div>
        <div className="card" style={{ width: '100%' }}><Loading label="Loading pods…" /></div>
      </div>
    );
  }
  if (podsFetch.error && !podsFetch.data) {
    return (
      <div className="card">
        <ErrorState message={podsFetch.error} onRetry={podsFetch.reload} />
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Pods</h1>
          <p className="page-desc">
            Delivery pods group people under a lead. Each pod shows its active team size, lead and the client brands its members serve.
          </p>
        </div>
        <div className="page-actions">
          {isManager && <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>Create pod</Button>}
        </div>
      </div>

      {!pods.length ? (
        <Panel title="No pods yet" icon={Layers}>
          <EmptyState
            icon={Layers}
            title="Create your first delivery pod"
            message="Pods are the top-level team grouping used for role scoping, scheduling balance and reporting."
            action={isManager ? <Button icon={Plus} onClick={() => setFormOpen(true)}>Create pod</Button> : null}
          />
        </Panel>
      ) : (
        <div className="grid grid-3">
          {pods.map((pod) => (
            <button key={pod._id} type="button" className="card pod-card" onClick={() => setSelectedId(String(pod._id))}>
              <div className="pod-card-head">
                <div>
                  <div className="pod-code">{pod.code}</div>
                  <div className="pod-name">{pod.name}</div>
                  {pod.focus && <div className="pod-focus">{pod.focus}</div>}
                </div>
                <Badge tone={pod.status === 'active' ? 'success' : 'neutral'} dot>{titleCase(pod.status)}</Badge>
              </div>
              <p className="pod-desc">{pod.description || 'No description provided for this pod.'}</p>
              <div className="row small muted" style={{ gap: '5px 12px' }}>
                <span className="row" style={{ gap: 5 }}><UserRound size={13} /> {pod.lead?.name || 'No lead assigned'}</span>
                {pod.leadUser && <span className="row" style={{ gap: 5 }}><Mail size={13} /> {pod.leadUser.email}</span>}
              </div>
              <div className="chip-list">
                {(pod.brands || []).slice(0, 4).map((brand) => (
                  <span key={brand._id} className="meta-chip"><span className="mono">{brand.code}</span> {brand.name}</span>
                ))}
                {(pod.brands?.length || 0) > 4 && <span className="meta-chip">+{pod.brands.length - 4} more</span>}
                {!(pod.brands || []).length && <span className="meta-chip">No brands yet</span>}
              </div>
              <div className="pod-stats">
                <div className="pod-stat"><b>{pod.activeEmployees}</b><span>Active</span></div>
                <div className="pod-stat"><b>{pod.employeesCount}</b><span>People</span></div>
                <div className="pod-stat"><b>{pod.brands?.length || 0}</b><span>Brands</span></div>
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedId && (
        <PodDetailDrawer
          podId={selectedId}
          isManager={isManager}
          onClose={() => setSelectedId('')}
          onEdit={(pod) => {
            setEditing(pod);
            setFormOpen(true);
          }}
          onDeactivate={(pod) => setDeactivating(pod)}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <PodFormModal
          open={formOpen}
          pod={editing}
          employees={employees}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(message) => {
            toast.success(message);
            setFormOpen(false);
            setEditing(null);
            setSelectedId('');
            podsFetch.reload();
            employeesFetch.reload();
          }}
          onError={(message) => toast.error(message)}
        />
      )}

      {isManager && (
        <Modal
          open={Boolean(deactivating)}
          onClose={() => setDeactivating(null)}
          icon={Trash2}
          title={deactivating ? `Deactivate ${deactivating.name}?` : 'Deactivate pod'}
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeactivating(null)}>Cancel</Button>
              <Button variant="danger" loading={busy} onClick={confirmDeactivate}>Deactivate pod</Button>
            </>
          }
        >
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            Pods with active employees cannot be deactivated — move or deactivate those employees first. Historical roster entries and allocations are preserved.
          </p>
        </Modal>
      )}
    </>
  );
}
