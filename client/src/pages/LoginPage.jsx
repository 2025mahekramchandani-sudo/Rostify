import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  Eye,
  EyeOff,
  FlaskConical,
  LockKeyhole,
  Radar,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { Button, Field, Input } from '../components/ui';

const DEMO_ACCOUNTS = [
  { role: 'Manager', name: 'Meera Raghavan', email: 'manager@pvn.demo', password: 'Manager@123' },
  { role: 'Pod Lead · Alpha', name: 'Aditya Kulkarni', email: 'lead.alpha@pvn.demo', password: 'PodLead@123' },
  { role: 'Pod Lead · Bravo', name: 'Suresh Menon', email: 'lead.bravo@pvn.demo', password: 'PodLead@123' },
];

const FEATURES = [
  { icon: CalendarCheck2, title: 'Deterministic scheduling', text: 'Brand calendars, process staffing and constraints resolved into a balanced roster.' },
  { icon: Radar, title: 'Explainable coverage', text: 'Every gap and conflict carries a plain-language reason and a suggested fix.' },
  { icon: FlaskConical, title: 'What-if simulation', text: 'Test leave, transfers and calendar changes without touching the live roster.' },
  { icon: ShieldCheck, title: 'Role-based governance', text: 'Managers plan and publish; pod leads stay scoped to their own team.' },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const { toast } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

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
      const target = location.state?.from?.pathname || '/';
      navigate(target, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="row" style={{ gap: 12 }}>
          <span className="brand-mark" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <path d="M5 7h14" />
              <path d="M5 12h9" />
              <path d="M5 17h12" />
              <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <div>
            <div className="brand-name" style={{ fontSize: 16 }}>RoStar</div>
            <div className="brand-sub">Workforce OS</div>
          </div>
        </div>

        <div>
          <div className="badge badge-teal badge-lg" style={{ marginBottom: 18 }}>
            <Sparkles size={12} /> Smart Roster Management System
          </div>
          <h1 className="login-title">
            Turn complex client calendars into a roster that <span>simply works.</span>
          </h1>
          <p className="login-lead">
            Plan monthly coverage across pods, brands and processes with a deterministic scheduling engine,
            explainable conflict detection and what-if simulation — built for single and multi-resource accounts.
          </p>
          <div className="login-features">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="login-feature">
                  <Icon />
                  <div>
                    <strong>{feature.title}</strong>
                    {feature.text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="login-hero-foot">
          <span>4 pods · 32 active employees · 18 brands · 36 processes</span>
        </div>
      </section>

      <section className="login-panel">
        <form className="login-card" onSubmit={submit} noValidate>
          <div>
            <h2>Sign in</h2>
            <p className="sub">Use your work account to open the workforce workspace.</p>
          </div>

          {error && (
            <div className="info-banner danger" role="alert">
              <AlertCircle />
              <span>{error}</span>
            </div>
          )}

          <Field label="Work email" htmlFor="login-email" required>
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoFocus
            />
          </Field>

          <Field label="Password" htmlFor="login-password" required>
            <div style={{ position: 'relative' }}>
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                style={{ paddingRight: 40 }}
              />
              <button
                type="button"
                className="icon-btn sm"
                style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </Field>

          <Button type="submit" size="lg" loading={submitting} className="btn-block">
            {submitting ? 'Signing in…' : 'Sign in'}
            {!submitting && <ArrowRight size={16} />}
          </Button>

          <div className="divider" />

          <div>
            <div className="section-label" style={{ marginBottom: 8 }}>
              <LockKeyhole size={12} /> Seeded demo accounts · click to fill
            </div>
            <div className="demo-creds">
              {DEMO_ACCOUNTS.map((account) => (
                <button key={account.email} type="button" className="demo-cred" onClick={() => fillDemo(account)}>
                  <span>
                    <strong>{account.name}</strong>
                    {account.email}
                  </span>
                  <span className="role-tag">{account.role}</span>
                </button>
              ))}
            </div>
            <p className="field-hint" style={{ marginTop: 8 }}>
              Pod leads for Charlie and Delta use <span className="mono">lead.charlie@…</span> and <span className="mono">lead.delta@…</span> with the
              same pod lead password. Credentials are configured through server environment variables.
            </p>
          </div>
        </form>
      </section>
    </div>
  );
}
