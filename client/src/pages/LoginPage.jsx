import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  Eye,
  EyeOff,
  CalendarOff,
  LockKeyhole,
  LogIn,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import BrandMark from '../components/BrandMark';
import { Button, Field, Input } from '../components/ui';

const DEMO_ACCOUNTS = [
  { role: 'Employee', tone: 'teal', name: 'Riya Sharma', email: 'riya.sharma@rostify.work', password: 'Employee@123' },
  { role: 'Manager', tone: 'violet', name: 'Meera Raghavan', email: 'manager@rostify.work', password: 'Manager@123' },
  { role: 'Pod Lead', tone: 'amber', name: 'Aditya Kulkarni', email: 'lead.alpha@rostify.work', password: 'PodLead@123' },
];

const FEATURES = [
  { icon: CalendarRange, title: 'Colour-coded monthly roster', text: 'Working, off, leave and holiday days at a glance.' },
  { icon: Sparkles, title: 'Clear coverage signals', text: 'Spot gaps early and know exactly what needs attention.' },
  { icon: CalendarOff, title: 'Leave requests in one place', text: 'Raise, review and track time away without losing coverage.' },
  { icon: ShieldCheck, title: 'Role-aware access', text: 'Managers plan, pod leads focus, employees see their month.' },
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
  const [activeDemo, setActiveDemo] = useState('');

  if (user) return <Navigate to={user.role === 'employee' ? '/roster' : '/'} replace />;

  const fillDemo = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setActiveDemo(account.email);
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
          <div className="login-hero-main">
            <div className="login-brand">
              <BrandMark size={24} />
              <span className="brand-name">RostIfy</span>
              <span className="brand-pill">Workforce OS</span>
            </div>

            <p className="login-eyebrow"><Sparkles size={14} /> Smarter monthly planning</p>
            <h1 className="login-title">Rosters that <span>click into place.</span></h1>
            <p className="login-lead">
              Plan coverage with confidence, catch gaps early, and give everyone a clear, colourful view of their month — all in one friendly workspace.
            </p>

            <div className="login-features">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div className="login-feature" key={feature.title}>
                    <span className="login-feature-icon"><Icon /></span>
                    <div>
                      <strong>{feature.title}</strong>
                      <span>{feature.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="login-hero-foot">
            <span><span className="hero-dot dot-teal" /> Clear schedules</span>
            <span><span className="hero-dot dot-amber" /> Explainable coverage</span>
            <span><span className="hero-dot dot-pink" /> Secure by role</span>
          </div>
        </section>

        <section className="login-panel">
          <form className="login-card" onSubmit={submit} noValidate>
            <div className="login-card-head">
              <span className="login-card-icon" aria-hidden="true"><LockKeyhole size={19} /></span>
              <div>
                <p className="eyebrow">Welcome back</p>
                <h2>Sign in to RostIfy</h2>
                <p className="sub">Use your work account to continue.</p>
              </div>
            </div>

            {error && <div className="info-banner danger" role="alert"><span>{error}</span></div>}

            <Field label="Work email" htmlFor="login-email" required>
              <Input id="login-email" type="email" autoComplete="username" placeholder="you@rostify.work" value={email} onChange={(event) => { setEmail(event.target.value); setActiveDemo(''); }} autoFocus />
            </Field>

            <Field label="Password" htmlFor="login-password" required>
              <div style={{ position: 'relative' }}>
                <Input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => { setPassword(event.target.value); setActiveDemo(''); }} style={{ paddingRight: 42 }} />
                <button type="button" className="icon-btn sm ghost" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>

            <Button type="submit" size="lg" icon={LogIn} loading={submitting} className="btn-block">
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>

            <div className="login-divider"><span>or explore with a demo account</span></div>

            <div>
              <div className="section-label login-demo-label">
                <span><Wand2 size={13} /> Demo accounts</span>
                <span className="demo-hint">Tap a card to fill the form</span>
              </div>
              <div className="demo-creds">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    className={`demo-cred${activeDemo === account.email ? ' active' : ''}`}
                    onClick={() => fillDemo(account)}
                    aria-pressed={activeDemo === account.email}
                  >
                    <span className="demo-cred-main">
                      <strong>{account.name}</strong>
                      <span>{account.email}</span>
                    </span>
                    <span className="demo-cred-side">
                      <span className={`role-tag role-${account.tone}`}>{account.role}</span>
                      <ArrowRight size={15} className="demo-cred-arrow" />
                    </span>
                  </button>
                ))}
              </div>
              <p className="field-hint" style={{ marginTop: 12 }}>
                Employees see only their own roster. Managers and pod leads can access planning tools.
              </p>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
