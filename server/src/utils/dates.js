/**
 * All roster dates are plain calendar strings: "YYYY-MM-DD".
 * Day math uses UTC so the host timezone never shifts a date.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateStr(value) {
  return typeof value === 'string' && DATE_RE.test(value);
}

function parse(dateStr) {
  if (!isDateStr(dateStr)) throw new Error(`Invalid date: ${dateStr}`);
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function format(date) {
  return date.toISOString().slice(0, 10);
}

function todayStr() {
  return format(new Date());
}

function addDays(dateStr, days) {
  const d = parse(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return format(d);
}

function weekday(dateStr) {
  return parse(dateStr).getUTCDay();
}

function diffDays(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}

function datesBetween(start, end) {
  const out = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 4000) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

function monthDates(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Invalid month: ${month}`);
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

function monthRange(month) {
  const dates = monthDates(month);
  return { start: dates[0], end: dates[dates.length - 1], dates };
}

function monthOf(dateStr) {
  return dateStr.slice(0, 7);
}

function isoWeekKey(dateStr) {
  const d = parse(dateStr);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function overlap(startA, endA, startB, endB) {
  return startA <= endB && startB <= endA;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function weekdayName(index) {
  return WEEKDAY_NAMES[index] || '';
}

function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function shortDate(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${new Date(Date.UTC(2000, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}`;
}

module.exports = {
  isDateStr,
  parse,
  format,
  todayStr,
  addDays,
  weekday,
  diffDays,
  datesBetween,
  monthDates,
  monthRange,
  monthOf,
  isoWeekKey,
  overlap,
  weekdayName,
  monthLabel,
  shortDate,
};
