const { isProcessOperating, requiredStaff } = require('./calendar.service');
const { isOnLeave, availabilityOverride, allocationOn } = require('./context.service');

/**
 * An assignment only counts towards coverage when the employee is genuinely able to
 * cover that process on that date: active, allocated, not on leave, not unavailable
 * and (when skill matching is enforced) holding the required skills.
 */
function countsForCoverage(ctx, employeeId, process, date) {
  const employee = ctx.employeeById.get(String(employeeId));
  if (!employee || employee.status !== 'active') return false;
  if (!allocationOn(ctx, employeeId, process._id, date)) return false;
  if (isOnLeave(ctx, employeeId, date)) return false;
  const override = availabilityOverride(ctx, employeeId, date);
  if (override && override.available === false) return false;
  if (ctx.rules?.requireSkillMatch) {
    const required = (process.skillsRequired || []).map((skill) => skill.toLowerCase());
    if (required.length) {
      const owned = (employee.skills || []).map((skill) => skill.toLowerCase());
      if (!required.every((skill) => owned.includes(skill))) return false;
    }
  }
  return true;
}

/**
 * Coverage is always computed from eligible, available employees that are actually
 * assigned — never from the number of allocation records.
 */
function buildCoverage(ctx, entries, dates = ctx.dates) {
  const dateSet = new Set(dates);
  const assignedByProcessDate = new Map();

  for (const entry of entries) {
    if (entry.status !== 'working' || !entry.process) continue;
    if (!dateSet.has(entry.date)) continue;
    const key = `${entry.process}|${entry.date}`;
    if (!assignedByProcessDate.has(key)) assignedByProcessDate.set(key, new Set());
    assignedByProcessDate.get(key).add(String(entry.employee));
  }

  const processes = [];
  const brands = new Map();
  const days = new Map();

  for (const process of ctx.processes) {
    if (process.status !== 'active') continue;
    const brand = ctx.brandById.get(String(process.brand));
    if (!brand || brand.status !== 'active') continue;

    const processDays = [];
    let processRequired = 0;
    let processFilled = 0;
    let processGaps = 0;

    for (const date of dates) {
      if (!dateSet.has(date)) continue;
      const operating = isProcessOperating(process, brand, date, ctx.holidays);
      if (!operating) {
        processDays.push({ date, status: 'closed', required: 0, assigned: 0 });
        continue;
      }
      const required = requiredStaff(process, date);
      const assigned = [...(assignedByProcessDate.get(`${process._id}|${date}`) || [])].filter((employeeId) =>
        countsForCoverage(ctx, employeeId, process, date)
      ).length;
      const status = assigned === 0 ? 'none' : assigned < required ? 'understaffed' : 'adequate';
      processDays.push({ date, status, required, assigned });

      processRequired += required;
      processFilled += Math.min(assigned, required);
      processGaps += Math.max(0, required - assigned);

      const dayKey = date;
      if (!days.has(dayKey)) days.set(dayKey, { date, required: 0, assigned: 0 });
      const day = days.get(dayKey);
      day.required += required;
      day.assigned += Math.min(assigned, required);

      if (!brands.has(String(brand._id))) {
        brands.set(String(brand._id), {
          brandId: String(brand._id),
          brandCode: brand.code,
          brandName: brand.name,
          required: 0,
          filled: 0,
          gaps: 0,
          processes: 0,
        });
      }
      const brandRow = brands.get(String(brand._id));
      brandRow.required += required;
      brandRow.filled += Math.min(assigned, required);
      brandRow.gaps += Math.max(0, required - assigned);
    }

    const row = {
      processId: String(process._id),
      processCode: process.code,
      processName: process.name,
      brandId: String(brand._id),
      brandCode: brand.code,
      brandName: brand.name,
      required: processRequired,
      filled: processFilled,
      gaps: processGaps,
      pct: processRequired ? Math.round((processFilled / processRequired) * 1000) / 10 : 100,
      days: processDays,
    };
    processes.push(row);
    const brandRow = brands.get(String(brand._id));
    if (brandRow) brandRow.processes += 1;
  }

  for (const brandRow of brands.values()) {
    brandRow.pct = brandRow.required ? Math.round((brandRow.filled / brandRow.required) * 1000) / 10 : 100;
  }

  const dayRows = [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      ...day,
      pct: day.required ? Math.round((day.assigned / day.required) * 1000) / 10 : 100,
    }));

  const requiredShifts = processes.reduce((sum, row) => sum + row.required, 0);
  const filledShifts = processes.reduce((sum, row) => sum + row.filled, 0);
  const gaps = processes.reduce((sum, row) => sum + row.gaps, 0);
  const understaffedDays = dayRows.filter((day) => day.assigned < day.required && day.assigned > 0).length;
  const noCoverageDays = dayRows.filter((day) => day.required > 0 && day.assigned === 0).length;

  return {
    summary: {
      requiredShifts,
      filledShifts,
      gaps,
      pct: requiredShifts ? Math.round((filledShifts / requiredShifts) * 1000) / 10 : 100,
      processes: processes.length,
      brands: brands.size,
      understaffedDays,
      noCoverageDays,
    },
    processes: processes.sort((a, b) => a.brandCode.localeCompare(b.brandCode) || a.processCode.localeCompare(b.processCode)),
    brands: [...brands.values()].sort((a, b) => a.brandName.localeCompare(b.brandName)),
    days: dayRows,
  };
}

/** Coverage for a single date, used by the dashboard. */
function coverageForDate(ctx, entries, date) {
  const coverage = buildCoverage(ctx, entries, [date]);
  return coverage.summary;
}

module.exports = { buildCoverage, coverageForDate, countsForCoverage };
