import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { useUi } from '../../context/UiContext';
import { cx } from '../../utils/format';

/* ------------------------------------------------------------------ Buttons */

export function Button({ variant = 'primary', size = 'md', icon: Icon, loading = false, children, className, disabled, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={cx('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, !children && 'btn-icon-only', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="spin" size={15} style={{ animation: 'spin 0.8s linear infinite' }} /> : Icon ? <Icon /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, variant = '', size = '', className, ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('icon-btn', variant, size, className)} {...rest}>
      <Icon />
    </button>
  );
}

/* ------------------------------------------------------------------ Surfaces */

export function Card({ className, children, ...rest }) {
  return (
    <div className={cx('card', className)} {...rest}>
      {children}
    </div>
  );
}

export function Panel({ title, subtitle, icon: Icon, actions, children, className, bodyClassName, flush = false }) {
  return (
    <section className={cx('card', 'panel', flush && 'panel-flush', className)}>
      {(title || actions) && (
        <header className="panel-head">
          <div>
            {title && (
              <h3 className="panel-title">
                {Icon && <Icon />}
                {title}
              </h3>
            )}
            {subtitle && <p className="panel-sub">{subtitle}</p>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </header>
      )}
      <div className={cx('panel-body', bodyClassName)}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ Badges */

export function Badge({ tone = 'neutral', dot = false, children, className }) {
  return (
    <span className={cx('badge', `badge-${tone}`, className)}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Form controls */

export function Field({ label, hint, error, required, children, className, htmlFor }) {
  return (
    <div className={cx('field', className)}>
      {label && (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="req">*</span>}
        </label>
      )}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Input({ className, ...rest }) {
  return <input className={cx('input', className)} {...rest} />;
}

export function Select({ className, children, ...rest }) {
  return (
    <select className={cx('select', className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }) {
  return <textarea className={cx('textarea', className)} {...rest} />;
}

export function Checkbox({ label, className, ...rest }) {
  return (
    <label className={cx('checkbox-row', className)}>
      <input type="checkbox" className="check" {...rest} />
      <span>{label}</span>
    </label>
  );
}

export function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cx('switch', checked && 'on')}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function CheckGroup({ options, value = [], onChange, disabled = false }) {
  const selected = new Set(value);
  const toggle = (optionValue) => {
    if (disabled) return;
    const next = new Set(selected);
    if (next.has(optionValue)) next.delete(optionValue);
    else next.add(optionValue);
    onChange(options.map((option) => option.value).filter((item) => next.has(item)));
  };
  return (
    <div className="check-group">
      {options.map((option) => (
        <label key={String(option.value)} className={cx('check-chip', selected.has(option.value) && 'on')}>
          <input
            type="checkbox"
            checked={selected.has(option.value)}
            disabled={disabled}
            onChange={() => toggle(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Tabs */

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={cx('tab', active === tab.id && 'active')}
            onClick={() => onChange(tab.id)}
          >
            {Icon && <Icon />}
            {tab.label}
            {tab.count !== undefined && <span className="count">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SegTabs({ tabs, active, onChange, className }) {
  return (
    <div className={cx('seg-tabs', className)} role="tablist">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            className={cx('seg-tab', active === tab.id && 'active')}
            onClick={() => onChange(tab.id)}
            title={tab.title}
          >
            {Icon && <Icon />}
            {tab.label}
            {tab.count !== undefined && <span className="count">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Overlays */

function useOverlay(open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);
}

export function Modal({ open, onClose, title, subtitle, icon: Icon, size = 'md', footer, children }) {
  useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <div className={cx('modal', size !== 'md' && `modal-${size}`)} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Dialog'}>
        <div className="modal-head">
          <div>
            <h3 className="modal-title">
              {Icon && <Icon size={17} />}
              {title}
            </h3>
            {subtitle && <p className="modal-sub">{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Drawer({ open, onClose, title, subtitle, icon: Icon, wide = false, footer, children }) {
  useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="overlay drawer-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <aside className={cx('drawer', wide && 'drawer-wide')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Details'}>
        <div className="drawer-head">
          <div>
            <h3 className="drawer-title">
              {Icon && <Icon size={18} />}
              {title}
            </h3>
            {subtitle && <p className="drawer-sub">{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ States */

export function EmptyState({ icon: Icon, title, message, action, children }) {
  return (
    <div className="empty">
      {Icon && (
        <div className="empty-icon">
          <Icon />
        </div>
      )}
      {title && <div className="empty-title">{title}</div>}
      {message && <div className="empty-text">{message}</div>}
      {(action || children) && <div className="empty-actions">{action || children}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="loading-block">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="Something went wrong"
      message={message || 'Unable to load this data.'}
      action={
        onRetry && (
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>
            Try again
          </Button>
        )
      }
    />
  );
}

/* ------------------------------------------------------------------ Data display */

export function StatCard({ label, value, sub, icon: Icon, tone = 'accent', foot, children }) {
  return (
    <div className={cx('card', 'stat-card', `tone-${tone}`)}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className="stat-icon">
            <Icon />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      {sub !== undefined && <div className="stat-sub">{sub}</div>}
      {foot && <div className="stat-foot">{foot}</div>}
      {children}
    </div>
  );
}

export function ProgressBar({ value, tone }) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(width)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('progress-fill', tone)} style={{ width: `${width}%` }} />
    </div>
  );
}

export function ProgressRow({ value, tone, label }) {
  return (
    <div className="progress-row">
      <ProgressBar value={value} tone={tone} />
      <span className="mono">{label ?? `${Math.round(Number(value) || 0)}%`}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Toasts */

export function Toasts() {
  const { toasts, dismissToast } = useUi();
  const icons = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };
  if (!toasts.length) return null;
  return createPortal(
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = icons[toast.tone] || Info;
        return (
          <div key={toast.id} className={cx('toast', toast.tone)}>
            <Icon />
            <div className="toast-msg">{toast.message}</div>
            <IconButton icon={X} label="Dismiss" size="sm" onClick={() => dismissToast(toast.id)} />
          </div>
        );
      })}
    </div>,
    document.body
  );
}
