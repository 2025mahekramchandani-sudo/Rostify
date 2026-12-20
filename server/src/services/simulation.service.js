const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const ConflictRecord = require('../models/ConflictRecord');
const ScenarioSimulation = require('../models/ScenarioSimulation');
const Employee = require('../models/Employee');
const Brand = require('../models/Brand');
const ProcessModel = require('../models/Process');
const ResourceAllocation = require('../models/ResourceAllocation');
const EmployeeAvailability = require('../models/EmployeeAvailability');
const LeaveRequest = require('../models/LeaveRequest');
const Pod = require('../models/Pod');
const { loadContext, isEmployeeAvailable } = require('./context.service');
const { runScheduler } = require('./scheduler.service');
const { buildCoverage } = require('./coverage.service');
const { validate, summarize, backupCandidates, processLabel } = require('./validation.service');
const { syncEmployeeAllocations } = require('./allocation.service');
const { nextRosterVersion } = require('./roster.service');
const { monthDates, monthOf, isDateStr, weekday, diffDays, shortDate } = require('../utils/dates');
const { badRequest, notFound, conflict } = require('../utils/errors');
const audit = require('./audit.service');

const CHANGE_LABELS = {
  employee_unavailable: 'Employee unavailability',
  leave_request: 'Additional leave',
  weekly_off_change: 'Weekly off change',
  transfer: 'Pod transfer',
  allocation_change: 'Allocation change',
  brand_calendar_change: 'Brand operating calendar change',
  min_coverage_change: 'Minimum coverage change',
  capacity_change: 'Workload capacity change',
};

function inMonth(dates, month) {
  return dates.filter((date) => monthOf(date) === month);
}

function requireDateRange(params, month) {
  if (!isDateStr(params.startDate) || !isDateStr(params.endDate)) {
    throw badRequest('A valid start and end date are required.');
  }
  if (params.startDate > params.endDate) throw badRequest('Start date must be before end date.');
  const dates = monthDates(month).filter((date) => date >= params.startDate && date <= params.endDate);
  if (!dates.length) throw badRequest('The selected range does not intersect the roster month.');
  return dates;
}

async function buildChange(ctx, month, change) {
  const params = change.params || {};
  const type = change.type;
  if (!CHANGE_LABELS[type]) throw badRequest('Unsupported scenario change type.');

  const overrides = { employees: {}, brands: {}, processes: {}, extraLeaves: [], unavailable: [] };
  let affectedDates = [...ctx.dates];
  const targets = { employees: [], brands: [], processes: [] };
  let summary = '';

  if (type === 'employee_unavailable' || type === 'leave_request') {
    const employee = ctx.employeeById.get(String(params.employeeId));
    if (!employee) throw badRequest('Employee not found.');
    const dates = requireDateRange(params, month);
    affectedDates = dates;
    targets.employees.push(employee._id);
    if (type === 'leave_request') {
      overrides.extraLeaves.push({
        employee: employee._id,
        startDate: params.startDate,
        endDate: params.endDate,
        leaveType: params.leaveType || 'Simulated Leave',
      });
      summary = `${employee.name} takes ${params.leaveType || 'leave'} from ${shortDate(params.startDate)} to ${shortDate(params.endDate)} (${dates.length} day(s)).`;
    } else {
      overrides.unavailable.push(
        ...dates.map((date) => ({
          employee: employee._id,
          date,
          reason: params.reason || 'Scenario: unavailable',
        }))
      );
      summary = `${employee.name} becomes unavailable from ${shortDate(params.startDate)} to ${shortDate(params.endDate)} (${dates.length} day(s)).`;
    }
    // Reassignable window includes the affected dates only.
    return { overrides, affectedDates, targets, summary, employee, dates };
  }

  if (type === 'weekly_off_change') {
    const employee = ctx.employeeById.get(String(params.employeeId));
    if (!employee) throw badRequest('Employee not found.');
    const days = (params.weeklyOffDays || []).map(Number).filter((day) => day >= 0 && day <= 6);
    if (!days.length) throw badRequest('Select at least one weekly off day.');
    const previous = employee.weeklyOffDays || [];
    overrides.employees[String(employee._id)] = { weeklyOffDays: days };
    affectedDates = ctx.dates.filter(
      (date) => previous.includes(weekday(date)) || days.includes(weekday(date))
    );
    targets.employees.push(employee._id);
    summary = `${employee.name}'s weekly off moves from ${previous.map(weekdayLabel).join(', ') || 'none'} to ${days.map(weekdayLabel).join(', ')}.`;
    return { overrides, affectedDates, targets, summary, employee };
  }

  if (type === 'transfer') {
    const employee = ctx.employeeById.get(String(params.employeeId));
    if (!employee) throw badRequest('Employee not found.');
    const pod = await Pod.findById(params.podId).lean();
    if (!pod) throw badRequest('Target pod not found.');
    overrides.employees[String(employee._id)] = { pod: pod._id };
    affectedDates = [];
    targets.employees.push(employee._id);
    const fromPod = ctx.podById.get(String(employee.pod))?.name || 'No pod';
    summary = `${employee.name} transfers from ${fromPod} to ${pod.name}. Scheduling is unchanged; pod reporting and ownership move.`;
    return { overrides, affectedDates, targets, summary, employee, pod };
  }

  if (type === 'allocation_change') {
    const employee = ctx.employeeById.get(String(params.employeeId));
    if (!employee) throw badRequest('Employee not found.');
    if (params.action === 'remove') {
      const allocation = await ResourceAllocation.findById(params.allocationId).lean();
      if (!allocation) throw badRequest('Allocation not found.');
      overrides.allocations = { remove: [allocation._id], add: [] };
      targets.employees.push(employee._id);
      targets.processes.push(allocation.process);
      targets.brands.push(allocation.brand);
      summary = `Remove ${employee.name}'s allocation to ${processLabel(ctx, allocation.process)}.`;
    } else {
      const process = ctx.processById.get(String(params.processId));
      if (!process) throw badRequest('Process not found.');
      const brand = ctx.brandById.get(String(process.brand));
      overrides.allocations = {
        add: [
          {
            employee: employee._id,
            brand: brand._id,
            process: process._id,
            workloadUnits: Number(params.workloadUnits || process.workloadUnits || 4),
          },
        ],
        remove: [],
      };
      targets.employees.push(employee._id);
      targets.processes.push(process._id);
      targets.brands.push(brand._id);
      summary = `Add ${employee.name} as a resource for ${processLabel(ctx, process._id)}.`;
    }
    return { overrides, affectedDates, targets, summary, employee };
  }

  if (type === 'brand_calendar_change') {
    const brand = ctx.brandById.get(String(params.brandId));
    if (!brand) throw badRequest('Brand not found.');
    const days = (params.operatingDays || []).map(Number).filter((day) => day >= 0 && day <= 6);
    if (!days.length) throw badRequest('A brand must operate on at least one day.');
    overrides.brands[String(brand._id)] = {
      operatingDays: days,
      ...(params.closedOnPublicHolidays !== undefined
        ? { closedOnPublicHolidays: Boolean(params.closedOnPublicHolidays) }
        : {}),
    };
    targets.brands.push(brand._id);
    for (const process of ctx.processes.filter((item) => String(item.brand) === String(brand._id))) {
      targets.processes.push(process._id);
    }
    summary = `${brand.name} operating calendar changes to ${days.map(weekdayLabel).join(', ')}.`;
    return { overrides, affectedDates, targets, summary, brand };
  }

  if (type === 'min_coverage_change') {
    const process = ctx.processById.get(String(params.processId));
    if (!process) throw badRequest('Process not found.');
    const minStaffing = Number(params.minStaffing);
    if (!Number.isFinite(minStaffing) || minStaffing < 0 || minStaffing > 20) {
      throw badRequest('Minimum staffing must be between 0 and 20.');
    }
    overrides.processes[String(process._id)] = { minStaffing };
    targets.processes.push(process._id);
    targets.brands.push(process.brand);
    summary = `Minimum staffing for ${processLabel(ctx, process._id)} changes from ${process.minStaffing} to ${minStaffing}.`;
    return { overrides, affectedDates, targets, summary, process };
  }

  if (type === 'capacity_change') {
    const employee = ctx.employeeById.get(String(params.employeeId));
    if (!employee) throw badRequest('Employee not found.');
    const capacity = Number(params.maxDailyWorkload);
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 24) {
      throw badRequest('Daily capacity must be between 1 and 24 workload units.');
    }
    overrides.employees[String(employee._id)] = { maxDailyWorkload: capacity };
    targets.employees.push(employee._id);
    summary = `${employee.name}'s daily capacity changes from ${employee.maxDailyWorkload} to ${capacity} units.`;
    return { overrides, affectedDates, targets, summary, employee };
  }

  throw badRequest('Unsupported scenario change type.');
}

function weekdayLabel(day) {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day];
}

function workingMap(entries) {
  const map = new Map();
  for (const entry of entries) {
    if (entry.status !== 'working' || !entry.process) continue;
    map.set(`${entry.employee}|${entry.date}|${entry.process}`, {
      employee: String(entry.employee),
      date: entry.date,
      process: String(entry.process),
      brand: String(entry.brand),
      workloadUnits: entry.workloadUnits || 0,
    });
  }
  return map;
}

function dayStatusMap(entries) {
  const map = new Map();
  for (const entry of entries) {
    const key = `${entry.employee}|${entry.date}`;
    if (entry.status === 'working') {
      const current = map.get(key);
      if (!current || current.status !== 'working') map.set(key, { status: 'working', count: 1 });
      else current.count += 1;
    } else if (!map.has(key)) {
      map.set(key, { status: entry.status, note: entry.note || '' });
    }
  }
  return map;
}

function coverageMap(coverage) {
  const map = new Map();
  for (const process of coverage.processes) {
    for (const day of process.days) {
      map.set(`${process.processId}|${day.date}`, {
        processId: process.processId,
        processCode: process.processCode,
        processName: process.processName,
        brandId: process.brandId,
        brandName: process.brandName,
        date: day.date,
        status: day.status,
        required: day.required,
        assigned: day.assigned,
      });
    }
  }
  return map;
}

function recommendationPool(ctx, process, date, entries) {
  const allocated = new Set(
    (ctx.allocationsByProcess.get(String(process._id)) || []).map((item) => String(item.employee))
  );
  const requiredSkills = (process.skillsRequired || []).map((skill) => skill.toLowerCase());
  return ctx.employees
    .filter((employee) => employee.status === 'active' && !allocated.has(String(employee._id)))
    .filter((employee) => isEmployeeAvailable(ctx, employee._id, date))
    .filter((employee) => {
      if (!ctx.rules.requireSkillMatch || !requiredSkills.length) return true;
      const owned = (employee.skills || []).map((skill) => skill.toLowerCase());
      return requiredSkills.every((skill) => owned.includes(skill));
    })
    .filter((employee) => {
      const used = entries
        .filter(
          (entry) =>
            String(entry.employee) === String(employee._id) &&
            entry.date === date &&
            entry.status === 'working'
        )
        .reduce((sum, entry) => sum + (entry.workloadUnits || 0), 0);
      return used + (process.workloadUnits || 4) <= (employee.maxDailyWorkload || 8);
    })
    .map((employee) => ({
      id: String(employee._id),
      name: employee.name,
      empId: employee.empId,
      pod: ctx.podById.get(String(employee.pod))?.name || 'Unassigned pod',
    }))
    .sort((a, b) => a.empId.localeCompare(b.empId));
}

function buildRecommendations(ctx, newConflicts, baseConflictKeys, entries) {
  const recommendations = [];
  const criticals = newConflicts.filter(
    (item) =>
      item.severity === 'critical' &&
      !baseConflictKeys.has(item.key) &&
      ['coverage_gap', 'no_coverage'].includes(item.type)
  );

  for (const item of criticals.slice(0, 5)) {
    const process = ctx.processById.get(String(item.process));
    if (!process) continue;
    const backups = backupCandidates(ctx, process._id, item.date, entries);
    if (backups.length) {
      recommendations.push({
        type: 'reassign',
        title: `Cover ${process.code} on ${item.date}`,
        date: item.date,
        processId: String(process._id),
        message: `${backups.length} allocated backup(s) can absorb this gap without a new allocation.`,
        candidates: backups.slice(0, 4),
      });
    } else {
      const pool = recommendationPool(ctx, process, item.date, entries);
      if (pool.length) {
        recommendations.push({
          type: 'allocate',
          title: `Add a backup resource for ${process.code}`,
          date: item.date,
          processId: String(process._id),
          message: `${pool.length} eligible employee(s) outside this process have free capacity on ${item.date}.`,
          candidates: pool.slice(0, 4),
        });
      } else {
        recommendations.push({
          type: 'rules',
          title: `Reduce exposure on ${process.code}`,
          date: item.date,
          processId: String(process._id),
          message:
            'No eligible backup exists for this date. Consider lowering minimum staffing, extending the calendar, or cross-training a pod member.',
          candidates: [],
        });
      }
    }
  }

  if (!recommendations.length) {
    recommendations.push({
      type: 'none',
      title: 'No additional coverage risk detected',
      message: 'The proposed change is fully absorbed by existing capacity in the simulated schedule.',
      candidates: [],
    });
  }
  return recommendations;
}

async function simulate({ rosterId, change, name, description = '', user, ip }) {
  const base = await Roster.findById(rosterId);
  if (!base) throw notFound('Roster not found');
  if (base.status === 'archived') throw conflict('Archived rosters cannot be simulated against.');

  const entries = await RosterEntry.find({ roster: base._id }).lean();
  if (!entries.length) throw badRequest('The roster has no entries to simulate.');

  const ctx = await loadContext(base.month);
  const baseCoverage = buildCoverage(ctx, entries, ctx.dates);
  const baseConflicts = await ConflictRecord.find({ roster: base._id, status: 'open' }).lean();
  const baseConflictKeys = new Set(baseConflicts.map((item) => item.key));

  const built = await buildChange(ctx, base.month, change);
  const simCtx = await loadContext(base.month, built.overrides);
  const priorEntries = entries.map((entry) => ({
    date: entry.date,
    employee: String(entry.employee),
    status: entry.status,
    brand: entry.brand ? String(entry.brand) : null,
    process: entry.process ? String(entry.process) : null,
    workloadUnits: entry.workloadUnits || 0,
    source: entry.source || 'engine',
    note: entry.note || '',
  }));

  const rebuildDates = built.affectedDates.filter((date) => monthOf(date) === base.month);
  const schedule = runScheduler(simCtx, { dates: rebuildDates, priorEntries });
  const newEntries = schedule.entries;
  const newCoverage = buildCoverage(simCtx, newEntries, simCtx.dates);
  const newConflicts = validate(simCtx, newEntries);

  const baseWork = workingMap(entries);
  const newWork = workingMap(newEntries);
  const added = [...newWork.entries()].filter(([key]) => !baseWork.has(key)).map(([, value]) => value);
  const removed = [...baseWork.entries()].filter(([key]) => !newWork.has(key)).map(([, value]) => value);

  const baseStatus = dayStatusMap(entries);
  const newStatus = dayStatusMap(newEntries);
  const statusChanges = [];
  for (const [key, value] of newStatus) {
    const previous = baseStatus.get(key);
    if (!previous || previous.status !== value.status) {
      const [employeeId, date] = key.split('|');
      statusChanges.push({
        employee: employeeId,
        date,
        from: previous?.status || 'none',
        to: value.status,
      });
    }
  }

  const baseCov = coverageMap(baseCoverage);
  const newCov = coverageMap(newCoverage);
  const coverageChanges = [];
  for (const [key, current] of newCov) {
    const previous = baseCov.get(key);
    if (!previous) continue;
    if (previous.required === current.required && previous.assigned === current.assigned) continue;
    coverageChanges.push({
      ...current,
      previousRequired: previous.required,
      previousAssigned: previous.assigned,
      previousStatus: previous.status,
      direction: current.assigned < previous.assigned || current.required > previous.required ? 'regressed' : 'improved',
    });
  }
  coverageChanges.sort((a, b) => a.date.localeCompare(b.date) || a.processCode.localeCompare(b.processCode));

  const newConflictKeys = new Set(newConflicts.map((item) => item.key));
  const addedConflicts = newConflicts.filter((item) => !baseConflictKeys.has(item.key));
  const resolvedConflicts = baseConflicts
    .filter((item) => !newConflictKeys.has(item.key))
    .map((item) => ({
      conflictId: item.conflictId,
      key: item.key,
      type: item.type,
      severity: item.severity,
      date: item.date,
      message: item.message,
      suggestion: item.suggestion,
    }));

  const employeeIds = new Set([
    ...added.map((item) => item.employee),
    ...removed.map((item) => item.employee),
    ...statusChanges.map((item) => item.employee),
    ...built.targets.employees.map(String),
  ]);
  const brandIds = new Set([
    ...added.map((item) => item.brand),
    ...removed.map((item) => item.brand),
    ...coverageChanges.map((item) => item.brandId),
    ...built.targets.brands.map(String),
  ]);
  const processIds = new Set([
    ...added.map((item) => item.process),
    ...removed.map((item) => item.process),
    ...coverageChanges.map((item) => item.processId),
    ...built.targets.processes.map(String),
  ]);

  const affectedEmployees = [...employeeIds]
    .filter(Boolean)
    .map((id) => {
      const employee = ctx.employeeById.get(String(id));
      return {
        id: String(id),
        name: employee?.name || 'Unknown',
        empId: employee?.empId || '',
        pod: ctx.podById.get(String(employee?.pod))?.name || '—',
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const affectedBrands = [...brandIds]
    .filter(Boolean)
    .map((id) => {
      const brand = ctx.brandById.get(String(id));
      return { id: String(id), name: brand?.name || 'Unknown', code: brand?.code || '' };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const affectedProcesses = [...processIds]
    .filter(Boolean)
    .map((id) => {
      const process = ctx.processById.get(String(id));
      return {
        id: String(id),
        label: process ? `${process.code} · ${process.name}` : 'Unknown',
        code: process?.code || '',
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  const recommendations = buildRecommendations(simCtx, newConflicts, baseConflictKeys, newEntries);
  const baseCounts = summarize(baseConflicts);
  const newCounts = summarize(newConflicts);

  const summary = [
    built.summary,
    `${removed.length} assignment(s) removed, ${added.length} added across ${affectedBrands.length} brand(s) and ${affectedProcesses.length} process(es).`,
    `Coverage ${baseCoverage.summary.pct}% → ${newCoverage.summary.pct}% (${baseCoverage.summary.gaps} → ${newCoverage.summary.gaps} unmet shifts).`,
    `${addedConflicts.filter((item) => item.severity === 'critical').length} new critical conflict(s), ${resolvedConflicts.length} resolved.`,
  ].join(' ');

  const impact = {
    assignmentsRemoved: removed.length,
    assignmentsAdded: added.length,
    coveragePctBefore: baseCoverage.summary.pct,
    coveragePctAfter: newCoverage.summary.pct,
    gapsBefore: baseCoverage.summary.gaps,
    gapsAfter: newCoverage.summary.gaps,
    newCritical: addedConflicts.filter((item) => item.severity === 'critical').length,
    newWarnings: addedConflicts.filter((item) => item.severity === 'warning').length,
    resolved: resolvedConflicts.length,
    affectedEmployees: affectedEmployees.length,
    affectedBrands: affectedBrands.length,
    affectedProcesses: affectedProcesses.length,
  };

  const result = {
    change: {
      type: change.type,
      label: CHANGE_LABELS[change.type],
      params: change.params,
      summary: built.summary,
      affectedDates: rebuildDates,
    },
    base: {
      rosterId: String(base._id),
      month: base.month,
      version: base.version,
      status: base.status,
      coverage: baseCoverage.summary,
      conflicts: baseCounts,
    },
    simulated: {
      coverage: newCoverage.summary,
      conflicts: newCounts,
    },
    impact,
    summary,
    diff: {
      added,
      removed,
      statusChanges,
      coverageChanges: coverageChanges.slice(0, 150),
      coverageChangeCount: coverageChanges.length,
      newConflicts: addedConflicts.slice(0, 40),
      resolvedConflicts,
      unsatisfied: schedule.unsatisfied || [],
    },
    affected: {
      employees: affectedEmployees,
      brands: affectedBrands,
      processes: affectedProcesses,
    },
    recommendations,
    coverage: newCoverage,
    entries: newEntries,
  };

  const scenario = await ScenarioSimulation.create({
    name: name?.trim() || `${CHANGE_LABELS[change.type]} · ${base.month}`,
    description,
    baseRoster: base._id,
    change: { type: change.type, params: change.params },
    status: 'simulated',
    createdBy: user?._id || null,
    createdByName: user?.name || 'Manager',
    result,
  });

  await audit.record({
    actor: user,
    action: 'simulation.create',
    entityType: 'ScenarioSimulation',
    entityId: scenario._id,
    entityLabel: scenario.name,
    after: { impact, change: change.type },
    roster: base._id,
    ip,
  });

  return { scenario, result };
}

async function persistChange(change, user, scenario) {
  const params = change.params || {};
  const facts = [];
  const note = `Applied from simulation ${scenario._id}`;

  if (change.type === 'employee_unavailable' || change.type === 'leave_request') {
    const employee = await Employee.findById(params.employeeId);
    if (!employee) throw badRequest('Employee no longer exists.');
    if (change.type === 'leave_request') {
      const overlapping = await LeaveRequest.findOne({
        employee: employee._id,
        status: { $in: ['pending', 'approved'] },
        startDate: { $lte: params.endDate },
        endDate: { $gte: params.startDate },
      });
      if (overlapping) {
        overlapping.status = 'approved';
        overlapping.decidedBy = user?._id || null;
        overlapping.decidedAt = new Date();
        overlapping.decisionNote = note;
        await overlapping.save();
        facts.push(`Approved overlapping leave request for ${employee.name}.`);
      } else {
        const days = diffDays(params.startDate, params.endDate) + 1;
        await LeaveRequest.create({
          employee: employee._id,
          leaveType: params.leaveType || 'Casual Leave',
          startDate: params.startDate,
          endDate: params.endDate,
          days,
          reason: note,
          status: 'approved',
          requestedBy: user?._id || null,
          decidedBy: user?._id || null,
          decidedAt: new Date(),
          decisionNote: note,
        });
        facts.push(`Created approved ${params.leaveType || 'leave'} for ${employee.name} (${days} day(s)).`);
      }
    } else {
      const dates = [];
      let cursor = params.startDate;
      while (cursor <= params.endDate) {
        dates.push(cursor);
        const d = new Date(`${cursor}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + 1);
        cursor = d.toISOString().slice(0, 10);
      }
      for (const date of dates) {
        await EmployeeAvailability.findOneAndUpdate(
          { employee: employee._id, date },
          {
            $set: {
              employee: employee._id,
              date,
              available: false,
              type: 'unavailable',
              reason: params.reason || note,
              createdBy: user?._id || null,
            },
          },
          { upsert: true }
        );
      }
      facts.push(`Marked ${employee.name} unavailable for ${dates.length} day(s).`);
    }
  } else if (change.type === 'weekly_off_change') {
    const employee = await Employee.findById(params.employeeId);
    if (!employee) throw badRequest('Employee no longer exists.');
    employee.weeklyOffDays = (params.weeklyOffDays || []).map(Number);
    await employee.save();
    facts.push(`Updated ${employee.name}'s weekly off pattern.`);
  } else if (change.type === 'transfer') {
    const employee = await Employee.findById(params.employeeId);
    if (!employee) throw badRequest('Employee no longer exists.');
    const pod = await Pod.findById(params.podId);
    if (!pod) throw badRequest('Target pod no longer exists.');
    employee.pod = pod._id;
    await employee.save();
    facts.push(`Transferred ${employee.name} to ${pod.name}.`);
  } else if (change.type === 'allocation_change') {
    if (params.action === 'remove') {
      const allocation = await ResourceAllocation.findById(params.allocationId);
      if (allocation) {
        await ResourceAllocation.deleteOne({ _id: allocation._id });
        await syncEmployeeAllocations(allocation.employee);
        facts.push('Removed the simulated allocation.');
      }
    } else {
      const process = await ProcessModel.findById(params.processId);
      if (!process) throw badRequest('Process no longer exists.');
      const existing = await ResourceAllocation.findOne({
        employee: params.employeeId,
        process: process._id,
        status: 'active',
      });
      if (!existing) {
        await ResourceAllocation.create({
          employee: params.employeeId,
          brand: process.brand,
          process: process._id,
          workloadUnits: Number(params.workloadUnits || process.workloadUnits || 4),
          effectiveFrom: '2000-01-01',
          status: 'active',
          note,
          createdBy: user?._id || null,
        });
        await syncEmployeeAllocations(params.employeeId);
      }
      facts.push('Created the simulated allocation.');
    }
  } else if (change.type === 'brand_calendar_change') {
    const brand = await Brand.findById(params.brandId);
    if (!brand) throw badRequest('Brand no longer exists.');
    if (params.operatingDays?.length) brand.operatingDays = params.operatingDays.map(Number);
    if (params.closedOnPublicHolidays !== undefined) {
      brand.closedOnPublicHolidays = Boolean(params.closedOnPublicHolidays);
    }
    await brand.save();
    facts.push(`Updated ${brand.name} operating calendar.`);
  } else if (change.type === 'min_coverage_change') {
    const process = await ProcessModel.findById(params.processId);
    if (!process) throw badRequest('Process no longer exists.');
    process.minStaffing = Number(params.minStaffing);
    await process.save();
    facts.push(`Updated ${process.code} minimum staffing to ${process.minStaffing}.`);
  } else if (change.type === 'capacity_change') {
    const employee = await Employee.findById(params.employeeId);
    if (!employee) throw badRequest('Employee no longer exists.');
    employee.maxDailyWorkload = Number(params.maxDailyWorkload);
    await employee.save();
    facts.push(`Updated ${employee.name}'s daily capacity.`);
  }

  return facts;
}

async function applyScenario(id, { user, ip }) {
  const scenario = await ScenarioSimulation.findById(id);
  if (!scenario) throw notFound('Simulation not found');
  if (scenario.status === 'applied') throw conflict('This simulation has already been applied.');
  if (scenario.status === 'discarded') throw conflict('Discarded simulations cannot be applied.');
  if (!scenario.result?.entries?.length) throw badRequest('Simulation result is incomplete.');

  const base = await Roster.findById(scenario.baseRoster);
  if (!base) throw notFound('Base roster not found');

  const facts = await persistChange(scenario.change, user, scenario);

  if (['draft', 'validated'].includes(base.status)) {
    base.status = 'archived';
    base.notes = `${base.notes ? `${base.notes} ` : ''}Superseded by applied simulation ${scenario._id}.`;
    await base.save();
  }

  const version = await nextRosterVersion(base.month);
  const roster = await Roster.create({
    month: base.month,
    version,
    status: 'draft',
    generatedBy: user?._id || null,
    generatedAt: new Date(),
    sourceSimulation: scenario._id,
    notes: `Created from simulation: ${scenario.name}`,
    engineNotes: [
      `Simulation change: ${scenario.result.change?.summary || scenario.change.type}`,
      ...facts,
    ],
  });

  const docs = scenario.result.entries.map((entry) => ({
    roster: roster._id,
    date: entry.date,
    employee: entry.employee,
    status: entry.status,
    brand: entry.brand || null,
    process: entry.process || null,
    workloadUnits: entry.workloadUnits || 0,
    source: 'simulation',
    note: entry.note || '',
  }));
  await RosterEntry.insertMany(docs, { ordered: false });

  const { revalidateRoster } = require('./roster.service');
  const validation = await revalidateRoster(roster._id, user, ip);

  scenario.status = 'applied';
  scenario.appliedRoster = roster._id;
  await scenario.save();

  await audit.record({
    actor: user,
    action: 'simulation.apply',
    entityType: 'ScenarioSimulation',
    entityId: scenario._id,
    entityLabel: scenario.name,
    after: { rosterId: roster._id, facts },
    roster: roster._id,
    ip,
  });

  return { roster: validation.roster, facts, coverage: validation.coverage.summary, conflicts: validation.conflicts.slice(0, 20) };
}

async function discardScenario(id, user) {
  const scenario = await ScenarioSimulation.findById(id);
  if (!scenario) throw notFound('Simulation not found');
  if (scenario.status === 'applied') throw conflict('Applied simulations cannot be discarded.');
  scenario.status = 'discarded';
  await scenario.save();
  await audit.record({
    actor: user,
    action: 'simulation.discard',
    entityType: 'ScenarioSimulation',
    entityId: scenario._id,
    entityLabel: scenario.name,
    after: { status: 'discarded' },
  });
  return scenario;
}

async function listScenarios({ limit = 30, rosterId = null } = {}) {
  const query = {};
  if (rosterId) query.baseRoster = rosterId;
  return ScenarioSimulation.find(query)
    .select('-result.entries -result.coverage')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
}

async function getScenario(id) {
  const scenario = await ScenarioSimulation.findById(id).lean();
  if (!scenario) throw notFound('Simulation not found');
  return scenario;
}

module.exports = { simulate, applyScenario, discardScenario, listScenarios, getScenario, CHANGE_LABELS };
