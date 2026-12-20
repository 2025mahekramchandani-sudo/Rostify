const { weekday } = require('../utils/dates');

/**
 * Calendar rules.
 * Brand calendar answers "is the brand operating?".
 * Process calendar answers "does this process need staffing?".
 * Effective operating day = brand open AND process day open AND holiday policy satisfied.
 */

function holidayFor(date, { brandId = null, processId = null } = {}, holidays = []) {
  return (
    holidays.find((holiday) => {
      if (holiday.date !== date) return false;
      if (holiday.scope === 'global') return true;
      if (holiday.scope === 'brand') return String(holiday.brand) === String(brandId);
      if (holiday.scope === 'process') return String(holiday.process) === String(processId);
      return false;
    }) || null
  );
}

function isBrandOpen(brand, date, holidays = []) {
  if (!brand || brand.status !== 'active') return false;
  if (!brand.operatingDays.includes(weekday(date))) return false;
  if (brand.closedOnPublicHolidays && holidayFor(date, { brandId: brand._id }, holidays)) return false;
  return true;
}

function isProcessOperating(process, brand, date, holidays = []) {
  if (!process || process.status !== 'active') return false;
  if (!isBrandOpen(brand, date, holidays)) return false;
  if (!process.operatingDays.includes(weekday(date))) return false;
  if (process.closedOnPublicHolidays && holidayFor(date, { brandId: brand?._id, processId: process._id }, holidays)) {
    return false;
  }
  return true;
}

function requiredStaff(process, date) {
  const override = process.minStaffingByDay?.[String(weekday(date))];
  const value = Number(override);
  return Number.isFinite(value) ? Math.max(0, value) : Math.max(0, process.minStaffing || 0);
}

/** A calendar description used by the UI and by conflict explanations. */
function describeCalendar(entity) {
  const days = [...(entity.operatingDays || [])].sort((a, b) => a - b);
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const label = days.length === 7 ? 'All 7 days' : days.map((d) => names[d]).join(', ');
  return `${label}${entity.closedOnPublicHolidays ? ' · closed on public holidays' : ' · open on public holidays'}`;
}

module.exports = {
  holidayFor,
  isBrandOpen,
  isProcessOperating,
  requiredStaff,
  describeCalendar,
};
