const { weekday, isoWeekKey } = require('../utils/dates');
const { isProcessOperating, requiredStaff } = require('./calendar.service');
const { isEmployeeAvailable, isOnLeave, availabilityOverride, allocationOn } = require('./context.service');

/**
 * Deterministic day-level roster engine.
 *
 * 1. Build staffing requirements from operating calendars.
 * 2. Compute eligible employees per requirement (allocation + active + skills + availability).
 * 3. Plan weekly offs where they do not break coverage.
 * 4. Fill requirements hardest-first (fewest eligible candidates), balancing workload.
 * 5. One limited reassignment pass for requirements that failed.
 * 6. Emit working + non-working entries, coverage and unsatisfied requirements.
 */

const reqKey = (req) => `${req.processId}|${req.date}`;
const empDateKey = (employeeId, date) => `${employeeId}|${date}`;

function shiftOverlap(a, b) {
  if (!a?.shiftStart || !a?.shiftEnd || !b?.shiftStart || !b?.shiftEnd) return false;
  return a.shiftStart < b.shiftEnd && b.shiftStart < a.shiftEnd;
}

function buildRequirements(ctx, dates) {
  const requirements = [];
  for (const process of ctx.processes) {
    if (process.status !== 'active') continue;
    const brand = ctx.brandById.get(String(process.brand));
    if (!brand || brand.status !== 'active') continue;
    for (const date of dates) {
      if (!isProcessOperating(process, brand, date, ctx.holidays)) continue;
      const required = requiredStaff(process, date);
      if (required <= 0) continue;
      requirements.push({
        key: `${process._id}|${date}`,
        processId: String(process._id),
        brandId: String(brand._id),
        process,
        brand,
        date,
        required,
        units: process.workloadUnits || ctx.rules.workdayUnits || 4,
      });
    }
  }
  return requirements.sort(
    (a, b) => a.date.localeCompare(b.date) || a.process.code.localeCompare(b.process.code)
  );
}

function buildEligibility(ctx, requirements) {
  const cache = new Map();
  for (const req of requirements) {
    const allocations = ctx.allocationsByProcess.get(req.processId) || [];
    const ids = new Set();
    for (const allocation of allocations) {
      if (allocation.effectiveFrom && allocation.effectiveFrom > req.date) continue;
      if (allocation.effectiveTo && allocation.effectiveTo < req.date) continue;
      const employee = ctx.employeeById.get(String(allocation.employee));
      if (!employee || employee.status !== 'active') continue;
      if (!isEmployeeAvailable(ctx, employee._id, req.date)) continue;
      const required = req.process.skillsRequired || [];
      if (ctx.rules.requireSkillMatch && required.length) {
        const owned = (employee.skills || []).map((skill) => skill.toLowerCase());
        if (!required.every((skill) => owned.includes(skill.toLowerCase()))) continue;
      }
      ids.add(String(employee._id));
    }
    cache.set(reqKey(req), [...ids].sort());
  }
  return cache;
}

function planWeeklyOffs(ctx, requirements, eligibility, priorEntries, rebuildDates) {
  const offs = new Set();
  const notes = [];
  const rebuild = rebuildDates ? new Set(rebuildDates) : null;

  // Per employee/day: which requirements they are eligible for. Used to keep
  // weekly offs jointly safe (two people off the same day must not break coverage).
  const demand = new Map();
  const exposure = new Map();
  for (const req of requirements) {
    const eligible = eligibility.get(reqKey(req)) || [];
    for (const employeeId of eligible) {
      const key = empDateKey(employeeId, req.date);
      demand.set(key, (demand.get(key) || 0) + 1);
      if (!exposure.has(employeeId)) exposure.set(employeeId, new Map());
      const byDate = exposure.get(employeeId);
      if (!byDate.has(req.date)) byDate.set(req.date, []);
      byDate.get(req.date).push({ key: req.key, eligibleCount: eligible.length, required: req.required });
    }
  }
  const offUse = new Map(); // requirement key -> planned offs among eligible employees
  const isSafe = (employeeId, date) => {
    const rows = exposure.get(employeeId)?.get(date) || [];
    return rows.every((row) => row.eligibleCount - (offUse.get(row.key) || 0) - 1 >= row.required);
  };
  const reserve = (employeeId, date) => {
    for (const row of exposure.get(employeeId)?.get(date) || []) {
      offUse.set(row.key, (offUse.get(row.key) || 0) + 1);
    }
  };

  const existingOffs = new Map();
  for (const entry of priorEntries) {
    if (entry.status !== 'weekly_off') continue;
    const key = isoWeekKey(entry.date);
    const employeeKey = String(entry.employee);
    if (!existingOffs.has(employeeKey)) existingOffs.set(employeeKey, new Map());
    const weekMap = existingOffs.get(employeeKey);
    if (!weekMap.has(key)) weekMap.set(key, []);
    weekMap.get(key).push(entry.date);
  }

  const weeks = new Map();
  for (const date of ctx.dates) {
    const key = isoWeekKey(date);
    if (!weeks.has(key)) weeks.set(key, []);
    weeks.get(key).push(date);
  }

  for (const employee of ctx.employees) {
    if (employee.status !== 'active') continue;
    const employeeId = String(employee._id);
    if (!(ctx.allocationsByEmployee.get(employeeId) || []).length) continue;
    const target = Math.max(0, ctx.rules.minWeeklyOffs || 0);
    if (!target) continue;
    const preferredDays = (employee.weeklyOffDays || []).length ? employee.weeklyOffDays : [0];

    for (const [weekKey, weekDates] of weeks) {
      // Only plan inside full weeks contained in the roster month (same rule validation uses);
      // partial weeks at the month edges are covered by the neighbouring month's roster.
      if (weekDates.length < 7) continue;
      const alreadyOff = (existingOffs.get(employeeId)?.get(weekKey) || []).filter(
        (date) => !rebuild || !rebuild.has(date)
      );
      // Preferred weekly off days on which the employee has no requirement at all
      // (for example a Sunday for a Mon–Sat brand) are rest days by construction.
      const naturalOffs = weekDates.filter(
        (date) =>
          (!rebuild || rebuild.has(date)) &&
          preferredDays.includes(weekday(date)) &&
          (demand.get(empDateKey(employeeId, date)) || 0) === 0 &&
          isEmployeeAvailable(ctx, employeeId, date)
      );
      let remaining = target - alreadyOff.length - naturalOffs.length;
      if (remaining <= 0) continue;

      const candidates = weekDates.filter((date) => {
        if (rebuild && !rebuild.has(date)) return false;
        if (!isEmployeeAvailable(ctx, employeeId, date)) return false;
        const key = empDateKey(employeeId, date);
        return (demand.get(key) || 0) > 0;
      });
      if (!candidates.length) continue;

      // A date is safe only if coverage still holds after this off plus the offs already planned.
      const pool = candidates.filter((date) => isSafe(employeeId, date));

      const distance = (date) => {
        const day = weekday(date);
        return Math.min(...preferredDays.map((pref) => Math.min((day - pref + 7) % 7, (pref - day + 7) % 7)));
      };

      const chosen = [];
      while (remaining > 0) {
        const available = pool.filter((date) => !chosen.includes(date));
        if (!available.length) break;
        const preferred = available.find((date) => preferredDays.includes(weekday(date)));
        if (preferred) {
          chosen.push(preferred);
        } else {
          available.sort(
            (a, b) =>
              (demand.get(empDateKey(employeeId, a)) || 0) - (demand.get(empDateKey(employeeId, b)) || 0) ||
              distance(a) - distance(b) ||
              a.localeCompare(b)
          );
          chosen.push(available[0]);
        }
        remaining -= 1;
      }

      for (const date of chosen) {
        offs.add(empDateKey(employeeId, date));
        reserve(employeeId, date);
      }
      if (chosen.length === 0) {
        notes.push(
          `${employee.name}: weekly off not scheduled in week ${weekKey} — every available day is needed for minimum coverage.`
        );
      }
    }
  }

  return { offs, notes };
}

function blockReason(ctx, req, employee, state) {
  const employeeId = String(employee._id);
  if (!isEmployeeAvailable(ctx, employeeId, req.date)) {
    const leave = isOnLeave(ctx, employeeId, req.date);
    if (leave) return `on approved leave (${leave.leaveType})`;
    const override = availabilityOverride(ctx, employeeId, req.date);
    if (override?.reason) return `unavailable (${override.reason})`;
    return 'unavailable';
  }
  if (state.offs.has(empDateKey(employeeId, req.date))) return 'weekly off';
  const today = state.assignmentsByEmployeeDate.get(empDateKey(employeeId, req.date)) || [];
  if (today.some((item) => item.processId === req.processId)) return 'already covering this process today';
  const used = state.loadByEmployeeDate.get(empDateKey(employeeId, req.date)) || 0;
  const capacity = employee.maxDailyWorkload || ctx.rules.defaultMaxDailyWorkload || 8;
  if (used + req.units > capacity) return `daily capacity reached (${used}/${capacity} units)`;
  const sameDay = state.assignmentsByEmployeeDate.get(empDateKey(employeeId, req.date)) || [];
  if (!ctx.rules.allowMultipleProcessesPerDay && sameDay.length) return 'already scheduled to another process today';
  if (sameDay.some((assignment) => shiftOverlap(assignment.process, req.process))) return 'overlapping shift';
  if (!allocationOn(ctx, employeeId, req.processId, req.date)) return 'no active process allocation';
  return 'not eligible';
}

function scoreCandidate(ctx, req, employee, state) {
  const employeeId = String(employee._id);
  const monthly = state.loadByEmployee.get(employeeId) || 0;
  const today = state.loadByEmployeeDate.get(empDateKey(employeeId, req.date)) || 0;
  const processCount = state.countByEmployeeProcess.get(`${employeeId}|${req.processId}`) || 0;
  const preferred = (employee.preferences?.preferredProcesses || []).some(
    (id) => String(id) === req.processId
  );
  return monthly + today * 0.5 + processCount * 1.5 + (preferred ? -6 : 0);
}

function assignRequirements(ctx, requirements, eligibility, offs, priorEntries = [], rebuildDates = null) {
  const state = {
    offs,
    loadByEmployee: new Map(),
    loadByEmployeeDate: new Map(),
    countByEmployeeProcess: new Map(),
    assignmentsByEmployeeDate: new Map(),
  };
  const assignments = [];
  const unsatisfied = [];

  // When rebuilding a subset of dates (simulation / what-if), carry forward fairness
  // counters from the kept entries so the rest of the month keeps its balance.
  const rebuild = rebuildDates ? new Set(rebuildDates) : null;
  if (rebuild) {
    for (const entry of priorEntries) {
      if (entry.status !== 'working' || !entry.process || rebuild.has(entry.date)) continue;
      const employeeId = String(entry.employee);
      const units = entry.workloadUnits || 0;
      state.loadByEmployee.set(employeeId, (state.loadByEmployee.get(employeeId) || 0) + units);
      const processKey = `${employeeId}|${String(entry.process)}`;
      state.countByEmployeeProcess.set(processKey, (state.countByEmployeeProcess.get(processKey) || 0) + 1);
    }
  }

  const addAssignment = (req, employee) => {
    const employeeId = String(employee._id);
    const assignment = {
      date: req.date,
      employee: employeeId,
      status: 'working',
      brand: req.brandId,
      process: req.processId,
      processRef: req.process,
      workloadUnits: req.units,
      source: 'engine',
      note: '',
    };
    assignments.push(assignment);
    const dayKey = empDateKey(employeeId, req.date);
    state.loadByEmployee.set(employeeId, (state.loadByEmployee.get(employeeId) || 0) + req.units);
    state.loadByEmployeeDate.set(dayKey, (state.loadByEmployeeDate.get(dayKey) || 0) + req.units);
    state.countByEmployeeProcess.set(
      `${employeeId}|${req.processId}`,
      (state.countByEmployeeProcess.get(`${employeeId}|${req.processId}`) || 0) + 1
    );
    if (!state.assignmentsByEmployeeDate.has(dayKey)) state.assignmentsByEmployeeDate.set(dayKey, []);
    state.assignmentsByEmployeeDate.get(dayKey).push({ process: req.process, processId: req.processId, date: req.date });
  };

  const removeAssignment = (assignment) => {
    const index = assignments.indexOf(assignment);
    if (index >= 0) assignments.splice(index, 1);
    const employeeId = String(assignment.employee);
    const dayKey = empDateKey(employeeId, assignment.date);
    state.loadByEmployee.set(employeeId, (state.loadByEmployee.get(employeeId) || 0) - assignment.workloadUnits);
    state.loadByEmployeeDate.set(dayKey, (state.loadByEmployeeDate.get(dayKey) || 0) - assignment.workloadUnits);
    const processKey = `${employeeId}|${String(assignment.process)}`;
    state.countByEmployeeProcess.set(processKey, Math.max(0, (state.countByEmployeeProcess.get(processKey) || 0) - 1));
    const list = state.assignmentsByEmployeeDate.get(dayKey) || [];
    const idx = list.findIndex((item) => item.processId === String(assignment.process));
    if (idx >= 0) list.splice(idx, 1);
  };

  // Pin still-valid assignments inside the rebuild window so a what-if change only moves
  // what it has to (the affected person, capacity overflow, removed allocations, etc.).
  const pinnedByReq = new Map();
  if (rebuild) {
    const requirementByKey = new Map(requirements.map((req) => [reqKey(req), req]));
    const dayUnitsUsed = new Map();
    const priorWork = priorEntries
      .filter((entry) => entry.status === 'working' && entry.process && rebuild.has(entry.date))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          String(a.employee).localeCompare(String(b.employee)) ||
          String(a.process).localeCompare(String(b.process))
      );
    for (const entry of priorWork) {
      const req = requirementByKey.get(`${String(entry.process)}|${entry.date}`);
      if (!req) continue;
      const employeeId = String(entry.employee);
      const employee = ctx.employeeById.get(employeeId);
      if (!employee || employee.status !== 'active') continue;
      if (!(eligibility.get(reqKey(req)) || []).includes(employeeId)) continue;
      const dayKey = empDateKey(employeeId, req.date);
      if (state.offs.has(dayKey)) continue;
      const capacity = employee.maxDailyWorkload || ctx.rules.defaultMaxDailyWorkload || 8;
      if ((dayUnitsUsed.get(dayKey) || 0) + req.units > capacity) continue;
      const sameDay = state.assignmentsByEmployeeDate.get(dayKey) || [];
      if (!ctx.rules.allowMultipleProcessesPerDay && sameDay.length) continue;
      if (sameDay.some((item) => shiftOverlap(item.process, req.process))) continue;
      const key = reqKey(req);
      const pinned = pinnedByReq.get(key) || [];
      if (pinned.length >= req.required) continue;
      if (pinned.some((item) => String(item._id) === employeeId)) continue;
      pinned.push(employee);
      pinnedByReq.set(key, pinned);
      dayUnitsUsed.set(dayKey, (dayUnitsUsed.get(dayKey) || 0) + req.units);
      addAssignment(req, employee);
    }
  }

  const sorted = [...requirements].sort((a, b) => {
    const ea = (eligibility.get(reqKey(a)) || []).length;
    const eb = (eligibility.get(reqKey(b)) || []).length;
    return (
      ea - eb ||
      a.date.localeCompare(b.date) ||
      a.process.code.localeCompare(b.process.code) ||
      a.brand.code.localeCompare(b.brand.code)
    );
  });

  const filled = new Map();

  for (const req of sorted) {
    const eligible = (eligibility.get(reqKey(req)) || [])
      .map((id) => ctx.employeeById.get(id))
      .filter(Boolean);
    const chosen = new Set((pinnedByReq.get(reqKey(req)) || []).map((employee) => String(employee._id)));
    while (chosen.size < req.required) {
      const candidates = eligible
        .filter((employee) => !chosen.has(String(employee._id)))
        .filter((employee) => !state.offs.has(empDateKey(String(employee._id), req.date)))
        .filter((employee) => {
          const employeeId = String(employee._id);
          const used = state.loadByEmployeeDate.get(empDateKey(employeeId, req.date)) || 0;
          const capacity = employee.maxDailyWorkload || ctx.rules.defaultMaxDailyWorkload || 8;
          if (used + req.units > capacity) return false;
          const sameDay = state.assignmentsByEmployeeDate.get(empDateKey(employeeId, req.date)) || [];
          if (!ctx.rules.allowMultipleProcessesPerDay && sameDay.length) return false;
          if (sameDay.some((item) => shiftOverlap(item.process, req.process))) return false;
          return true;
        })
        .map((employee) => ({ employee, score: scoreCandidate(ctx, req, employee, state) }))
        .sort(
          (a, b) =>
            a.score - b.score ||
            a.employee.empId.localeCompare(b.employee.empId)
        );
      if (!candidates.length) break;
      const { employee } = candidates[0];
      addAssignment(req, employee);
      chosen.add(String(employee._id));
    }
    filled.set(reqKey(req), chosen.size);
    if (chosen.size < req.required) {
      const blockers = eligible
        .filter((employee) => !chosen.has(String(employee._id)))
        .map((employee) => ({
          employee: String(employee._id),
          name: employee.name,
          reason: blockReason(ctx, req, employee, state),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      unsatisfied.push({
        processId: req.processId,
        brandId: req.brandId,
        date: req.date,
        required: req.required,
        assigned: chosen.size,
        missing: req.required - chosen.size,
        blockers,
        processCode: req.process.code,
        processName: req.process.name,
        brandName: req.brand.name,
      });
    }
  }

  // Limited reassignment: move a candidate off a surplus process on the same day.
  for (const unmet of unsatisfied) {
    if (unmet.missing <= 0) continue;
    const req = requirements.find((item) => reqKey(item) === `${unmet.processId}|${unmet.date}`);
    if (!req) continue;
    const candidates = (eligibility.get(reqKey(req)) || [])
      .map((id) => ctx.employeeById.get(id))
      .filter(Boolean)
      .filter((employee) => {
        const employeeId = String(employee._id);
        const sameDay = state.assignmentsByEmployeeDate.get(empDateKey(employeeId, req.date)) || [];
        if (!sameDay.length) return false;
        const capacity = employee.maxDailyWorkload || ctx.rules.defaultMaxDailyWorkload || 8;
        const used = state.loadByEmployeeDate.get(empDateKey(employeeId, req.date)) || 0;
        return used + req.units <= capacity + 0.001 && !sameDay.some((item) => item.processId === req.processId);
      });

    for (const employee of candidates) {
      if (unmet.missing <= 0) break;
      const employeeId = String(employee._id);
      const dayKey = empDateKey(employeeId, req.date);
      const sameDay = state.assignmentsByEmployeeDate.get(dayKey) || [];
      const movable = sameDay.find((item) => {
        const covering = assignments.filter(
          (assignment) =>
            assignment.date === req.date &&
            String(assignment.process) === item.processId
        ).length;
        const original = requirements.find(
          (r) => r.processId === item.processId && r.date === req.date
        );
        return original && covering > original.required;
      });
      if (!movable) continue;
      const assignment = assignments.find(
        (item) =>
          item.date === req.date &&
          String(item.employee) === employeeId &&
          String(item.process) === movable.processId
      );
      if (!assignment) continue;
      removeAssignment(assignment);
      addAssignment(req, employee);
      unmet.assigned += 1;
      unmet.missing -= 1;
      unmet.reassigned = (unmet.reassigned || 0) + 1;
      unmet.note = `Reassigned ${employee.name} from ${movable.processId ? 'a surplus process' : 'another process'} to cover this requirement.`;
    }
  }

  return { assignments, unsatisfied, state };
}

function employeeHasOperatingProcess(ctx, employeeId, date) {
  const allocations = ctx.allocationsByEmployee.get(String(employeeId)) || [];
  return allocations.some((allocation) => {
    const process = ctx.processById.get(String(allocation.process));
    const brand = ctx.brandById.get(String(allocation.brand));
    return process && brand && isProcessOperating(process, brand, date, ctx.holidays);
  });
}

function buildStatusEntries(ctx, dates, assignments, offs) {
  const workingKeys = new Set(assignments.map((assignment) => empDateKey(String(assignment.employee), assignment.date)));
  const entries = [];
  for (const employee of ctx.employees) {
    if (employee.status !== 'active') continue;
    const employeeId = String(employee._id);
    for (const date of dates) {
      const dayKey = empDateKey(employeeId, date);
      if (workingKeys.has(dayKey)) continue;
      const leave = isOnLeave(ctx, employeeId, date);
      const override = availabilityOverride(ctx, employeeId, date);
      let status = 'unassigned';
      let note = '';
      if (leave) {
        status = 'leave';
        note = `${leave.leaveType} approved`;
      } else if (override && override.available === false) {
        status = 'leave';
        note = `Unavailable${override.reason ? `: ${override.reason}` : ''}`;
      } else if (offs.has(dayKey) || (employee.weeklyOffDays || []).includes(weekday(date))) {
        // Preferred weekly off days count as rest days even when no work was required.
        status = 'weekly_off';
      } else {
        const holiday = ctx.holidays.find((h) => {
          if (h.date !== date) return false;
          if (h.scope === 'global') return true;
          if (h.scope === 'brand') return (ctx.allocationsByEmployee.get(employeeId) || []).some((a) => String(a.brand) === String(h.brand));
          if (h.scope === 'process') return (ctx.allocationsByEmployee.get(employeeId) || []).some((a) => String(a.process) === String(h.process));
          return false;
        });
        if (holiday && !employeeHasOperatingProcess(ctx, employeeId, date)) {
          status = 'holiday';
          note = holiday.name;
        }
      }
      entries.push({
        date,
        employee: employeeId,
        status,
        brand: null,
        process: null,
        workloadUnits: 0,
        source: 'engine',
        note,
      });
    }
  }
  return entries;
}

function runScheduler(ctx, options = {}) {
  const rebuildDates = options.dates ? [...new Set(options.dates)].sort() : [...ctx.dates];
  const rebuildSet = new Set(rebuildDates);
  const priorEntries = options.priorEntries || [];
  const kept = priorEntries.filter((entry) => !rebuildSet.has(entry.date));

  const requirements = buildRequirements(ctx, rebuildDates);
  const eligibility = buildEligibility(ctx, requirements);
  const offPlan = planWeeklyOffs(ctx, requirements, eligibility, priorEntries, rebuildDates);
  const { assignments, unsatisfied } = assignRequirements(ctx, requirements, eligibility, offPlan.offs, priorEntries, rebuildDates);
  const statusEntries = buildStatusEntries(ctx, rebuildDates, assignments, offPlan.offs);

  const notes = [...offPlan.notes];
  if (unsatisfied.length) {
    notes.push(`${unsatisfied.length} staffing requirement(s) could not be fully covered.`);
  }

  return {
    entries: [...kept, ...assignments.map(({ processRef, ...rest }) => rest), ...statusEntries],
    requirements,
    unsatisfied,
    offs: offPlan.offs,
    notes,
    dates: rebuildDates,
  };
}

module.exports = { runScheduler, buildRequirements, buildEligibility, shiftOverlap, reqKey };
