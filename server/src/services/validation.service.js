const { isProcessOperating, requiredStaff } = require('./calendar.service');
const { isOnLeave, availabilityOverride, allocationOn } = require('./context.service');
const { countsForCoverage } = require('./coverage.service');
const { isoWeekKey, addDays, weekday, diffDays } = require('../utils/dates');

/**
 * Central validation engine. Every check produces an explainable conflict record
 * with a stable key so re-validation can resolve conflicts that no longer exist.
 */

function hashId(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);
}

function conflict({ key, type, severity, date = '', employee = null, brand = null, process = null, message, explanation = '', suggestion = '', meta = {} }) {
  return {
    key,
    conflictId: `CF-${hashId(key)}`,
    type,
    severity,
    date,
    employee,
    brand,
    process,
    message,
    explanation,
    suggestion,
    meta,
  };
}

function employeeName(ctx, id) {
  return ctx.employeeById.get(String(id))?.name || 'Unknown employee';
}

function processLabel(ctx, processId) {
  const process = ctx.processById.get(String(processId));
  if (!process) return 'Unknown process';
  const brand = ctx.brandById.get(String(process.brand));
  return `${process.code} · ${process.name}${brand ? ` (${brand.name})` : ''}`;
}

function freeUnits(ctx, employeeId, date, entries, rules) {
  const employee = ctx.employeeById.get(String(employeeId));
  const capacity = employee?.maxDailyWorkload || rules.defaultMaxDailyWorkload || 8;
  const used = entries
    .filter((entry) => String(entry.employee) === String(employeeId) && entry.date === date && entry.status === 'working')
    .reduce((sum, entry) => sum + (entry.workloadUnits || 0), 0);
  return Math.max(0, capacity - used);
}

function backupCandidates(ctx, processId, date, entries) {
  const allocations = ctx.allocationsByProcess.get(String(processId)) || [];
  const assigned = new Set(
    entries
      .filter(
        (entry) =>
          entry.date === date &&
          entry.status === 'working' &&
          String(entry.process) === String(processId)
      )
      .map((entry) => String(entry.employee))
  );
  const seen = new Set();
  const candidates = [];
  for (const allocation of allocations) {
    const employeeId = String(allocation.employee);
    if (seen.has(employeeId) || assigned.has(employeeId)) continue;
    seen.add(employeeId);
    const employee = ctx.employeeById.get(employeeId);
    if (!employee || employee.status !== 'active') continue;
    if (!allocationOn(ctx, employeeId, processId, date)) continue;
    if (isOnLeave(ctx, employeeId, date)) continue;
    const override = availabilityOverride(ctx, employeeId, date);
    if (override && override.available === false) continue;
    const free = freeUnits(ctx, employeeId, date, entries, ctx.rules);
    if (free < (ctx.processById.get(String(processId))?.workloadUnits || 4)) continue;
    candidates.push({
      id: employeeId,
      name: employee.name,
      empId: employee.empId,
      pod: ctx.podById.get(String(employee.pod))?.name || 'Unassigned pod',
      freeUnits: free,
    });
  }
  return candidates.sort((a, b) => a.empId.localeCompare(b.empId));
}

function validate(ctx, entries) {
  const conflicts = [];
  const working = entries.filter((entry) => entry.status === 'working' && entry.process);
  const rules = ctx.rules;

  // Index: employee+date -> entries
  const byEmployeeDate = new Map();
  for (const entry of working) {
    const key = `${entry.employee}|${entry.date}`;
    if (!byEmployeeDate.has(key)) byEmployeeDate.set(key, []);
    byEmployeeDate.get(key).push(entry);
  }

  // 1. Assignment-level hard constraints
  const duplicateKeys = new Set();
  for (const entry of working) {
    const employee = ctx.employeeById.get(String(entry.employee));
    const process = ctx.processById.get(String(entry.process));
    const brand = process ? ctx.brandById.get(String(process.brand)) : null;

    if (!employee) {
      conflicts.push(
        conflict({
          key: `inactive|${entry.date}|${entry.employee}`,
          type: 'inactive_employee',
          severity: 'critical',
          date: entry.date,
          employee: entry.employee,
          process: entry.process,
          message: `Roster references an employee record that no longer exists on ${entry.date}.`,
          explanation: 'Historical entries must reference a valid employee.',
          suggestion: 'Reassign this slot to an active employee.',
        })
      );
      continue;
    }

    if (employee.status !== 'active') {
      conflicts.push(
        conflict({
          key: `inactive|${entry.date}|${entry.employee}`,
          type: 'inactive_employee',
          severity: 'critical',
          date: entry.date,
          employee: employee._id,
          process: entry.process,
          message: `${employee.name} is inactive but scheduled on ${entry.date}.`,
          explanation: 'Inactive employees cannot be assigned to operational work.',
          suggestion: `Remove the assignment and cover ${processLabel(ctx, entry.process)} with an active employee.`,
        })
      );
    }

    const leave = isOnLeave(ctx, entry.employee, entry.date);
    if (leave) {
      conflicts.push(
        conflict({
          key: `leave|${entry.date}|${entry.employee}`,
          type: 'leave_conflict',
          severity: 'critical',
          date: entry.date,
          employee: employee._id,
          brand: brand?._id,
          process: entry.process,
          message: `${employee.name} is on approved ${leave.leaveType} on ${entry.date} but is still scheduled.`,
          explanation: 'Approved leave removes the employee from the available pool for the day.',
          suggestion: 'Reassign the shift to an eligible backup or regenerate the affected dates.',
        })
      );
    }

    const override = availabilityOverride(ctx, entry.employee, entry.date);
    if (override && override.available === false) {
      conflicts.push(
        conflict({
          key: `unavailable|${entry.date}|${entry.employee}`,
          type: 'unavailable_conflict',
          severity: 'critical',
          date: entry.date,
          employee: employee._id,
          process: entry.process,
          message: `${employee.name} is marked unavailable on ${entry.date}${override.reason ? ` (${override.reason})` : ''}.`,
          explanation: 'Explicit unavailability is a hard scheduling constraint.',
          suggestion: 'Remove the assignment or update the availability record.',
        })
      );
    }

    if (process && brand && !isProcessOperating(process, brand, entry.date, ctx.holidays)) {
      conflicts.push(
        conflict({
          key: `calendar|${entry.date}|${entry.employee}|${entry.process}`,
          type: 'calendar_conflict',
          severity: 'critical',
          date: entry.date,
          employee: employee._id,
          brand: brand._id,
          process: process._id,
          message: `${process.code} does not operate on ${entry.date}, but ${employee.name} is scheduled.`,
          explanation: 'The brand or process operating calendar excludes this date.',
          suggestion: 'Remove the assignment or correct the operating calendar.',
        })
      );
    }

    if (!allocationOn(ctx, entry.employee, entry.process, entry.date)) {
      conflicts.push(
        conflict({
          key: `allocation|${entry.date}|${entry.employee}|${entry.process}`,
          type: 'missing_allocation',
          severity: 'critical',
          date: entry.date,
          employee: employee._id,
          brand: brand?._id,
          process: entry.process,
          message: `${employee.name} has no active allocation to ${processLabel(ctx, entry.process)} on ${entry.date}.`,
          explanation: 'Assignments require a valid employee -> brand -> process allocation.',
          suggestion: 'Create a resource allocation or reassign the slot to an allocated employee.',
        })
      );
    }

    const requiredSkills = process?.skillsRequired || [];
    if (rules.requireSkillMatch && requiredSkills.length) {
      const owned = (employee.skills || []).map((skill) => skill.toLowerCase());
      const missing = requiredSkills.filter((skill) => !owned.includes(skill.toLowerCase()));
      if (missing.length) {
        conflicts.push(
          conflict({
            key: `skill|${entry.date}|${entry.employee}|${entry.process}`,
            type: 'skill_mismatch',
            severity: 'warning',
            date: entry.date,
            employee: employee._id,
            process: entry.process,
            message: `${employee.name} is missing required skill(s) for ${process.code}: ${missing.join(', ')}.`,
            explanation: 'The process defines mandatory skills that the employee does not hold.',
            suggestion: 'Add the skill to the employee profile or move the shift to a qualified resource.',
          })
        );
      }
    }

    const duplicateKey = `${entry.date}|${entry.employee}|${entry.process}`;
    if (!duplicateKeys.has(duplicateKey)) {
      const sameSlot = working.filter(
        (item) =>
          item.date === entry.date &&
          String(item.employee) === String(entry.employee) &&
          String(item.process) === String(entry.process)
      );
      if (sameSlot.length > 1) {
        duplicateKeys.add(duplicateKey);
        conflicts.push(
          conflict({
            key: `duplicate|${duplicateKey}`,
            type: 'duplicate_assignment',
            severity: 'critical',
            date: entry.date,
            employee: employee._id,
            process: entry.process,
            message: `${employee.name} is assigned ${sameSlot.length} times to ${process?.code || 'the same process'} on ${entry.date}.`,
            explanation: 'An employee counts once toward process coverage per day.',
            suggestion: 'Remove the duplicate assignment rows.',
          })
        );
      }
    }
  }

  // 2. Daily capacity per employee
  for (const [key, list] of byEmployeeDate) {
    const employee = ctx.employeeById.get(String(list[0].employee));
    if (!employee) continue;
    const capacity = employee.maxDailyWorkload || rules.defaultMaxDailyWorkload || 8;
    const used = list.reduce((sum, entry) => sum + (entry.workloadUnits || 0), 0);
    if (used > capacity) {
      const [employeeId, date] = key.split('|');
      conflicts.push(
        conflict({
          key: `capacity|${date}|${employeeId}`,
          type: 'capacity_exceeded',
          severity: 'critical',
          date,
          employee: employeeId,
          message: `${employee.name} is scheduled for ${used} workload units on ${date} (capacity ${capacity}).`,
          explanation: 'Daily capacity protects employees from over-allocation across brands and processes.',
          suggestion: 'Move one of the day assignments to another eligible employee.',
          meta: { used, capacity },
        })
      );
    }
  }

  // 3. Coverage requirements
  for (const process of ctx.processes) {
    if (process.status !== 'active') continue;
    const brand = ctx.brandById.get(String(process.brand));
    if (!brand || brand.status !== 'active') continue;
    for (const date of ctx.dates) {
      if (!isProcessOperating(process, brand, date, ctx.holidays)) continue;
      const required = requiredStaff(process, date);
      if (required <= 0) continue;
      const assigned = new Set(
        working
          .filter(
            (entry) =>
              entry.date === date &&
              String(entry.process) === String(process._id) &&
              countsForCoverage(ctx, entry.employee, process, date)
          )
          .map((entry) => String(entry.employee))
      ).size;
      if (assigned >= required) continue;

      const backups = backupCandidates(ctx, process._id, date, entries);
      const suggestion = backups.length
        ? `Eligible backups: ${backups
            .slice(0, 3)
            .map((backup) => `${backup.name} (${backup.pod}, ${backup.freeUnits} units free)`)
            .join(', ')}.`
        : 'No allocated backup is free that day — add an allocation or adjust the operating rules.';

      conflicts.push(
        conflict({
          key: `coverage|${date}|${process._id}`,
          type: assigned === 0 ? 'no_coverage' : 'coverage_gap',
          severity: 'critical',
          date,
          brand: brand._id,
          process: process._id,
          message:
            assigned === 0
              ? `No coverage for ${process.code} · ${process.name} (${brand.name}) on ${date} — ${required} required.`
              : `${process.code} · ${process.name} (${brand.name}) is understaffed on ${date}: ${assigned}/${required}.`,
          explanation: `Minimum staffing for ${process.code} is ${required} on ${weekdayLabel(date)}. ${assigned} eligible employee(s) are assigned.`,
          suggestion,
          meta: { required, assigned, missing: required - assigned, backups: backups.slice(0, 5) },
        })
      );
    }
  }

  // 4. Weekly off fairness (full weeks only, to avoid month-edge noise)
  const weeks = new Map();
  for (const date of ctx.dates) {
    const weekKey = isoWeekKey(date);
    if (!weeks.has(weekKey)) weeks.set(weekKey, []);
    weeks.get(weekKey).push(date);
  }
  const minOffs = rules.minWeeklyOffs || 0;
  if (minOffs > 0) {
    for (const employee of ctx.employees) {
      if (employee.status !== 'active') continue;
      if (!(ctx.allocationsByEmployee.get(String(employee._id)) || []).length) continue;
      for (const [weekKey, weekDates] of weeks) {
        if (weekDates.length < 7) continue;
        const employeeEntries = entries.filter(
          (entry) => String(entry.employee) === String(employee._id) && weekDates.includes(entry.date)
        );
        const worked = employeeEntries.filter((entry) => entry.status === 'working').length;
        if (!worked) continue;
        const offs = employeeEntries.filter((entry) => entry.status === 'weekly_off').length;
        if (offs < minOffs) {
          conflicts.push(
            conflict({
              key: `weekly_off|${weekKey}|${employee._id}`,
              type: 'weekly_off_gap',
              severity: 'warning',
              date: weekDates[0],
              employee: employee._id,
              message: `${employee.name} has ${offs} weekly off(s) in ${weekKey} (target ${minOffs}).`,
              explanation:
                'The weekly off could not be placed without breaking minimum coverage, so the engine protected coverage first.',
              suggestion: 'Add a backup resource for this pod or relax the coverage requirement for one day.',
              meta: { week: weekKey, worked, offs },
            })
          );
        }
      }
    }
  }

  // 5. Consecutive working days
  for (const employee of ctx.employees) {
    if (employee.status !== 'active') continue;
    const employeeEntries = entries
      .filter((entry) => String(entry.employee) === String(employee._id))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!employeeEntries.length) continue;
    let run = 0;
    let runStart = null;
    let previousDate = null;
    const maxRun = rules.maxConsecutiveWorkingDays || 6;
    for (const entry of employeeEntries) {
      const isWorking = entry.status === 'working';
      const contiguous = previousDate && diffDays(previousDate, entry.date) === 1;
      if (isWorking) {
        if (!contiguous || !run) {
          run = 1;
          runStart = entry.date;
        } else {
          run += 1;
        }
        if (run === maxRun + 1) {
          conflicts.push(
            conflict({
              key: `consecutive|${employee._id}|${runStart}`,
              type: 'consecutive_days',
              severity: 'warning',
              date: runStart,
              employee: employee._id,
              message: `${employee.name} works ${run} consecutive days starting ${runStart}.`,
              explanation: `Operating rules allow at most ${maxRun} consecutive working days.`,
              suggestion: 'Insert a weekly off or comp-off within this stretch.',
            })
          );
        }
      } else {
        run = 0;
        runStart = null;
      }
      previousDate = entry.date;
    }
  }

  // 6. Workload balance (informational)
  const loadByEmployee = new Map();
  for (const entry of working) {
    const key = String(entry.employee);
    loadByEmployee.set(key, (loadByEmployee.get(key) || 0) + 1);
  }
  const loads = [...loadByEmployee.values()];
  if (loads.length > 1) {
    const max = Math.max(...loads);
    const min = Math.min(...loads);
    const avg = loads.reduce((a, b) => a + b, 0) / loads.length;
    const spreadPct = avg ? Math.round(((max - min) / avg) * 100) : 0;
    if (spreadPct > (rules.fairnessTolerancePct || 25)) {
      const busiest = [...loadByEmployee.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      conflicts.push(
        conflict({
          key: `imbalance|${ctx.month}`,
          type: 'load_imbalance',
          severity: 'info',
          employee: busiest[0],
          message: `Assignment spread is ${spreadPct}% (busiest ${max}, lightest ${min} shifts).`,
          explanation: 'Workload is intentionally balanced, but coverage constraints can create uneven distribution.',
          suggestion: 'Review allocations for the busiest pod or lower the fairness tolerance in operating rules.',
          meta: { max, min, avg: Math.round(avg * 10) / 10, spreadPct },
        })
      );
    }
  }

  // 7. Configuration checks
  for (const process of ctx.processes) {
    if (process.status !== 'active') continue;
    const brand = ctx.brandById.get(String(process.brand));
    if (!brand || brand.status !== 'active') continue;
    const outside = (process.operatingDays || []).filter((day) => !(brand.operatingDays || []).includes(day));
    if (outside.length) {
      conflicts.push(
        conflict({
          key: `calendar_config|${process._id}`,
          type: 'calendar_conflict',
          severity: 'info',
          brand: brand._id,
          process: process._id,
          message: `${process.code} is configured to operate on day(s) the brand is closed.`,
          explanation: 'Effective operating days are the intersection of the brand and process calendars.',
          suggestion: 'Align the process calendar with the brand calendar or extend the brand calendar.',
          meta: { processDays: process.operatingDays, brandDays: brand.operatingDays },
        })
      );
    }
  }

  for (const allocation of ctx.allocations) {
    const employee = ctx.employeeById.get(String(allocation.employee));
    const process = ctx.processById.get(String(allocation.process));
    const brand = ctx.brandById.get(String(allocation.brand));
    if (!employee || !process || !brand || process.status !== 'active' || brand.status !== 'active') {
      conflicts.push(
        conflict({
          key: `invalid_allocation|${allocation._id}`,
          type: 'invalid_allocation',
          severity: 'warning',
          employee: allocation.employee,
          brand: allocation.brand,
          process: allocation.process,
          message: 'An active allocation points to an inactive employee, brand or process.',
          explanation: 'Invalid allocations are ignored by the scheduler and should be cleaned up.',
          suggestion: 'Deactivate the allocation from the Resource Allocation workspace.',
        })
      );
    } else if (String(process.brand) !== String(brand._id)) {
      conflicts.push(
        conflict({
          key: `invalid_allocation|${allocation._id}`,
          type: 'invalid_allocation',
          severity: 'critical',
          employee: allocation.employee,
          brand: allocation.brand,
          process: allocation.process,
          message: 'Allocation brand does not match the process brand.',
          explanation: 'Every allocation must reference the process that belongs to the selected brand.',
          suggestion: 'Correct the allocation record.',
        })
      );
    }
  }

  // One record per stable key (for example a leave conflict on a multi-process day is a
  // single problem for the employee on that date). Stored conflict records are keyed the same way.
  const deduped = [...new Map(conflicts.map((item) => [item.key, item])).values()];
  return deduped.sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.date.localeCompare(b.date) ||
      a.key.localeCompare(b.key)
  );
}

function severityRank(severity) {
  return { critical: 0, warning: 1, info: 2 }[severity] ?? 3;
}

function weekdayLabel(date) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(date)];
}

function summarize(conflicts) {
  return {
    critical: conflicts.filter((item) => item.severity === 'critical').length,
    warnings: conflicts.filter((item) => item.severity === 'warning').length,
    info: conflicts.filter((item) => item.severity === 'info').length,
  };
}

module.exports = { validate, summarize, backupCandidates, hashId, processLabel };
