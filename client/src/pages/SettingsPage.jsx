import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  UserCog,
  UserRound,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useFetch } from '../hooks/useFetch';
import { cx, initials, timestamp, titleCase } from '../utils/format';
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
  Tabs,
  Textarea,
  Toggle,
} from '../components/ui';

const TIMEZONES = [
  'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'UTC', 'Europe/London',
  'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney',
];

const NUMERIC_FIELDS = [
  { key: 'defaultMaxDailyWorkload', label: 'Default daily capacity (units)', min: 1, max: 24, hint: 'Fallback capacity for employees without their own value.' },
  { key: 'workdayUnits', label: 'Units in a full workday', min: 1, max: 24, hint: 'Used to express capacity and workload in days.' },
  { key: 'minWeeklyOffs', label: 'Minimum weekly offs per week', min: 0, max: 3, hint: 'Planned before assignments so hard rest rules hold.' },
  { key: 'maxConsecutiveWorkingDays', label: 'Max consecutive working days', min: 1, max: 14, hint: 'No employee is scheduled beyond this streak.' },
  { key: 'fairnessTolerancePct', label: 'Fairness tolerance (%)', min: 0, max: 200, hint: 'Allowed spread between the most and least loaded eligible employee.' },
];

function RuleForm({ rules, isManager, onSaved }) {
  const { toast } = useUi();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const resetFromRules = () => {
    if (!rules) return;
    setForm({
      orgName: rules.orgName || '',
      timezone: rules.timezone || 'Asia/Kolkata',
      defaultMaxDailyWorkload: rules.defaultMaxDailyWorkload ?? 8,
      workdayUnits: rules.workdayUnits ?? 4,
      minWeeklyOffs: rules.minWeeklyOffs ?? 1,
      maxConsecutiveWorkingDays: rules.maxConsecutiveWorkingDays ?? 6,
      fairnessTolerancePct: rules.fairnessTolerancePct ?? 25,
      blockPublishOnCritical: Boolean(rules.blockPublishOnCritical),
      requireSkillMatch: Boolean(rules.requireSkillMatch),
      allowMultipleProcessesPerDay: Boolean(rules.allowMultipleProcessesPerDay),
    });
  };

  useEffect(() => {
    resetFromRules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules]);

  if (!form) return null;
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const timezones = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES];

  const submit = async (event) => {
    event.preventDefault();
    if (!form.orgName.trim()) return toast.error('Organisation name is required.');
    for (const field of NUMERIC_FIELDS) {
      const value = Number(form[field.key]);
      if (!Number.isFinite(value) || value < field.min || value > field.max) {
        return toast.error(`${field.label} must be between ${field.min} and ${field.max}.`);
      }
    }
    setBusy(true);
    try {
      const payload = {
        orgName: form.orgName.trim(),
        timezone: form.timezone,
        blockPublishOnCritical: Boolean(form.blockPublishOnCritical),
        requireSkillMatch: Boolean(form.requireSkillMatch),
        allowMultipleProcessesPerDay: Boolean(form.allowMultipleProcessesPerDay),
      };
      for (const field of NUMERIC_FIELDS) payload[field.key] = Number(form[field.key]);
      const result = await api.put('/settings/rules', payload);
      const revalidation = result.revalidation || [];
      const flagged = revalidation.filter((item) => (item.critical || 0) > 0).length;
      onSaved(
        `Operating rules saved.${flagged ? ` ${flagged} open roster(s) were revalidated with new conflicts.` : ''}`
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      <div className="two-col">
        <Panel title="Organisation" icon={Settings2} subtitle="Branding and display timezone used across reports.">
          <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
            <Field label="Organisation name">
              <Input value={form.orgName} onChange={(event) => set('orgName', event.target.value)} disabled={!isManager || busy} />
            </Field>
            <Field label="Timezone" hint="Display only â€” all roster dates are stored as UTC-free calendar strings.">
              <Select value={form.timezone} onChange={(event) => set('timezone', event.target.value)} disabled={!isManager || busy}>
                {timezones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
              </Select>
            </Field>
          </div>
        </Panel>

        <Panel title="Scheduling guardrails" icon={ShieldCheck} subtitle="Hard constraints and fairness settings used by the scheduling engine.">
          <div className="form-grid">
            {NUMERIC_FIELDS.map((field) => (
              <Field key={field.key} label={field.label} hint={field.hint}>
                <Input
                  type="number"
                  min={field.min}
                  max={field.max}
                  value={form[field.key]}
                  onChange={(event) => set(field.key, event.target.value)}
                  disabled={!isManager || busy}
                />
              </Field>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Policy switches" icon={ShieldCheck} subtitle="These toggles change what the engine treats as a hard rule.">
        <div className="stack-sm">
          <div className="row row-between" style={{ gap: 14, padding: '4px 0' }}>
            <div>
              <div className="small strong">Block publishing on critical conflicts</div>
              <div className="field-hint">When on, a roster with critical conflicts cannot be published.</div>
            </div>
            <Toggle checked={form.blockPublishOnCritical} onChange={(value) => set('blockPublishOnCritical', value)} disabled={!isManager || busy} label="Block publishing on critical conflicts" />
          </div>
          <div className="row row-between" style={{ gap: 14, padding: '4px 0' }}>
            <div>
              <div className="small strong">Require skill match</div>
              <div className="field-hint">Only assign employees whose skills overlap the process requirement.</div>
            </div>
            <Toggle checked={form.requireSkillMatch} onChange={(value) => set('requireSkillMatch', value)} disabled={!isManager || busy} label="Require skill match" />
          </div>
          <div className="row row-between" style={{ gap: 14, padding: '4px 0' }}>
            <div>
              <div className="small strong">Allow multiple processes per day</div>
              <div className="field-hint">Let an employee split their daily capacity across more than one process.</div>
            </div>
            <Toggle checked={form.allowMultipleProcessesPerDay} onChange={(value) => set('allowMultipleProcessesPerDay', value)} disabled={!isManager || busy} label="Allow multiple service lines per day" />
          </div>
        </div>
      </Panel>

      {isManager ? (
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" type="button" icon={RefreshCw} onClick={resetFromRules} disabled={busy}>Reset</Button>
          <Button type="submit" icon={Save} loading={busy}>Save operating rules</Button>
        </div>
      ) : (
        <div className="info-banner">
          <ShieldCheck />
          <span>Only managers can change operating rules. You can review the values the engine is currently using.</span>
        </div>
      )}
    </form>
  );
}

function UserFormModal({ open, user, pods, onClose, onSaved, onError }) {
  const editing = Boolean(user?._id || user?.id);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'pod_lead', pod: '', active: true });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        name: user.name || '',
        email: user.email || '',
        password: '',
        role: user.role || 'pod_lead',
        pod: String(user.pod?._id || user.pod || ''),
        active: user.active !== false,
      });
    } else {
      setForm({ name: '', email: '', password: '', role: 'pod_lead', pod: pods[0] ? String(pods[0]._id) : '', active: true });
    }
  }, [open, user, editing, pods]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return onError('Name is required.');
    if (!editing && !form.email.trim()) return onError('Email is required.');
    if (!editing && form.password.length < 8) return onError('Password must be at least 8 characters.');
    if (editing && form.password && form.password.length < 8) return onError('A new password must be at least 8 characters.');
    if (form.role === 'pod_lead' && !form.pod) return onError('Pod lead accounts must be linked to a pod.');
    setBusy(true);
    try {
      if (editing) {
        const payload = { name: form.name.trim(), pod: form.pod || null, active: Boolean(form.active) };
        if (form.password) payload.password = form.password;
        await api.patch(`/settings/users/${user._id || user.id}`, payload);
        onSaved(`Updated ${form.name.trim()}'s account.`);
      } else {
        await api.post('/settings/users', {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password,
          role: form.role,
          pod: form.pod || null,
        });
        onSaved(`Created ${form.role === 'manager' ? 'manager' : 'pod lead'} account for ${form.name.trim()}.`);
      }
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
      icon={editing ? Edit3 : UserCog}
      title={editing ? `Edit ${user?.name || 'user'}` : 'Create user account'}
      subtitle="Accounts carry the role and pod scope used by backend permission checks. Passwords are hashed with bcrypt."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="user-form" loading={busy}>{editing ? 'Save account' : 'Create account'}</Button>
        </>
      }
    >
      <form id="user-form" className="form-grid" onSubmit={submit}>
        <Field label="Full name" required>
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} disabled={busy} />
        </Field>
        <Field label="Email" required={!editing} hint={editing ? 'Email cannot be changed after creation.' : 'Used to sign in.'}>
          <Input type="email" value={form.email} onChange={(event) => set('email', event.target.value)} disabled={busy || editing} />
        </Field>
        <Field label="Role" required>
          <Select value={form.role} onChange={(event) => set('role', event.target.value)} disabled={busy || editing}>
            <option value="pod_lead">Pod lead</option>
            <option value="manager">Manager</option>
          </Select>
        </Field>
        <Field label="Pod" required={form.role === 'pod_lead'} hint={form.role === 'manager' ? 'Managers see the whole organisation.' : 'Scopes every list and roster the account can access.'}>
          <Select value={form.pod} onChange={(event) => set('pod', event.target.value)} disabled={busy}>
            <option value="">{form.role === 'manager' ? 'No pod (organisation-wide)' : 'Choose pod'}</option>
            {pods.map((pod) => <option key={pod._id} value={String(pod._id)}>{pod.name} Â· {pod.code}</option>)}
          </Select>
        </Field>
        <Field label={editing ? 'New password' : 'Password'} required={!editing} hint={editing ? 'Leave blank to keep the current password.' : 'Minimum 8 characters.'} className="full">
          <Input type="password" value={form.password} onChange={(event) => set('password', event.target.value)} placeholder={editing ? 'â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢' : 'At least 8 characters'} disabled={busy} autoComplete="new-password" />
        </Field>
        {editing && (
          <label className="checkbox-row full">
            <input type="checkbox" className="check" checked={form.active} onChange={(event) => set('active', event.target.checked)} disabled={busy} />
            <span>Account active (unchecking blocks sign-in)</span>
          </label>
        )}
      </form>
    </Modal>
  );
}

function UsersTab({ currentUser }) {
  const { toast } = useUi();
  const usersFetch = useFetch(() => api.get('/settings/users'), []);
  const podsFetch = useFetch(() => api.get('/pods'), []);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const users = usersFetch.data?.users || [];
  const pods = podsFetch.data?.pods || [];

  const stats = useMemo(() => ({
    managers: users.filter((user) => user.role === 'manager').length,
    leads: users.filter((user) => user.role === 'pod_lead').length,
    inactive: users.filter((user) => !user.active).length,
  }), [users]);

  const toggleActive = async (user) => {
    try {
      await api.patch(`/settings/users/${user._id}`, { active: !user.active });
      toast.success(`${user.name}'s account was ${user.active ? 'disabled' : 'enabled'}.`);
      usersFetch.reload();
    } catch (error) {
      toast.error(error.message);
    }
  };

  if (usersFetch.loading && !usersFetch.data) return <div className="card"><Loading label="Loading user accountsâ€¦" /></div>;
  if (usersFetch.error && !usersFetch.data) return <div className="card"><ErrorState message={usersFetch.error} onRetry={usersFetch.reload} /></div>;

  return (
    <div className="stack">
      <div className="card panel">
        <div className="row row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 8 }}>
            <Badge tone="accent">{stats.managers} manager{stats.managers === 1 ? '' : 's'}</Badge>
            <Badge tone="info">{stats.leads} pod lead{stats.leads === 1 ? '' : 's'}</Badge>
            <Badge tone="neutral">{stats.inactive} disabled</Badge>
          </div>
          <Button icon={Plus} onClick={() => { setEditing(null); setFormOpen(true); }}>Create user</Button>
        </div>
      </div>

      <Panel title="User accounts" icon={Users} subtitle="Role and pod scope are enforced by the API, not just hidden in the interface" flush>
        {!users.length ? (
          <EmptyState icon={Users} title="No user accounts" message="Create a manager or pod-lead account to grant access." />
        ) : (
          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Pod scope</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isSelf = String(user._id) === String(currentUser?.id);
                  return (
                    <tr key={user._id}>
                      <td>
                        <div className="user-grid-card">
                          <span className="avatar">{initials(user.name)}</span>
                          <div>
                            <div className="cell-main">{user.name}{isSelf && <Badge tone="neutral">You</Badge>}</div>
                            <div className="cell-sub">{user.email}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="role-tag">{user.role === 'manager' ? 'Manager' : 'Pod lead'}</span></td>
                      <td className="small">{user.pod?.name || <span className="muted">Organisation-wide</span>}</td>
                      <td><Badge tone={user.active ? 'success' : 'neutral'} dot>{user.active ? 'Active' : 'Disabled'}</Badge></td>
                      <td className="small muted nowrap">{user.lastLoginAt ? timestamp(user.lastLoginAt) : 'Never'}</td>
                      <td>
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}>
                          <IconButton icon={Edit3} label="Edit account" size="sm" onClick={() => { setEditing(user); setFormOpen(true); }} />
                          <IconButton
                            icon={KeyRound}
                            label={user.active ? 'Disable account' : 'Enable account'}
                            size="sm"
                            variant={user.active ? 'danger' : ''}
                            disabled={isSelf && user.active}
                            onClick={() => toggleActive(user)}
                          />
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

      <UserFormModal
        open={formOpen}
        user={editing}
        pods={pods}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSaved={(message) => {
          toast.success(message);
          setFormOpen(false);
          setEditing(null);
          usersFetch.reload();
        }}
        onError={(message) => toast.error(message)}
      />
    </div>
  );
}

function AccountTab() {
  const { user, logout } = useAuth();
  return (
    <div className="two-col">
      <Panel title="Signed-in account" icon={UserRound}>
        <div className="user-grid-card" style={{ marginBottom: 14 }}>
          <span className="avatar" style={{ width: 44, height: 44, fontSize: 15 }}>{initials(user?.name || '')}</span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{user?.name}</div>
            <div className="small muted">{user?.email}</div>
          </div>
        </div>
        <div className="kv-list">
          <div className="kv"><span>Role</span><span><span className="role-tag">{user?.role === 'manager' ? 'Manager' : 'Pod lead'}</span></span></div>
          <div className="kv"><span>Pod scope</span><span>{user?.podName || 'Organisation-wide'}</span></div>
          <div className="kv"><span>Session</span><span>JWT in an httpOnly cookie Â· 12 hour expiry</span></div>
        </div>
        <Button variant="secondary" icon={LogOut} onClick={logout} style={{ marginTop: 14 }}>Sign out</Button>
      </Panel>

      <Panel title="Access model" icon={ShieldCheck} subtitle="How permissions are enforced in this build">
        <div className="stack-sm">
          <div className="info-banner success">
            <CheckCircle2 />
            <span>Role checks run in backend middleware and services. Hiding a button is cosmetic only.</span>
          </div>
          <div className="kv-list">
            <div className="kv"><span>Managers</span><span>Full organisation access, roster generation, publishing, simulations, rules and users</span></div>
            <div className="kv"><span>Pod leads</span><span>Read and plan within their own pod; can raise suggestions and leave requests, cannot publish or simulate</span></div>
            <div className="kv"><span>Published rosters</span><span>Immutable snapshots â€” edits return 409 and changes create a new draft version</span></div>
            <div className="kv"><span>Audit</span><span>Every mutation writes an AuditLog entry with actor and before/after values</span></div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export default function SettingsPage() {
  const { user, isManager } = useAuth();
  const { toast } = useUi();
  const [tab, setTab] = useState('rules');
  const rulesFetch = useFetch(() => api.get('/settings/rules'), []);

  const tabs = useMemo(() => {
    const items = [{ id: 'rules', label: 'Operating rules', icon: Settings2 }];
    if (isManager) items.push({ id: 'users', label: 'User accounts', icon: UserCog });
    items.push({ id: 'account', label: 'My account', icon: UserRound });
    return items;
  }, [isManager]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-desc">
            Organisation identity, scheduling guardrails and access control. Rules are stored in MongoDB and applied by the scheduling engine on the next generation or revalidation.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone={isManager ? 'accent' : 'neutral'} dot>{isManager ? 'Manager access' : 'Pod lead access'}</Badge>
        </div>
      </div>

      <div className="card panel" style={{ gap: 0, paddingBottom: 0 }}>
        <Tabs tabs={tabs} active={tab} onChange={setTab} />
      </div>

      {tab === 'rules' && (
        rulesFetch.loading && !rulesFetch.data ? (
          <div className="card"><Loading label="Loading operating rulesâ€¦" /></div>
        ) : rulesFetch.error && !rulesFetch.data ? (
          <div className="card"><ErrorState message={rulesFetch.error} onRetry={rulesFetch.reload} /></div>
        ) : (
          <>
            <RuleForm
              rules={rulesFetch.data?.rules}
              isManager={isManager}
              onSaved={(message) => {
                toast.success(message);
                rulesFetch.reload();
              }}
            />
            {rulesFetch.data?.rules && (
              <p className="xsmall muted" style={{ marginTop: 4 }}>
                Last updated {rulesFetch.data.rules.updatedAt ? timestamp(rulesFetch.data.rules.updatedAt) : 'at seed time'}.
              </p>
            )}
          </>
        )
      )}
      {tab === 'users' && isManager && <UsersTab currentUser={user} />}
      {tab === 'account' && <AccountTab />}
    </>
  );
}
