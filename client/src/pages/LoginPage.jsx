import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { Button, Field, Input } from '../components/ui';

const DEMO_ACCOUNTS = [
  { role: 'Employee', name: 'Riya Sharma', email: 'riya.sharma@rostify.work', password: 'Employee@123' },
  { role: 'Manager', name: 'Meera Raghavan', email: 'manager@rostify.work', password: 'Manager@123' },
  { role: 'Pod Lead', name: 'Aditya Kulkarni', email: 'lead.alpha@rostify.work', password: 'PodLead@123' },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const { toast } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (user) return <Navigate to={user.role === 'employee' ? '/roster' : '/'} replace />;

  const fillDemo = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter both your email and password.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const account = await login(email.trim(), password);
      toast.success(`Welcome back, ${account.name.split(' ')[0]}.`);
      const fallback = account.role === 'employee' ? '/roster' : '/';
      const target = location.state?.from?.pathname || fallback;
      navigate(account.role === 'employee' ? '/roster' : target, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <section className="login-hero">
          <div className="login-brand">
            <span className="brand-mark" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M5 7h14" />
                <path d="M5 12h9" />
                <path d="M5 17h12" />
                <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <span className="brand-name">RostIfy</span>
          </div>

          <p className="eyebrow">Workforce workspace</p>
          <h1 className="login-title">Your schedule, clear and calm.</h1>
          <p className="login-lead">
            Sign in to see your monthly roster, shift details, and day-by-day plan in one place.
          </p>

          <div className="login-points">
            <div className="login-point"><span className="login-point-dot" /><span>Personal monthly roster at a glance</span></div>
            <div className="login-point"><span className="login-point-dot" /><span>Clear working, off, leave and holiday status</span></div>
            <div className="login-point"><span className="login-point-dot" /><span>Simple, secure access for every role</span></div>
          </div>
        </section>

        <section className="login-panel">
          <form className="login-card" onSubmit={submit} noValidate>
            <div className="login-card-head">
              <p className="eyebrow">Welcome back</p>
              <h2>Sign in</h2>
              <p className="sub">Use your work account to continue.</p>
            </div>

            {error && <div className="info-banner danger" role="alert"><span>{error}</span></div>}

            <Field label="Work email" htmlFor="login-email" required>
              <Input id="login-email" type="email" autoComplete="username" placeholder="you@rostify.work" value={email} onChange={(event) => setEmail(event.target.value)} autoFocus />
            </Field>

            <Field label="Password" htmlFor="login-password" required>
              <div style={{ position: 'relative' }}>
                <Input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} style={{ paddingRight: 42 }} />
                <button type="button" className="icon-btn sm ghost" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            <Button type="submit" size="lg" loading={submitting} className="btn-block">
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>

            <div className="divider" />

            <div>
              <div className="section-label" style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <LockKeyhole size={13} /> Demo accounts
              </div>
              <div className="demo-creds">
                {DEMO_ACCOUNTS.map((account) => (
                  <button key={account.email} type="button" className="demo-cred" onClick={() => fillDemo(account)}>
                    <span className="demo-cred-main">
                      <strong>{account.name}</strong>
                      <span>{account.email}</span>
                    </span>
                    <span className="role-tag">{account.role}</span>
                  </button>
                ))}
              </div>
              <p className="field-hint" style={{ marginTop: 10 }}>
                Employees see only their own roster. Managers and pod leads can access planning tools.
              </p>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
