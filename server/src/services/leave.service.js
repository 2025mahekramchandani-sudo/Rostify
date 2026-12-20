const LeaveRequest = require('../models/LeaveRequest');
const CompOff = require('../models/CompOff');
const Employee = require('../models/Employee');
const Roster = require('../models/Roster');
const RosterEntry = require('../models/RosterEntry');
const ConflictRecord = require('../models/ConflictRecord');
const { loadContext } = require('./context.service');
const { buildCoverage } = require('./coverage.service');
const { monthOf, isDateStr, datesBetween, diffDays } = require('../utils/dates');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { revalidateMonthRosters } = require('./roster.service');
const audit = require('./audit.service');

function validateRange(startDate, endDate) {
  if (!isDateStr(startDate) || !isDateStr(endDate)) throw badRequest('Valid start and end dates are required.');
  if (startDate > endDate) throw badRequest('Start date must be on or before end date.');
  const days = diffDays(startDate, endDate) + 1;
  if (days > 60) throw badRequest('Leave requests longer than 60 days must be split.');
  return days;
}

async function rosterForMonth(month) {
  const published = await Roster.findOne({ month, status: 'published' }).sort({ version: -1 }).lean();
  if (published) return published;
  return Roster.findOne({ month, status: { $in: ['validated', 'draft'] } }).sort({ version: -1 }).lean();
}

async function previewImpact(leave) {
  // leave.employee may be populated by callers; always compare ObjectId strings.
  const employeeId = String(leave.employee?._id || leave.employee);
  const months = new Set();
  for (const date of datesBetween(leave.startDate, leave.endDate)) months.add(monthOf(date));

  const impact = {
    months: [...months],
    rosters: [],
    assignments: 0,
    affectedDates: [],
    affectedProcesses: [],
    gapsCreated: 0,
    coverageBefore: null,
    coverageAfter: null,
    summary: '',
    backups: [],
  };

  for (const month of months) {
    const roster = await rosterForMonth(month);
    if (!roster) continue;
    const entries = await RosterEntry.find({ roster: roster._id }).lean();
    const affected = entries.filter(
      (entry) =>
        String(entry.employee) === employeeId &&
        entry.status === 'working' &&
        entry.date >= leave.startDate &&
        entry.date <= leave.endDate
    );
    if (!affected.length) {
      impact.rosters.push({ rosterId: roster._id, month, status: roster.status, assignments: 0 });
      continue;
    }

    const ctx = await loadContext(month);
    const before = buildCoverage(ctx, entries, ctx.dates);
    const filtered = entries.filter(
      (entry) =>
        !(
          String(entry.employee) === employeeId &&
          entry.status === 'working' &&
          entry.date >= leave.startDate &&
          entry.date <= leave.endDate
        )
    );
    const after = buildCoverage(ctx, filtered, ctx.dates);

    const processIds = new Set(affected.map((entry) => String(entry.process)));
    impact.assignments += affected.length;
    impact.affectedDates = [...new Set([...impact.affectedDates, ...affected.map((entry) => entry.date)])].sort();
    impact.affectedProcesses = [...new Set([...impact.affectedProcesses, ...affected.map((entry) => String(entry.process))])];
    impact.gapsCreated += Math.max(0, after.summary.gaps - before.summary.gaps);
    impact.coverageBefore = before.summary;
    impact.coverageAfter = after.summary;
    impact.rosters.push({
      rosterId: roster._id,
      month,
      status: roster.status,
      version: roster.version,
      assignments: affected.length,
      processes: processIds.size,
      gapsCreated: Math.max(0, after.summary.gaps - before.summary.gaps),
    });

    // Suggest eligible backups for the first affected day per process.
    const firstDate = [...new Set(affected.map((entry) => entry.date))].sort()[0];
    for (const processId of [...processIds].slice(0, 4)) {
      const process = ctx.processById.get(processId);
      if (!process) continue;
      const allocated = new Set(
        (ctx.allocationsByProcess.get(processId) || []).map((item) => String(item.employee))
      );
      const candidates = ctx.employees
        .filter((employee) => employee.status === 'active' && String(employee._id) !== employeeId)
        .filter((employee) => !allocated.has(String(employee._id)))
        .filter((employee) => {
          const skills = (process.skillsRequired || []).map((skill) => skill.toLowerCase());
          if (!skills.length) return true;
          const owned = (employee.skills || []).map((skill) => skill.toLowerCase());
          return skills.every((skill) => owned.includes(skill));
        })
        .slice(0, 3)
        .map((employee) => ({ name: employee.name, empId: employee.empId }));
      if (candidates.length) {
        impact.backups.push({
          process: `${process.code} · ${process.name}`,
          date: firstDate,
          candidates,
        });
      }
    }
  }

  const parts = [];
  if (impact.assignments) {
    parts.push(
      `This leave removes ${impact.assignments} scheduled shift(s) across ${impact.affectedProcesses.length} process(es).`
    );
  } else {
    parts.push('No scheduled shifts are currently affected in existing rosters.');
  }
  if (impact.gapsCreated) {
    parts.push(`${impact.gapsCreated} coverage gap(s) would be created.`);
  }
  if (impact.rosters.some((roster) => roster.status === 'published')) {
    parts.push('A published roster is affected — a new draft version will be required.');
  }
  if (impact.backups.length) {
    parts.push(`${impact.backups.reduce((sum, item) => sum + item.candidates.length, 0)} backup resource suggestion(s) available.`);
  }
  impact.summary = parts.join(' ');
  return impact;
}

async function createLeave(payload, actor) {
  const employee = await Employee.findById(payload.employee);
  if (!employee) throw badRequest('Employee not found');
  if (employee.status !== 'active') throw badRequest('Inactive employees cannot request leave.');
  const days = validateRange(payload.startDate, payload.endDate);

  const overlapping = await LeaveRequest.findOne({
    employee: employee._id,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: payload.endDate },
    endDate: { $gte: payload.startDate },
  });
  if (overlapping) {
    throw conflict(
      `${employee.name} already has ${overlapping.status} leave overlapping these dates (${overlapping.startDate} → ${overlapping.endDate}).`
    );
  }

  const leaveType = payload.leaveType || 'Casual Leave';
  if (leaveType === 'Comp Off') {
    const balance = await CompOff.countDocuments({ employee: employee._id, status: 'available' });
    if (balance < 1) throw conflict(`${employee.name} has no available comp-off balance.`);
  }

  const status = payload.status === 'approved' && actor?.role === 'manager' ? 'approved' : 'pending';
  const leave = await LeaveRequest.create({
    employee: employee._id,
    leaveType,
    startDate: payload.startDate,
    endDate: payload.endDate,
    days,
    reason: payload.reason || '',
    status,
    requestedBy: actor?._id || null,
    decidedBy: status === 'approved' ? actor?._id : null,
    decidedAt: status === 'approved' ? new Date() : null,
    decisionNote: status === 'approved' ? 'Approved at creation' : '',
  });

  if (status === 'approved') {
    const impact = await previewImpact(leave);
    leave.impact = {
      affectedDates: impact.affectedDates,
      affectedProcesses: impact.affectedProcesses,
      gapsCreated: impact.gapsCreated,
      summary: impact.summary,
    };
    await leave.save();
    await revalidateAffected(leave, actor);
  }

  await audit.record({
    actor,
    action: 'leave.create',
    entityType: 'LeaveRequest',
    entityId: leave._id,
    entityLabel: `${employee.name} · ${leave.leaveType}`,
    after: { startDate: leave.startDate, endDate: leave.endDate, status: leave.status, days },
  });

  return leave;
}

async function consumeCompOff(leave, actor) {
  if (leave.leaveType !== 'Comp Off') return null;
  const ledger = await CompOff.findOne({ employee: leave.employee, status: 'available' }).sort({ earnedOn: 1 });
  if (!ledger) throw conflict('No comp-off balance available for this employee.');
  ledger.status = 'used';
  ledger.usedOn = leave.startDate;
  ledger.leaveRequest = leave._id;
  await ledger.save();
  await audit.record({
    actor,
    action: 'comp_off.consume',
    entityType: 'CompOff',
    entityId: ledger._id,
    entityLabel: ledger._id.toString(),
    before: { status: 'available' },
    after: { status: 'used', usedOn: leave.startDate },
  });
  return ledger;
}

async function revalidateAffected(leave, actor) {
  const months = new Set();
  for (const date of datesBetween(leave.startDate, leave.endDate)) months.add(monthOf(date));
  const results = [];
  for (const month of months) {
    results.push(...(await revalidateMonthRosters(month, actor, '')));
  }
  return results;
}

async function approveLeave(id, actor, note = '') {
  const leave = await LeaveRequest.findById(id).populate('employee', 'name');
  if (!leave) throw notFound('Leave request not found');
  if (leave.status === 'approved') throw conflict('Leave is already approved.');
  if (leave.status === 'rejected') throw conflict('Rejected leave cannot be approved.');

  const impact = await previewImpact(leave);
  await consumeCompOff(leave, actor);

  leave.status = 'approved';
  leave.decidedBy = actor?._id || null;
  leave.decidedAt = new Date();
  leave.decisionNote = note;
  leave.impact = {
    roster: impact.rosters[0]?.rosterId || null,
    affectedDates: impact.affectedDates,
    affectedProcesses: impact.affectedProcesses,
    gapsCreated: impact.gapsCreated,
    summary: impact.summary,
  };
  await leave.save();

  const revalidation = await revalidateAffected(leave, actor);

  // Return every open critical conflict touching the leave window so the approver sees
  // both the employee's leave conflicts and any coverage gaps they create.
  const affectedRosterIds = [];
  for (const date of datesBetween(leave.startDate, leave.endDate)) {
    const roster = await rosterForMonth(monthOf(date));
    if (roster) affectedRosterIds.push(roster._id);
  }
  const conflicts = await ConflictRecord.find({
    status: 'open',
    severity: 'critical',
    date: { $gte: leave.startDate, $lte: leave.endDate },
    ...(affectedRosterIds.length ? { roster: { $in: affectedRosterIds } } : {}),
  })
    .populate('process', 'code name')
    .sort({ date: 1, type: 1 })
    .lean();

  await audit.record({
    actor,
    action: 'leave.approve',
    entityType: 'LeaveRequest',
    entityId: leave._id,
    entityLabel: `${leave.employee?.name || 'Employee'} · ${leave.leaveType}`,
    after: { status: 'approved', impact },
    meta: { revalidation },
  });

  return { leave, impact, conflicts };
}

async function rejectLeave(id, actor, note = '') {
  const leave = await LeaveRequest.findById(id).populate('employee', 'name');
  if (!leave) throw notFound('Leave request not found');
  if (leave.status === 'approved') throw conflict('Approved leave cannot be rejected. Cancel it first.');
  leave.status = 'rejected';
  leave.decidedBy = actor?._id || null;
  leave.decidedAt = new Date();
  leave.decisionNote = note;
  await leave.save();
  await audit.record({
    actor,
    action: 'leave.reject',
    entityType: 'LeaveRequest',
    entityId: leave._id,
    entityLabel: `${leave.employee?.name || 'Employee'} · ${leave.leaveType}`,
    after: { status: 'rejected', note },
  });
  return leave;
}

async function cancelLeave(id, actor, note = '') {
  const leave = await LeaveRequest.findById(id).populate('employee', 'name');
  if (!leave) throw notFound('Leave request not found');
  leave.status = 'cancelled';
  leave.decisionNote = note;
  await leave.save();
  if (leave.leaveType === 'Comp Off') {
    await CompOff.updateMany(
      { leaveRequest: leave._id, status: 'used' },
      { $set: { status: 'available', usedOn: null, leaveRequest: null } }
    );
  }
  await revalidateAffected(leave, actor);
  await audit.record({
    actor,
    action: 'leave.cancel',
    entityType: 'LeaveRequest',
    entityId: leave._id,
    entityLabel: `${leave.employee?.name || 'Employee'} · ${leave.leaveType}`,
    after: { status: 'cancelled', note },
  });
  return leave;
}

async function listLeaves({ status, employeeId, podId, month, from, to } = {}) {
  const query = {};
  if (status) query.status = status;
  if (employeeId) query.employee = employeeId;
  if (from) query.endDate = { $gte: from };
  if (to) query.startDate = { $lte: to };
  if (month) {
    query.startDate = { ...(query.startDate || {}), $lte: `${month}-31` };
    query.endDate = { ...(query.endDate || {}), $gte: `${month}-01` };
  }
  let leaves = await LeaveRequest.find(query)
    .populate({
      path: 'employee',
      select: 'name empId pod designation status',
      populate: { path: 'pod', select: 'name code' },
    })
    .sort({ createdAt: -1 })
    .lean();
  if (podId) {
    leaves = leaves.filter((leave) => String(leave.employee?.pod?._id) === String(podId));
  }
  return leaves;
}

async function leaveImpact(id) {
  const leave = await LeaveRequest.findById(id).populate('employee', 'name empId');
  if (!leave) throw notFound('Leave request not found');
  const impact = await previewImpact(leave);
  return { leave, impact };
}

async function listCompOffs({ employeeId, podId } = {}) {
  const query = {};
  if (employeeId) query.employee = employeeId;
  let rows = await CompOff.find(query)
    .populate({ path: 'employee', select: 'name empId pod', populate: { path: 'pod', select: 'name' } })
    .sort({ earnedOn: -1 })
    .lean();
  if (podId) rows = rows.filter((row) => String(row.employee?.pod?._id) === String(podId));
  return rows;
}

async function createCompOff(payload, actor) {
  const employee = await Employee.findById(payload.employee);
  if (!employee) throw badRequest('Employee not found');
  if (!isDateStr(payload.earnedOn)) throw badRequest('A valid earned date is required.');
  const row = await CompOff.create({
    employee: employee._id,
    earnedOn: payload.earnedOn,
    days: Number(payload.days || 1),
    expiresOn: payload.expiresOn || null,
    note: payload.note || '',
    createdBy: actor?._id || null,
  });
  await audit.record({
    actor,
    action: 'comp_off.create',
    entityType: 'CompOff',
    entityId: row._id,
    entityLabel: `${employee.name} · ${payload.earnedOn}`,
    after: { days: row.days },
  });
  return row;
}

module.exports = {
  createLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,
  listLeaves,
  leaveImpact,
  previewImpact,
  listCompOffs,
  createCompOff,
};
