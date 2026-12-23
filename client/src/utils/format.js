export const WEEKDAYS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(dateStr) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

function utc(dateStr) {
  const { y, m, d } = parts(dateStr);
  return new Date(Date.UTC(y, m - 1, d));
}

export function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonth() {
  return todayStr().slice(0, 7);
}

export function isMonth(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '');
}

export function isDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '');
}

export function monthLabel(month) {
  if (!isMonth(month)) return month || '';
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function monthShort(month) {
  if (!isMonth(month)) return month || '';
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`;
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthDatesList(month) {
  return Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export function shortDate(dateStr) {
  if (!isDate(dateStr)) return dateStr || '';
  const { y, m, d } = parts(dateStr);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

export function dayNumber(dateStr) {
  return parts(dateStr).d;
}

export function dayLabel(dateStr) {
  if (!isDate(dateStr)) return '';
  return DAY_NAMES[utc(dateStr).getUTCDay()];
}

export function weekdayOf(dateStr) {
  return utc(dateStr).getUTCDay();
}

export function longDate(dateStr) {
  if (!isDate(dateStr)) return dateStr || '';
  const { d } = parts(dateStr);
  return `${DAY_NAMES[utc(dateStr).getUTCDay()]} ${d} ${MONTH_SHORT[parts(dateStr).m - 1]} ${parts(dateStr).y}`;
}

export function weekdayNames(days = []) {
  const set = new Set((days || []).map(Number));
  return WEEKDAYS.filter((day) => set.has(day.value)).map((day) => day.short);
}

function timeAgoFrom(dateValue) {
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const future = diff < 0;
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000);
  if (minutes < 1) return future ? 'in a moment' : 'just now';
  if (minutes < 60) return future ? `in ${minutes}m` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return future ? `in ${hours}h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return future ? `in ${days}d` : `${days}d ago`;
  return timestamp(dateValue);
}

export function timestamp(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const d = String(date.getDate()).padStart(2, '0');
  const mo = MONTH_SHORT[date.getMonth()];
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${mo} ${y}, ${hh}:${mm}`;
}

export { timeAgoFrom as timeAgo };

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function titleCase(value = '') {
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function cx(...values) {
  return values.filter(Boolean).join(' ');
}

export function pct(value) {
  const n = Number(value);
  return Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : '—';
}

/** Parse a comma separated list into trimmed unique tokens. */
export function parseList(text) {
  return [...new Set(String(text || '').split(',').map((item) => item.trim()).filter(Boolean))];
}

export const ENTRY_STATUSES = ['working', 'weekly_off', 'leave', 'holiday', 'unassigned'];

export const ENTRY_STATUS_LABELS = {
  working: 'Working',
  weekly_off: 'Weekly off',
  leave: 'On leave',
  holiday: 'Holiday',
  unassigned: 'Unassigned',
};

export const ENTRY_STATUS_TONES = {
  working: 'accent',
  weekly_off: 'neutral',
  leave: 'danger',
  holiday: 'purple',
  unassigned: 'warning',
};

export const ROSTER_STATUS_TONES = {
  draft: 'warning',
  validated: 'info',
  published: 'success',
  archived: 'neutral',
};

export const LEAVE_STATUS_TONES = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

export const SEVERITY_TONES = {
  critical: 'danger',
  warning: 'warning',
  info: 'info',
};

export const CONFLICT_TYPE_LABELS = {
  inactive_employee: 'Inactive employee',
  leave_conflict: 'Approved leave conflict',
  unavailable_conflict: 'Availability conflict',
  calendar_conflict: 'Brand / process closed',
  missing_allocation: 'Missing allocation',
  skill_mismatch: 'Skill mismatch',
  allocation_expired: 'Allocation outside window',
  capacity_exceeded: 'Daily capacity exceeded',
  rest_violation: 'Consecutive working days',
  weekly_off_gap: 'Weekly off not scheduled',
  no_coverage: 'No coverage',
  coverage_gap: 'Coverage gap',
  load_imbalance: 'Workload imbalance',
  allocation_mismatch: 'Allocation brand mismatch',
};

export const CHART_COLORS = {
  accent: '#6d4aff',
  indigo: '#7c5cff',
  teal: '#0d9488',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#f43f5e',
  purple: '#a855f7',
  info: '#0ea5e9',
  pink: '#ec4899',
  coral: '#fb7185',
  muted: '#7a7898',
  slate: '#94a3b8',
};

export const LEAVE_COLORS = ['#6d4aff', '#0d9488', '#f59e0b', '#ec4899', '#0ea5e9', '#a855f7'];

const AUDIT_ACTION_LABELS = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in attempt',
  'auth.logout': 'Signed out',
  'employee.create': 'Created employee',
  'employee.update': 'Updated employee',
  'employee.deactivate': 'Deactivated employee',
  'employee.availability.set': 'Updated availability',
  'pod.create': 'Created pod',
  'pod.update': 'Updated pod',
  'pod.deactivate': 'Deactivated pod',
  'brand.create': 'Created brand',
  'brand.update': 'Updated brand',
  'brand.deactivate': 'Deactivated brand',
  'process.create': 'Created process',
  'process.update': 'Updated process',
  'process.deactivate': 'Deactivated process',
  'allocation.create': 'Created allocation',
  'allocation.update': 'Updated allocation',
  'allocation.remove': 'Removed allocation',
  'allocation.delete': 'Removed allocation',
  'leave.create': 'Raised leave request',
  'leave.approve': 'Approved leave',
  'leave.reject': 'Rejected leave',
  'leave.cancel': 'Cancelled leave',
  'comp_off.create': 'Added comp-off credit',
  'holiday.create': 'Added public holiday',
  'holiday.delete': 'Removed public holiday',
  'roster.generate': 'Generated roster',
  'roster.validate': 'Validated roster',
  'roster.publish': 'Published roster',
  'roster.entry.change': 'Edited roster entry',
  'roster.entry.remove': 'Removed roster entry',
  'roster.suggestion.create': 'Raised roster suggestion',
  'roster.suggestion.accepted': 'Accepted suggestion',
  'roster.suggestion.rejected': 'Rejected suggestion',
  'conflict.acknowledged': 'Acknowledged conflict',
  'conflict.open': 'Reopened conflict',
  'simulation.create': 'Ran simulation',
  'simulation.apply': 'Applied simulation',
  'simulation.discard': 'Discarded simulation',
  'rules.update': 'Updated operating rules',
  'user.create': 'Created user account',
  'user.update': 'Updated user account',
};

export function auditActionLabel(action = '') {
  if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action];
  return titleCase(String(action).replace(/\./g, ' '));
}

export const SUGGESTION_TYPES = [
  { value: 'swap', label: 'Swap request' },
  { value: 'off', label: 'Weekly off request' },
  { value: 'assignment', label: 'Assignment change' },
  { value: 'coverage', label: 'Coverage concern' },
  { value: 'other', label: 'Other' },
];

export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Comp Off', 'Unpaid Leave'];

export const AUDIT_ENTITY_TYPES = [
  'Roster', 'RosterEntry', 'RosterSuggestion', 'Employee', 'Pod', 'Brand', 'Process',
  'ResourceAllocation', 'LeaveRequest', 'CompOff', 'PublicHoliday', 'ConflictRecord',
  'ScenarioSimulation', 'OperatingRule', 'User',
];

export const SIM_CHANGE_TYPES = [
  { value: 'leave_request', label: 'Leave request', hint: 'Simulate a leave for an employee over a date range.' },
  { value: 'employee_unavailable', label: 'Employee unavailable', hint: 'Mark an employee unavailable over a date range.' },
  { value: 'weekly_off_change', label: 'Weekly off change', hint: 'Move an employee’s preferred weekly off days.' },
  { value: 'transfer', label: 'Pod transfer', hint: 'Move an employee to another pod.' },
  { value: 'allocation_change', label: 'Allocation change', hint: 'Add or remove a process allocation.' },
  { value: 'brand_calendar_change', label: 'Brand calendar change', hint: 'Change a brand’s operating days or holiday policy.' },
  { value: 'min_coverage_change', label: 'Minimum staffing change', hint: 'Change minimum staffing for a process.' },
  { value: 'capacity_change', label: 'Capacity change', hint: 'Change an employee’s daily workload capacity.' },
];
